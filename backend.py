"""
Z-Swarm backend: private commands and a tamper-evident "flight recorder" for machines.

Layer 1 (local, ms):    the simulation loop drives devices and robots and appends every event to the
                        node's on-device journal (the BLACK BOX).
Layer 2 (Zcash, s/min): signed command intents (gateway -> node) and 32-byte Merkle roots of the
                        journal (node -> chain), each inside one fixed-size 512-byte shielded memo.

Crypto in this MVP
  * Memo format (512 B, binary): 0xFF | ver | type | seq | ts | body_len | body | Ed25519 sig | 0x00 pad.
    The signature binds DST || mission || segment || header || body, so a memo cannot be replayed into
    another mission or segment, and its seq gives freshness (nodes reject seq <= last accepted).
  * Note encryption model (stand-in for Orchard note encryption): ephemeral X25519 key agreement,
    BLAKE2b-256 KDF, ChaCha20-Poly1305 with a zero nonce. Every wire record has the same size.
    A segment "viewing key" (X25519 secret) finds its memos by TRIAL DECRYPTION, like a Zcash wallet
    scan: the wire records carry no recipient, type or length.
  * Keys per mission are derived with HKDF from one master seed: one viewing key and one Ed25519
    signing key per segment (room / robot / greenhouse sector), plus the gateway signing key.
    An auditor receives a viewing key and public keys: it can READ and VERIFY, but cannot WRITE.

HONESTY NOTE: the live chain is a LOCAL ADAPTER, so the demo reacts in milliseconds without a faucet.
The bridge to the real network is the testnet anchor (POST /api/anchor/{rid}): a device-signed text memo
with the segment's journal root, sent by the owner from a normal Zcash wallet (e.g. Zkool) in a real
shielded testnet transaction; the txid is recorded in anchors/testnet_anchors.json together with the audit
bundle, and verify.py --anchor checks the memo against the bundle. If ZCASH_RPC_URL is set, the backend
only probes a node read-only (getblockchaininfo).

Run: python -m uvicorn backend:app --port 8000
"""
import asyncio
import base64
import hashlib
import json
import math
import os
import random
import re
import secrets
import struct
import time
import urllib.request
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Dict, List, Optional

from cryptography.exceptions import InvalidSignature, InvalidTag
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
from cryptography.hazmat.primitives.ciphers.aead import ChaCha20Poly1305
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent

# ============================================================================================
# 512-byte memo format
# ============================================================================================
MEMO_BYTES = 512                 # Sapling / Orchard memo field: always exactly 512 bytes
MARKER = 0xFF                    # first byte >= 0xF5 is not valid UTF-8 -> wallets treat it as binary data
VERSION = 1
T_INTENT, T_COMMIT = 1, 2
TYPE_NAMES = {T_INTENT: "INTENT", T_COMMIT: "COMMIT"}
HDR = struct.Struct(">BBBIIH")   # marker, version, type, seq, ts, body_len
HDR_BYTES = HDR.size             # 13
SIG_BYTES = 64                   # Ed25519
MAX_BODY = MEMO_BYTES - HDR_BYTES - SIG_BYTES   # 435 bytes of compact JSON
SIG_DST = b"z-swarm/v1/memo-sig\x00"
NOTE_KDF_PERSON = b"ZSwarm_NoteKDF__"         # 16-byte BLAKE2b personalisation
NOTE_NONCE = b"\x00" * 12                      # key is unique per note (fresh ephemeral key), like Orchard


class MemoTooLarge(ValueError):
    def __init__(self, body_bytes: int, chars: int):
        self.body_bytes, self.chars = body_bytes, chars
        self.total = HDR_BYTES + body_bytes + SIG_BYTES
        super().__init__(
            f"Memo overflow: {HDR_BYTES} B header + {body_bytes} B body ({chars} chars) + {SIG_BYTES} B Ed25519 sig "
            f"= {self.total} B > {MEMO_BYTES} B Zcash memo (max body {MAX_BODY} B). Nothing was broadcast."
        )


def signed_message(mission: str, segment: str, signed_part: bytes) -> bytes:
    return SIG_DST + mission.encode() + b"\x00" + segment.encode() + b"\x00" + signed_part


def build_memo(mtype: int, seq: int, ts: int, body: dict, signer: Ed25519PrivateKey, mission: str, segment: str) -> bytes:
    raw = json.dumps(body, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    if len(raw) > MAX_BODY:
        chars = len(json.dumps(body, separators=(",", ":"), ensure_ascii=False))
        raise MemoTooLarge(len(raw), chars)
    head = HDR.pack(MARKER, VERSION, mtype, seq, ts & 0xFFFFFFFF, len(raw))
    sig = signer.sign(signed_message(mission, segment, head + raw))
    memo = head + raw + sig
    return memo + b"\x00" * (MEMO_BYTES - len(memo))


def parse_memo(memo: bytes) -> dict:
    marker, ver, mtype, seq, ts, blen = HDR.unpack(memo[:HDR_BYTES])
    if marker != MARKER or ver != VERSION or blen > MAX_BODY:
        raise ValueError("not a z-swarm memo")
    body = memo[HDR_BYTES:HDR_BYTES + blen]
    sig = memo[HDR_BYTES + blen:HDR_BYTES + blen + SIG_BYTES]
    return {"type": mtype, "kind": TYPE_NAMES.get(mtype, "?"), "seq": seq, "ts": ts,
            "body": json.loads(body.decode("utf-8")), "sig": sig, "signed": memo[:HDR_BYTES + blen],
            "used": HDR_BYTES + blen + SIG_BYTES, "body_bytes": blen}


def verify_memo(p: dict, pub: Ed25519PublicKey, mission: str, segment: str) -> bool:
    try:
        pub.verify(p["sig"], signed_message(mission, segment, p["signed"]))
        return True
    except InvalidSignature:
        return False


# ---- note encryption model (what the chain stores) -----------------------------------------
def _note_key(shared: bytes, epk: bytes) -> bytes:
    return hashlib.blake2b(shared + epk, digest_size=32, person=NOTE_KDF_PERSON).digest()


def seal_note(memo: bytes, recipient: X25519PublicKey) -> dict:
    esk = X25519PrivateKey.generate()
    epk = esk.public_key().public_bytes_raw()
    ct = ChaCha20Poly1305(_note_key(esk.exchange(recipient), epk)).encrypt(NOTE_NONCE, memo, None)
    return {"epk": epk.hex(), "ct": ct.hex()}


def try_open_note(rec: dict, ivk: X25519PrivateKey) -> Optional[bytes]:
    epk = bytes.fromhex(rec["epk"])
    try:
        return ChaCha20Poly1305(_note_key(ivk.exchange(X25519PublicKey.from_public_bytes(epk)), epk)).decrypt(
            NOTE_NONCE, bytes.fromhex(rec["ct"]), None)
    except InvalidTag:
        return None


def fingerprint(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()[:12]


# ============================================================================================
# Merkle tree (SHA-256, RFC 6962-style domain separation: 0x00 leaf, 0x01 inner node).
# Odd levels duplicate the last node; the leaf COUNT is committed next to the root (CVE-2012-2459).
# ============================================================================================
def leaf_hash(entry: str) -> bytes:
    return hashlib.sha256(b"\x00" + entry.encode("utf-8")).digest()


def merkle_root_from_leaves(leaves: List[bytes]) -> str:
    if not leaves:
        return hashlib.sha256(b"\x02empty").hexdigest()
    level = list(leaves)
    while len(level) > 1:
        if len(level) % 2 == 1:
            level.append(level[-1])
        level = [hashlib.sha256(b"\x01" + level[i] + level[i + 1]).digest() for i in range(0, len(level), 2)]
    return level[0].hex()


def compute_merkle_root(entries: List[str]) -> str:
    return merkle_root_from_leaves([leaf_hash(e) for e in entries])


# ============================================================================================
# Scenarios
# ============================================================================================
NODE_IDS = ["R-1", "R-2", "R-3", "R-4"]
QUAD = {"R-1": (25.0, 25.0), "R-2": (75.0, 25.0), "R-3": (25.0, 75.0), "R-4": (75.0, 75.0)}


def clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


SCENARIOS = {
    "home": {
        "code": "HM", "label": "Smart Home", "mobile": False,
        "names": {"R-1": "Living Room", "R-2": "Front Door", "R-3": "Bedroom", "R-4": "Kitchen"},
        "kinds": {rid: "room" for rid in NODE_IDS},
        # task -> telemetry key the node must own (= the actuator)
        "tasks": {"TOGGLE_LIGHT": "light", "TOGGLE_TV": "tv", "TOGGLE_CURTAINS": "curtains",
                  "TOGGLE_WINDOW": "window", "START_VACUUM": "vacuum", "UNLOCK_DOOR": "door",
                  "LOCK_DOOR": "door", "HOOD_BOOST": "hood"},
    },
    "warehouse": {
        "code": "WH", "label": "Warehouse Robotics", "mobile": True,
        "names": {"R-1": "Picker 1", "R-2": "Picker 2", "R-3": "Picker 3", "R-4": "Scout Drone"},
        "kinds": {"R-1": "amr", "R-2": "amr", "R-3": "amr", "R-4": "drone"},
        "tasks": {"PICK_ORDER": "lift", "SCAN_AISLE": "scanner", "MOVE_TO": None, "CHARGE": None},
    },
    "greenhouse": {
        "code": "GH", "label": "Smart Greenhouse", "mobile": False,
        "names": {"R-1": "Sector A · Tomato", "R-2": "Sector B · Cucumber", "R-3": "Sector C · Lettuce", "R-4": "Sector D · Pepper"},
        "kinds": {rid: "sector" for rid in NODE_IDS},
        "tasks": {"IRRIGATE": "soil", "TOGGLE_GROW_LIGHTS": "grow", "TOGGLE_VENTS": "vents", "TOGGLE_SHADE": "shade"},
    },
}

# ---- warehouse geometry (map units 0..100 = 40 m) ------------------------------------------
WH_AISLES = [10.0, 30.0, 50.0, 70.0, 90.0]
WH_AISLE_NAMES = ["A", "B", "C", "D", "E"]
WH_BAYS = [16.0, 24.0, 32.0, 40.0, 48.0, 56.0]
WH_LANE = {"R-1": 65.5, "R-2": 68.5, "R-3": 71.5, "R-4": 68.5}
WH_HOME = {"R-1": (14.0, 80.0), "R-2": (22.0, 80.0), "R-3": (30.0, 80.0), "R-4": (88.0, 7.0)}
WH_DROP = {"R-1": (41.0, 80.0), "R-2": (50.0, 80.0), "R-3": (59.0, 80.0)}
SPEED = {"amr": 6.2, "drone": 7.0}          # map units per second


def initial_telemetry(scenario: str, rid: str) -> dict:
    i = NODE_IDS.index(rid)
    if scenario == "home":
        return [
            {"t_c": 21.8, "light": "ON", "tv": "OFF", "curtains": "OPEN", "vacuum": "DOCKED"},
            {"t_c": 20.6, "light": "OFF", "door": "LOCKED"},
            {"t_c": 20.9, "light": "OFF", "curtains": "OPEN", "window": "CLOSED"},
            {"t_c": 22.4, "light": "ON", "hood": "OFF", "co2": 640},
        ][i]
    if scenario == "greenhouse":
        return {"t_c": round(24.0 + i * 0.7, 1), "rh": 62 + i * 3, "soil": 38 + i * 4, "lux": 41 - i * 3,
                "grow": "OFF", "vents": "CLOSED", "shade": "RETRACTED"}
    if rid == "R-4":
        return {"bat": 84, "alt_m": 0.0, "scans": 0, "scanner": "READY"}
    return {"bat": [92, 87, 78][i], "lift": "DOWN", "cargo": None, "picks": 0}


def apply_task_effect(task: str, tm: dict) -> None:
    """Layer-1 actuation for fixed installations (home and greenhouse)."""
    flip = lambda k, a, b: tm.__setitem__(k, b if tm[k] == a else a)
    if task == "TOGGLE_LIGHT":
        flip("light", "ON", "OFF")
    elif task == "TOGGLE_TV":
        flip("tv", "ON", "OFF")
    elif task == "TOGGLE_CURTAINS":
        flip("curtains", "OPEN", "CLOSED")
    elif task == "TOGGLE_WINDOW":
        flip("window", "OPEN", "CLOSED")
    elif task == "START_VACUUM":
        tm["vacuum"] = "CLEANING"
    elif task == "UNLOCK_DOOR":
        tm["door"] = "UNLOCKED"
    elif task == "LOCK_DOOR":
        tm["door"] = "LOCKED"
    elif task == "HOOD_BOOST":
        tm["hood"] = "ON"
    elif task == "IRRIGATE":
        tm["soil"] = min(92, tm["soil"] + 22)
    elif task == "TOGGLE_GROW_LIGHTS":
        flip("grow", "ON", "OFF")
        tm["lux"] = int(tm["lux"] + (18 if tm["grow"] == "ON" else -18))
    elif task == "TOGGLE_VENTS":
        flip("vents", "OPEN", "CLOSED")
    elif task == "TOGGLE_SHADE":
        flip("shade", "DEPLOYED", "RETRACTED")
        tm["lux"] = int(tm["lux"] + (-16 if tm["shade"] == "DEPLOYED" else 16))


def drift_telemetry(scenario: str, tm: dict) -> None:
    if scenario == "home":
        target = 18.5 if tm.get("window") == "OPEN" else 21.5
        tm["t_c"] = round(clamp(tm["t_c"] + (target - tm["t_c"]) * 0.05 + random.uniform(-0.05, 0.05), 16, 28), 1)
        if "co2" in tm:
            tm["co2"] = int(clamp(tm["co2"] + (-30 if tm.get("hood") == "ON" else random.randint(-4, 9)), 420, 1400))
    elif scenario == "greenhouse":
        t_target = 24.5 - (3.0 if tm["vents"] == "OPEN" else 0) - (1.5 if tm["shade"] == "DEPLOYED" else 0) + (0.8 if tm["grow"] == "ON" else 0)
        tm["t_c"] = round(clamp(tm["t_c"] + (t_target - tm["t_c"]) * 0.08 + random.uniform(-0.08, 0.08), 15, 36), 1)
        rh_target = 60 - (12 if tm["vents"] == "OPEN" else 0)
        tm["rh"] = int(clamp(tm["rh"] + (1 if tm["rh"] < rh_target else -1 if tm["rh"] > rh_target else 0), 35, 90))
        tm["soil"] = int(clamp(tm["soil"] - random.choice([0, 0, 0, 1]), 12, 95))


# ============================================================================================
# World state
# ============================================================================================
class Segment:
    """Keys of one segment (room / robot / sector) for one mission, derived from the mission seed."""

    def __init__(self, master: bytes, mission: str, rid: str):
        self.rid = rid
        self.ivk = X25519PrivateKey.from_private_bytes(_derive(master, mission, b"ivk/" + rid.encode()))
        self.ivk_pub = self.ivk.public_key()
        self.sk = Ed25519PrivateKey.from_private_bytes(_derive(master, mission, b"sig/" + rid.encode()))
        self.pk = self.sk.public_key()
        self.ivk_fp = fingerprint(self.ivk_pub.public_bytes_raw())
        self.pk_fp = fingerprint(self.pk.public_bytes_raw())


def _derive(master: bytes, mission: str, label: bytes) -> bytes:
    return HKDF(algorithm=hashes.SHA256(), length=32, salt=mission.encode(), info=b"z-swarm/v1/" + label).derive(master)


class World:
    def __init__(self) -> None:
        self.clock_offset = 0.0
        self.reset("home")

    def now(self) -> float:
        return time.time() + self.clock_offset

    def reset(self, scenario: str) -> None:
        cfg = SCENARIOS[scenario]
        self.scenario = scenario
        self.mission_id = secrets.token_hex(3).upper()
        self.clock_offset = 0.0
        master = os.urandom(32)
        self.seg: Dict[str, Segment] = {rid: Segment(master, self.mission_id, rid) for rid in NODE_IDS}
        self.gw_sk = Ed25519PrivateKey.from_private_bytes(_derive(master, self.mission_id, b"sig/gateway"))
        self.gw_pk = self.gw_sk.public_key()
        self.robots: Dict[str, dict] = {}
        for i, rid in enumerate(NODE_IDS):
            hx, hy = WH_HOME[rid] if scenario == "warehouse" else QUAD[rid]
            self.robots[rid] = {
                "id": rid, "kind": cfg["kinds"][rid], "name": cfg["names"][rid], "x": hx, "y": hy, "home": [hx, hy],
                "status": "IDLE", "telemetry": initial_telemetry(scenario, rid), "busy_until": 0.0,
                "route": [], "wait_until": 0.0, "after": None, "trail": [[hx, hy]],
            }
        self.wire: List[dict] = []                  # what the chain stores (opaque, equal-size records)
        self.outbox: List[dict] = []                # operator / Layer-1 knowledge about each record
        self.journal: Dict[str, List[str]] = {rid: [] for rid in NODE_IDS}          # on-device flash (editable)
        self.secure_leaves: Dict[str, List[bytes]] = {rid: [] for rid in NODE_IDS}  # secure element (append-only)
        self.journal_backup: Dict[str, Optional[List[str]]] = {rid: None for rid in NODE_IDS}
        self.attack: Dict[str, Optional[str]] = {rid: None for rid in NODE_IDS}
        self.gw_seq = {rid: 0 for rid in NODE_IDS}       # last intent seq sent by the gateway
        self.last_seq_in = {rid: 0 for rid in NODE_IDS}  # last intent seq accepted by the node
        self.commit_seq = {rid: 0 for rid in NODE_IDS}
        self.accepted_memos: Dict[str, List[bytes]] = {rid: [] for rid in NODE_IDS}
        self.pulses: List[dict] = []
        self.events: List[dict] = []                # Layer-1 visual events (deliveries, rejections...)
        self.n = 0

    # -- Layer 1 -----------------------------------------------------------------------------
    def log(self, rid: str, entry: str) -> None:
        self.journal[rid].append(entry)
        self.secure_leaves[rid].append(leaf_hash(entry))

    def event(self, **kw) -> None:
        self.n += 1
        kw.update(id=self.n, born=time.time())
        self.events.append(kw)
        self.events = self.events[-40:]

    # -- Layer 2 -----------------------------------------------------------------------------
    def publish(self, memo: bytes, recipient: str, kind: str, direction: str, seq: int, note: str = "") -> dict:
        rec = {"txid": secrets.token_hex(32), **seal_note(memo, self.seg[recipient].ivk_pub)}
        rec["bytes"] = len(rec["ct"]) // 2 + len(rec["epk"]) // 2
        self.wire.append(rec)
        p = parse_memo(memo)
        self.outbox.append({
            "n": len(self.wire), "txid": rec["txid"], "segment": recipient, "kind": kind, "direction": direction,
            "seq": seq, "used": p["used"], "body_bytes": p["body_bytes"], "note": note, "born": time.time(),
        })
        return rec

    def commit(self, rid: str, ts: int) -> dict:
        """Sign and anchor the secure-element chain: 32-byte root + leaf count in one memo."""
        leaves = self.secure_leaves[rid]
        root = merkle_root_from_leaves(leaves)
        self.commit_seq[rid] += 1
        memo = build_memo(T_COMMIT, self.commit_seq[rid], ts, {"n": len(leaves), "r": root}, self.seg[rid].sk, self.mission_id, rid)
        rec = self.publish(memo, rid, "COMMIT", "uplink", self.commit_seq[rid])
        return {"record": rec, "merkle_root": root, "leaves": len(leaves), "seq": self.commit_seq[rid]}

    def deliver(self, rid: str, memo: bytes, replayed: bool = False) -> dict:
        """The node receives an intent memo: verify the gateway signature and freshness, then act."""
        r = self.robots[rid]
        p = parse_memo(memo)
        ts = int(self.now())
        if not verify_memo(p, self.gw_pk, self.mission_id, rid):
            self.log(rid, f"{ts}|REJECT|BAD_SIGNATURE|seq={p['seq']}")
            self.commit(rid, ts)
            self.event(type="reject", rid=rid, reason="BAD SIGNATURE")
            return {"accepted": False, "reason": "BAD_SIGNATURE", "seq": p["seq"]}
        if p["seq"] <= self.last_seq_in[rid]:
            self.log(rid, f"{ts}|REJECT|REPLAY|seq={p['seq']}|last={self.last_seq_in[rid]}|{p['body'].get('t')}")
            self.commit(rid, ts)
            self.event(type="reject", rid=rid, reason="REPLAY", task=p["body"].get("t"), seq=p["seq"], last=self.last_seq_in[rid])
            return {"accepted": False, "reason": "REPLAY", "seq": p["seq"], "last": self.last_seq_in[rid]}
        self.last_seq_in[rid] = p["seq"]
        self.accepted_memos[rid].append(memo)
        body = p["body"]
        task = body["t"]
        tm_compact = json.dumps(body.get("tm", {}), separators=(",", ":"), ensure_ascii=False)
        self.log(rid, f"{ts}|INTENT|seq={p['seq']}|{task}|({body['x']:.1f},{body['y']:.1f})|{tm_compact}")
        commit = self.commit(rid, ts)
        actuate(self, r, task, body["x"], body["y"])
        return {"accepted": True, "seq": p["seq"], "commit": commit}


WORLD = World()


# ============================================================================================
# Layer-1 actuation and the simulation loop
# ============================================================================================
def wh_lane_route(r: dict, tx: float, ty: float, status: str, act: Optional[str] = None) -> List[dict]:
    """Warehouse AMRs drive only in aisles and the cross corridor."""
    lane = WH_LANE[r["id"]]
    if r["route"]:
        fx, fy = r["route"][-1]["x"], r["route"][-1]["y"]
    else:
        fx, fy = r["x"], r["y"]
    pts = [(fx, lane), (tx, lane), (tx, ty)]
    out, last = [], (fx, fy)
    for x, y in pts:
        if math.hypot(x - last[0], y - last[1]) > 0.3:
            out.append({"x": x, "y": y, "status": status})
            last = (x, y)
    if out:
        out[-1]["act"] = act
    else:
        out = [{"x": tx, "y": ty, "status": status, "act": act}]
    return out


def wh_snap(x: float, y: float) -> tuple:
    if y < 62:
        return min(WH_AISLES, key=lambda a: abs(a - x)), clamp(y, 12, 60)
    if y <= 76:
        return clamp(x, 6, 94), y
    if 33 < x < 67:
        return x, 80.0                                    # keep off the conveyor
    return clamp(x, 6, 94), clamp(y, 77, 92)


def actuate(w: World, r: dict, task: str, x: float, y: float) -> None:
    tm = r["telemetry"]
    now = time.time()
    if w.scenario != "warehouse":
        apply_task_effect(task, tm)
        r["status"] = "EXECUTING"
        r["busy_until"] = now + (3.2 if task == "IRRIGATE" else 1.4)
        if task == "HOOD_BOOST":
            r["hood_until"] = now + 15.0
        if task == "START_VACUUM":
            r["vacuum_until"] = now + 18.0
        w.pulses.append({"to_x": r["x"], "to_y": r["y"], "robot_id": r["id"], "born": now})
        return
    # warehouse: build a route
    r["route"], r["after"], r["wait_until"] = [], None, 0.0
    if r["kind"] == "drone":
        if task == "SCAN_AISLE":
            ax = min(WH_AISLES, key=lambda a: abs(a - x))
            r["scan_aisle"] = WH_AISLE_NAMES[WH_AISLES.index(ax)]
            r["route"] = [{"x": ax, "y": 12.0, "status": "TO_AISLE"},
                          {"x": ax, "y": 60.0, "status": "SCANNING", "act": "scan_end"},
                          {"x": r["home"][0], "y": r["home"][1], "status": "RETURNING", "act": "home"}]
        elif task == "CHARGE":
            r["route"] = [{"x": r["home"][0], "y": r["home"][1], "status": "RETURNING", "act": "home"}]
        else:
            r["route"] = [{"x": clamp(x, 6, 94), "y": clamp(y, 6, 94), "status": "MOVING", "act": "arrive"}]
        return
    if task == "PICK_ORDER":
        ax = min(WH_AISLES, key=lambda a: abs(a - x))
        by = min(WH_BAYS, key=lambda b: abs(b - y))
        side = -1 if x < ax else 1
        if ax == WH_AISLES[0]:
            side = 1
        if ax == WH_AISLES[-1]:
            side = -1
        r["pick"] = {"aisle": WH_AISLE_NAMES[WH_AISLES.index(ax)], "bay": WH_BAYS.index(by) + 1, "side": side,
                     "tote": "T-" + secrets.token_hex(2).upper(), "color": random.randint(0, 4)}
        r["route"] = wh_lane_route(r, ax, by, "TO_SHELF", "pick")
        dx, dy = WH_DROP[r["id"]]
        tail = {"id": r["id"], "route": r["route"], "x": r["x"], "y": r["y"]}
        r["route"] += wh_lane_route(tail, dx, dy, "TO_PACK", "drop")
        tail = {"id": r["id"], "route": r["route"], "x": r["x"], "y": r["y"]}
        r["route"] += wh_lane_route(tail, r["home"][0], r["home"][1], "RETURNING", "home")
    elif task == "CHARGE":
        r["route"] = wh_lane_route(r, r["home"][0], r["home"][1], "RETURNING", "home")
    else:
        sx, sy = wh_snap(x, y)
        r["route"] = wh_lane_route(r, sx, sy, "MOVING", "arrive")


def wh_arrive(w: World, r: dict, act: Optional[str], now: float) -> None:
    tm, ts = r["telemetry"], int(w.now())
    if act == "pick":
        r["status"], r["wait_until"], r["after"] = "PICKING", now + 1.4, "picked"
        tm["lift"] = "UP"
    elif act == "drop":
        r["status"], r["wait_until"], r["after"] = "DROPPING", now + 1.1, "dropped"
    elif act == "scan_end":
        n = random.randint(44, 60)
        tm["scans"] += n
        w.log(r["id"], f"{ts}|SCANNED|aisle={r.get('scan_aisle', '?')}|locations={n}")
        w.commit(r["id"], ts)
        w.event(type="scan", rid=r["id"], aisle=r.get("scan_aisle"), count=n)
    elif act == "arrive":
        w.log(r["id"], f"{ts}|ARRIVED|({r['x']:.1f},{r['y']:.1f})")
        w.commit(r["id"], ts)
    elif act == "home":
        w.log(r["id"], f"{ts}|DOCKED|bat={tm['bat']}")
        w.commit(r["id"], ts)


def wh_after(w: World, r: dict, after: str) -> None:
    tm, ts = r["telemetry"], int(w.now())
    pk = r.get("pick") or {}
    if after == "picked":
        tm["cargo"] = {"tote": pk.get("tote"), "color": pk.get("color", 0)}
        w.log(r["id"], f"{ts}|PICKED|{pk.get('tote')}|aisle={pk.get('aisle')}|bay={pk.get('bay')}")
        w.commit(r["id"], ts)
        r["status"] = "TO_PACK"
    elif after == "dropped":
        cargo = tm.get("cargo") or {}
        tm["cargo"], tm["lift"] = None, "DOWN"
        tm["picks"] += 1
        w.log(r["id"], f"{ts}|DELIVERED|{cargo.get('tote')}|station=PACK-{NODE_IDS.index(r['id']) + 1}")
        w.commit(r["id"], ts)
        w.event(type="drop", rid=r["id"], x=r["x"], y=r["y"], color=cargo.get("color", 0), tote=cargo.get("tote"))
        r["status"] = "RETURNING"


async def simulation_loop() -> None:
    tick, last = 0, time.time()
    while True:
        w = WORLD
        now = time.time()
        dt = min(0.3, now - last)
        last = now
        tick += 1
        for r in w.robots.values():
            tm = r["telemetry"]
            if tick % 7 == 0:
                drift_telemetry(w.scenario, tm)
            if w.scenario != "warehouse":
                if tm.get("hood") == "ON" and now > r.get("hood_until", 0):
                    tm["hood"] = "OFF"
                    ts = int(w.now()); w.log(r["id"], f"{ts}|AUTO|HOOD_OFF"); w.commit(r["id"], ts)
                if tm.get("vacuum") == "CLEANING" and now > r.get("vacuum_until", 0):
                    tm["vacuum"] = "DOCKED"
                    ts = int(w.now()); w.log(r["id"], f"{ts}|AUTO|VACUUM_DOCKED|area=24m2"); w.commit(r["id"], ts)
                if r["status"] == "EXECUTING" and now >= r["busy_until"]:
                    r["status"] = "EXECUTED"
                continue
            # ---- warehouse: Layer-1 motion
            if r["wait_until"] > now:
                continue
            if r["after"]:
                after, r["after"] = r["after"], None
                wh_after(w, r, after)
            if r["route"]:
                wp = r["route"][0]
                r["status"] = wp.get("status", "MOVING")
                dx, dy = wp["x"] - r["x"], wp["y"] - r["y"]
                d = math.hypot(dx, dy)
                step = SPEED[r["kind"]] * dt
                tm["bat"] = round(max(8.0, tm["bat"] - 0.06 * dt), 2)
                if r["kind"] == "drone":
                    tm["alt_m"] = 4.5
                if d <= step:
                    r["x"], r["y"] = wp["x"], wp["y"]
                    r["route"].pop(0)
                    wh_arrive(w, r, wp.get("act"), now)
                else:
                    r["x"] += dx / d * step
                    r["y"] += dy / d * step
                lt = r["trail"][-1]
                if math.hypot(r["x"] - lt[0], r["y"] - lt[1]) > 2.0:
                    r["trail"].append([round(r["x"], 1), round(r["y"], 1)])
                    r["trail"] = r["trail"][-60:]
            elif r["status"] not in ("PICKING", "DROPPING"):
                at_home = math.hypot(r["x"] - r["home"][0], r["y"] - r["home"][1]) < 0.6
                if r["kind"] == "drone":
                    tm["alt_m"] = 0.0 if at_home else 4.5
                if at_home and tm["bat"] < 99.5:
                    r["status"] = "CHARGING"
                    tm["bat"] = round(min(100.0, tm["bat"] + 2.5 * dt), 2)
                else:
                    r["status"] = "IDLE"
        w.pulses = [p for p in w.pulses if now - p["born"] < 2.0]
        await asyncio.sleep(0.1)


# ============================================================================================
# Optional Zcash RPC probe (read-only, never required)
# ============================================================================================
NETWORK: dict = {
    "mode": "local-adapter",
    "label": "LOCAL ADAPTER",
    "detail": "512 B memos, Ed25519 signatures, X25519 + ChaCha20-Poly1305 note model; nothing is broadcast on-chain",
    "rpc": {"configured": False},
}


def probe_zcash_rpc(url: str) -> dict:
    body = json.dumps({"jsonrpc": "1.0", "id": "z-swarm", "method": "getblockchaininfo", "params": []}).encode()
    req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"})
    user, pwd = os.getenv("ZCASH_RPC_USER"), os.getenv("ZCASH_RPC_PASSWORD")
    if user:
        req.add_header("Authorization", "Basic " + base64.b64encode(f"{user}:{pwd or ''}".encode()).decode())
    with urllib.request.urlopen(req, timeout=2.5) as resp:
        result = json.loads(resp.read().decode())["result"]
    return {"chain": result.get("chain"), "height": result.get("blocks")}


async def init_network() -> None:
    url = os.getenv("ZCASH_RPC_URL")
    if not url:
        return
    NETWORK["rpc"] = {"configured": True, "url_host": re.sub(r"^https?://([^/@]*@)?", "", url).split("/")[0]}
    try:
        info = await asyncio.to_thread(probe_zcash_rpc, url)
        NETWORK["rpc"].update({"reachable": True, **info})
        NETWORK["label"] = f"LOCAL ADAPTER · {info['chain']} node h={info['height']}"
        NETWORK["detail"] += f"; {info['chain']} node reachable (read-only probe), memos still via local adapter"
    except Exception as exc:  # noqa: BLE001 - any failure means fallback
        NETWORK["rpc"].update({"reachable": False, "error": type(exc).__name__})
        NETWORK["detail"] += "; ZCASH_RPC_URL set but unreachable -> fallback to local adapter"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_network()
    task = asyncio.create_task(simulation_loop())
    try:
        yield
    finally:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass


app = FastAPI(title="Z-Swarm: private commands and a black box for machines", lifespan=lifespan)

# ============================================================================================
# Static files
# ============================================================================================
NO_CACHE = {"Cache-Control": "no-cache"}
STATIC_JS = ("scene3d.js", "scene_kit.js", "scene_home.js", "scene_warehouse.js", "scene_greenhouse.js", "director.js")


@app.get("/")
async def root():
    return FileResponse(BASE_DIR / "index.html", headers=NO_CACHE)


@app.get("/prompter")
async def prompter():
    return FileResponse(BASE_DIR / "prompter.html", headers=NO_CACHE)


@app.get("/{name}.js")
async def js_file(name: str):
    if f"{name}.js" not in STATIC_JS:
        raise HTTPException(status_code=404)
    return FileResponse(BASE_DIR / f"{name}.js", media_type="text/javascript", headers=NO_CACHE)


@app.get("/vendor/{name}")
async def vendor_file(name: str):
    """Offline copy of three.module.js. 404 -> the frontend falls back to a CDN."""
    path = BASE_DIR / "vendor" / name
    if not re.fullmatch(r"[A-Za-z0-9_.-]+\.js", name) or not path.is_file():
        raise HTTPException(status_code=404, detail="not vendored")
    return FileResponse(path, media_type="text/javascript")


# ============================================================================================
# API
# ============================================================================================
class IntentRequest(BaseModel):
    task: str = Field(..., pattern=r"^[A-Z][A-Z0-9_]{1,31}$")
    x: float = 50.0
    y: float = 50.0
    target_robot: Optional[str] = None
    note: Optional[str] = Field(None, max_length=4000, description="Free text; demonstrates the 512 B guard")


class ClockRequest(BaseModel):
    epoch: Optional[float] = None       # desired 'now' (unix seconds); null resets to real time


def get_node(rid: str) -> dict:
    if rid not in WORLD.robots:
        raise HTTPException(status_code=404, detail="Unknown node")
    return WORLD.robots[rid]


def public_robot(r: dict) -> dict:
    out = {k: r[k] for k in ("id", "kind", "name", "x", "y", "home", "status", "telemetry", "trail")}
    out["route"] = [[round(p["x"], 1), round(p["y"], 1), 1 if p.get("act") else 0] for p in r["route"]]
    if r.get("pick"):
        out["pick"] = r["pick"]
    return out


@app.get("/api/state")
async def get_state():
    w = WORLD
    return {
        "scenario": w.scenario,
        "scenario_label": SCENARIOS[w.scenario]["label"],
        "mobile": SCENARIOS[w.scenario]["mobile"],
        "mission_id": w.mission_id,
        "clock": w.now(),
        "robots": [public_robot(r) for r in w.robots.values()],
        "tx_count": len(w.wire),
        # observer view: what anyone reading the chain gets (every record is the same size)
        "ledger": [{"n": i + 1, "txid": t["txid"], "epk": t["epk"][:24], "ct": t["ct"][:96], "bytes": t["bytes"]}
                   for i, t in list(enumerate(w.wire))[-12:]][::-1],
        # operator view: Layer-1 knowledge of the hub and the devices about each record
        "outbox": w.outbox[-12:][::-1],
        "pulses": w.pulses,
        "events": w.events[-20:],
        "tampered": {rid: a is not None for rid, a in w.attack.items()},
        "attack": w.attack,
        "keys": {rid: {"ivk_fp": s.ivk_fp, "pk_fp": s.pk_fp} for rid, s in w.seg.items()},
        "memo": {"bytes": MEMO_BYTES, "header": HDR_BYTES, "sig": SIG_BYTES, "max_body": MAX_BODY},
        "network": NETWORK,
    }


@app.post("/api/scenario/{name}")
async def set_scenario(name: str):
    """Switch use case = start a new mission: fresh keys, empty journals and ledger."""
    if name not in SCENARIOS:
        raise HTTPException(status_code=404, detail=f"Unknown scenario; use one of {list(SCENARIOS)}")
    WORLD.reset(name)
    return {"ok": True, "scenario": name, "mission_id": WORLD.mission_id}


@app.post("/api/clock")
async def set_clock(req: ClockRequest):
    """Story clock for the video (e.g. 02:14). Journal timestamps follow it."""
    WORLD.clock_offset = 0.0 if req.epoch is None else req.epoch - time.time()
    return {"ok": True, "clock": WORLD.now()}


def choose_node(w: World, task: str, x: float, y: float, target: Optional[str]) -> str:
    cfg = SCENARIOS[w.scenario]
    if task not in cfg["tasks"]:
        raise HTTPException(status_code=422, detail=f"{task} is not a {cfg['label']} task: use one of {list(cfg['tasks'])}")
    need = cfg["tasks"][task]
    capable = [rid for rid in NODE_IDS if not need or need in w.robots[rid]["telemetry"]]
    if not capable:
        raise HTTPException(status_code=422, detail=f"No node can execute {task}")
    if target and target in w.robots:
        if target not in capable:
            names = " / ".join(f"{c} {cfg['names'][c]}" for c in capable)
            raise HTTPException(status_code=422, detail=f"{target} ({cfg['names'][target]}) has no '{need}' actuator for {task}: use {names} or AUTO")
        return target
    if w.scenario == "warehouse":
        idle = [rid for rid in capable if not w.robots[rid]["route"]] or capable
        return min(idle, key=lambda rid: math.hypot(w.robots[rid]["x"] - x, w.robots[rid]["y"] - y))
    return min(capable, key=lambda rid: math.hypot(QUAD[rid][0] - x, QUAD[rid][1] - y))


@app.post("/api/intent")
async def send_intent(req: IntentRequest):
    w = WORLD
    rid = choose_node(w, req.task, req.x, req.y, req.target_robot)
    r = w.robots[rid]
    x, y = clamp(req.x, 2.0, 98.0), clamp(req.y, 2.0, 98.0)
    ts = int(w.now())
    body = {"t": req.task, "x": round(x, 1), "y": round(y, 1), "tm": dict(r["telemetry"])}
    if body["tm"].get("cargo"):
        body["tm"]["cargo"] = body["tm"]["cargo"].get("tote")
    if req.note:
        body["note"] = req.note
    seq = w.gw_seq[rid] + 1
    try:
        memo = build_memo(T_INTENT, seq, ts, body, w.gw_sk, w.mission_id, rid)   # budget check BEFORE any state change
    except MemoTooLarge as exc:
        raise HTTPException(status_code=413, detail={
            "error": "MEMO_TOO_LARGE", "message": str(exc), "body_bytes": exc.body_bytes, "chars": exc.chars,
            "header": HDR_BYTES, "sig": SIG_BYTES, "total_bytes": exc.total, "memo_limit": MEMO_BYTES, "max_body": MAX_BODY,
        })
    w.gw_seq[rid] = seq
    rec = w.publish(memo, rid, "INTENT", "downlink", seq, req.task)
    res = w.deliver(rid, memo)
    c = res.get("commit") or {}
    return {"ok": True, "chosen_robot": rid, "task": req.task, "seq": seq, "txid": rec["txid"],
            "memo_used": parse_memo(memo)["used"], "memo_bytes": MEMO_BYTES, "wire_bytes": rec["bytes"],
            "merkle_root": c.get("merkle_root"), "leaves": c.get("leaves"), "accepted": res["accepted"]}


# ---------------------------------------------------------------------------- attacks
def _last_intent_index(log: List[str], prefer: str = "UNLOCK_DOOR") -> int:
    idx = [i for i, e in enumerate(log) if "|INTENT|" in e]
    if not idx:
        return -1
    pref = [i for i in idx if f"|{prefer}|" in log[i]]
    return (pref or idx)[-1]


@app.post("/api/attack/{kind}/{rid}")
async def attack(kind: str, rid: str):
    get_node(rid)
    w = WORLD
    ts = int(w.now())
    log = w.journal[rid]
    if kind in ("tamper", "coverup"):
        i = _last_intent_index(log)
        if i < 0:
            raise HTTPException(status_code=409, detail=f"{rid} has no committed intents yet: send one first")
        if w.journal_backup[rid] is None:
            w.journal_backup[rid] = list(log)
        if kind == "tamper":
            parts = log[i].split("|")
            parts[3] = "LOCK_DOOR" if parts[3] == "UNLOCK_DOOR" else "NOOP"
            log[i] = "|".join(parts)
            w.attack[rid] = "tamper"
            return {"ok": True, "attack": kind, "robot_id": rid, "leaf": i + 1, "edited": log[i]}
        # cover-up: the device is fully compromised (attacker holds its signing key). Erase the entry,
        # then anchor a fresh, validly signed commit that matches the edited journal.
        erased = log.pop(i)
        root = compute_merkle_root(log)
        w.commit_seq[rid] += 1
        memo = build_memo(T_COMMIT, w.commit_seq[rid], ts, {"n": len(log), "r": root}, w.seg[rid].sk, w.mission_id, rid)
        w.publish(memo, rid, "COMMIT", "uplink", w.commit_seq[rid], "cover-up")
        w.attack[rid] = "coverup"
        return {"ok": True, "attack": kind, "robot_id": rid, "leaf": i + 1, "erased": erased, "new_root": root}
    if kind == "replay":
        if not w.accepted_memos[rid]:
            raise HTTPException(status_code=409, detail=f"{rid} has not accepted any intent yet")
        memos = w.accepted_memos[rid]
        pref = [m for m in memos if parse_memo(m)["body"].get("t") == "UNLOCK_DOOR"]
        memo = (pref or memos)[-1]
        p = parse_memo(memo)
        w.publish(memo, rid, "INTENT", "downlink", p["seq"], "replay")
        res = w.deliver(rid, memo, replayed=True)
        return {"ok": True, "attack": kind, "robot_id": rid, "task": p["body"].get("t"), **res}
    if kind == "forge":
        # someone with only the viewing key (e.g. the auditor) plants a commit signed with its own key
        rogue = Ed25519PrivateKey.generate()
        seq = w.commit_seq[rid] + 1
        memo = build_memo(T_COMMIT, seq, ts, {"n": max(1, len(log)), "r": secrets.token_hex(32)}, rogue, w.mission_id, rid)
        w.publish(memo, rid, "COMMIT", "uplink", seq, "forged")
        w.event(type="forge", rid=rid)
        return {"ok": True, "attack": kind, "robot_id": rid, "seq": seq}
    raise HTTPException(status_code=404, detail="attack must be tamper | coverup | replay | forge")


@app.post("/api/restore/{rid}")
async def restore(rid: str):
    """Restore the original journal from backup. The chain keeps every record (it cannot be undone)."""
    get_node(rid)
    w = WORLD
    if w.journal_backup[rid] is not None:
        w.journal[rid] = w.journal_backup[rid]
        w.journal_backup[rid] = None
    w.attack[rid] = None
    return {"ok": True, "robot_id": rid}


# ---------------------------------------------------------------------------- audit
def audit_segment(w: World, rid: str) -> dict:
    seg = w.seg[rid]
    own, sealed_total = [], 0
    for rec in w.wire:
        memo = try_open_note(rec, seg.ivk)
        if memo is None:
            sealed_total += 1
            continue
        own.append((rec, memo))
    sealed_by = {}
    for o in w.outbox:                      # breakdown for the UI only (operator knowledge)
        if o["segment"] != rid:
            sealed_by[o["segment"]] = sealed_by.get(o["segment"], 0) + 1

    events, commits, forged, intents = [], [], 0, []
    for rec, memo in own:
        p = parse_memo(memo)
        signer = seg.pk if p["type"] == T_COMMIT else w.gw_pk
        ok = verify_memo(p, signer, w.mission_id, rid)
        events.append({"txid": rec["txid"][:10], "kind": p["kind"], "seq": p["seq"], "ts": p["ts"], "used": p["used"],
                       "sig_ok": ok, "body": p["body"]})
        if not ok:
            forged += 1
            continue
        if p["type"] == T_COMMIT:
            commits.append(p)
        else:
            intents.append(p)

    journal = w.journal[rid]
    leaves = [leaf_hash(e) for e in journal]
    checks = []
    for c in sorted(commits, key=lambda c: c["seq"]):
        n = c["body"]["n"]
        ok = n <= len(leaves) and merkle_root_from_leaves(leaves[:n]) == c["body"]["r"]
        checks.append({"seq": c["seq"], "n": n, "ok": ok})
    failed = [c for c in checks if not c["ok"]]
    suspect = None
    if failed:
        first_bad = min(c["n"] for c in failed)
        last_good = max((c["n"] for c in checks if c["ok"] and c["n"] < first_bad), default=0)
        suspect = [last_good + 1, first_bad]
    if not failed:
        verdict = "VERIFIED"
    elif any(c["ok"] and c["n"] >= suspect[1] for c in checks):
        verdict = "HISTORY_REWRITE"      # a signed root matches the edited journal while older anchors contradict it
    else:
        verdict = "TAMPERED"

    # every gateway-signed intent the node accepted must still be in its journal
    logged = {int(m.group(1)) for e in journal for m in [re.search(r"\|INTENT\|seq=(\d+)\|", e)] if m}
    rejected = {int(m.group(1)) for e in journal for m in [re.search(r"\|REJECT\|REPLAY\|seq=(\d+)", e)] if m}
    seen, missing = set(), []
    for p in intents:
        if p["seq"] in seen:
            continue
        seen.add(p["seq"])
        if p["seq"] not in logged:
            missing.append({"seq": p["seq"], "task": p["body"].get("t"), "ts": p["ts"]})
    replays = sum(1 for e in journal if "|REJECT|REPLAY|" in e)
    testnet = testnet_anchors_for(w, rid)            # independent anchors on the real Zcash testnet, if recorded
    if verdict == "VERIFIED" and any(t["sig_ok"] and not t["journal_match"] for t in testnet):
        verdict = "HISTORY_REWRITE"
    last_valid = checks[-1] if checks else None
    committed_n = last_valid["n"] if last_valid else len(journal)
    return {
        "robot_id": rid, "name": w.robots[rid]["name"], "scenario": w.scenario, "mission_id": w.mission_id,
        "ivk_fp": seg.ivk_fp, "node_pk_fp": seg.pk_fp, "gateway_pk_fp": fingerprint(w.gw_pk.public_bytes_raw()),
        "verdict": verdict, "integrity_verified": verdict == "VERIFIED",
        "wire_total": len(w.wire), "trial_decrypted": len(own), "foreign_memos_sealed": sealed_total,
        "sealed_by_segment": sealed_by,
        "commits_checked": len(checks), "commits_failed": len(failed), "forged_rejected": forged,
        "replays_rejected": replays, "missing_intents": missing, "suspect_leaf_range": suspect,
        "journal_len": len(journal), "journal_tail": journal[-8:],
        "recomputed_root": merkle_root_from_leaves(leaves[:committed_n]),
        "chain_root": None if not commits else sorted(commits, key=lambda c: c["seq"])[-1]["body"]["r"],
        "decrypted_events": events[-14:],
        "testnet_anchors": testnet,
    }


@app.get("/api/audit/{rid}")
async def audit_robot(rid: str):
    get_node(rid)
    return audit_segment(WORLD, rid)


def make_bundle(w: World, rid: str) -> dict:
    """Audit bundle for verify.py: the whole chain (opaque), ONE viewing key, public keys, the journal."""
    seg = w.seg[rid]
    from cryptography.hazmat.primitives import serialization
    ivk_raw = seg.ivk.private_bytes(serialization.Encoding.Raw, serialization.PrivateFormat.Raw, serialization.NoEncryption())
    return {
        "format": "z-swarm-audit-bundle/v1", "mission": w.mission_id, "segment": rid, "name": w.robots[rid]["name"],
        "viewing_key": ivk_raw.hex(), "node_pubkey": seg.pk.public_bytes_raw().hex(),
        "gateway_pubkey": w.gw_pk.public_bytes_raw().hex(),
        "chain": [{"txid": t["txid"], "epk": t["epk"], "ct": t["ct"]} for t in w.wire],
        "journal": w.journal[rid],
    }


@app.get("/api/export/{rid}")
async def export_bundle(rid: str):
    get_node(rid)
    return make_bundle(WORLD, rid)


# ---------------------------------------------------------------------------- Zcash testnet anchor
# The live demo runs on the local adapter (ms latency, no faucet needed). To prove the format works on a
# real network, a segment's latest journal root is also written as a TEXT memo into a real shielded
# Zcash testnet transaction (sent from a normal wallet, e.g. Zkool). The memo is signed by the device key:
#   zswarm/1 anchor m=<mission> s=<segment> q=<commit seq> n=<leaves> r=<root hex> k=<device pubkey> sig=<ed25519>
# The audit bundle saved next to it lets anyone recompute the root with verify.py --anchor.
ANCHOR_DST = b"z-swarm/v1/anchor\x00"
ANCHOR_DIR = Path(os.getenv("ZSWARM_ANCHOR_DIR") or BASE_DIR / "anchors")
ANCHOR_LOG = ANCHOR_DIR / "testnet_anchors.json"
ANCHOR_RE = re.compile(r"^zswarm/1 anchor m=([0-9A-F]{6}) s=(R-[1-4]) q=(\d+) n=(\d+) r=([0-9a-f]{64}) k=([0-9a-f]{64}) sig=([0-9a-f]{128})$")
EXPLORER_TX = "https://testnet.zcashexplorer.app/transactions/"
PENDING_ANCHOR: Dict[str, dict] = {}


def anchor_message(mission: str, segment: str, seq: int, n: int, root: str) -> bytes:
    return ANCHOR_DST + f"{mission}\x00{segment}\x00{seq}\x00{n}\x00".encode() + bytes.fromhex(root)


def check_anchor_memo(text: str) -> dict:
    m = ANCHOR_RE.match(text.strip())
    if not m:
        return {"ok": False, "error": "not a zswarm/1 anchor memo"}
    mission, seg, seq, n, root, pk, sig = m.groups()
    try:
        Ed25519PublicKey.from_public_bytes(bytes.fromhex(pk)).verify(bytes.fromhex(sig), anchor_message(mission, seg, int(seq), int(n), root))
        sig_ok = True
    except InvalidSignature:
        sig_ok = False
    return {"ok": sig_ok, "sig_ok": sig_ok, "mission": mission, "segment": seg, "seq": int(seq), "n": int(n), "root": root, "node_pubkey": pk}


def bundle_matches_anchor(bundle: dict, a: dict) -> bool:
    """The saved bundle's journal recomputes the anchored root, and its device key is the memo's key."""
    j = bundle.get("journal", [])
    return (bundle.get("mission") == a["mission"] and bundle.get("segment") == a["segment"]
            and bundle.get("node_pubkey") == a["node_pubkey"] and a["n"] <= len(j)
            and merkle_root_from_leaves([leaf_hash(e) for e in j[:a["n"]]]) == a["root"])


def journal_matches_anchor(w: "World", a: dict) -> Optional[bool]:
    """Does the CURRENT device journal of this mission still recompute the anchored root? None = other mission."""
    if a.get("mission") != w.mission_id or a.get("segment") not in w.journal:
        return None
    j = w.journal[a["segment"]]
    return a["n"] <= len(j) and merkle_root_from_leaves([leaf_hash(e) for e in j[:a["n"]]]) == a["root"]


def testnet_anchors_for(w: "World", rid: str) -> List[dict]:
    """Recorded testnet anchors of the current mission + segment, each checked against the live journal."""
    out = []
    for e in load_anchor_log():
        if e.get("mission") == w.mission_id and e.get("segment") == rid:
            a = check_anchor_memo(e.get("memo", ""))
            out.append({"txid": e.get("txid"), "n": e.get("n"), "explorer": e.get("explorer"),
                        "sig_ok": a.get("sig_ok", False), "journal_match": bool(a.get("sig_ok")) and bool(journal_matches_anchor(w, a))})
    return out


def load_anchor_log() -> List[dict]:
    try:
        return json.loads(ANCHOR_LOG.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []


@app.post("/api/anchor/{rid}")
async def prepare_anchor(rid: str):
    """Commit the segment's journal now, then return the signed text memo to paste into a testnet wallet."""
    get_node(rid)
    w = WORLD
    c = w.commit(rid, int(w.now()))
    seg = w.seg[rid]
    msg = anchor_message(w.mission_id, rid, c["seq"], c["leaves"], c["merkle_root"])
    memo = (f"zswarm/1 anchor m={w.mission_id} s={rid} q={c['seq']} n={c['leaves']} r={c['merkle_root']} "
            f"k={seg.pk.public_bytes_raw().hex()} sig={seg.sk.sign(msg).hex()}")
    assert len(memo.encode()) <= MEMO_BYTES
    bundle = make_bundle(w, rid)
    bundle["anchor_memo"] = memo
    name = f"{w.mission_id}-{rid}"
    ANCHOR_DIR.mkdir(exist_ok=True)
    (ANCHOR_DIR / f"{name}-bundle.json").write_text(json.dumps(bundle, indent=1), encoding="utf-8")
    (ANCHOR_DIR / f"{name}-memo.txt").write_text(memo + "\n", encoding="utf-8")
    PENDING_ANCHOR[rid] = {"memo": memo, "bundle": f"anchors/{name}-bundle.json", **check_anchor_memo(memo)}
    return {"memo": memo, "bytes": len(memo.encode()), "max": MEMO_BYTES, "mission": w.mission_id, "segment": rid,
            "seq": c["seq"], "n": c["leaves"], "root": c["merkle_root"], "bundle": f"anchors/{name}-bundle.json"}


class TxidRequest(BaseModel):
    txid: str = Field(..., pattern=r"^[0-9a-fA-F]{64}$")


@app.post("/api/anchor/{rid}/txid")
async def record_anchor_txid(rid: str, req: TxidRequest):
    """Record the txid of the testnet transaction that carries the prepared memo."""
    get_node(rid)
    p = PENDING_ANCHOR.get(rid)
    if not p:
        raise HTTPException(status_code=409, detail="Prepare an anchor memo for this segment first")
    entry = {"network": "zcash-testnet", "txid": req.txid.lower(), "mission": p["mission"], "segment": rid,
             "seq": p["seq"], "n": p["n"], "root": p["root"], "memo": p["memo"], "bundle": p["bundle"],
             "explorer": EXPLORER_TX + req.txid.lower(), "recorded_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
    log = [e for e in load_anchor_log() if e.get("txid") != entry["txid"]] + [entry]
    ANCHOR_DIR.mkdir(exist_ok=True)
    ANCHOR_LOG.write_text(json.dumps(log, indent=1), encoding="utf-8")
    return {"ok": True, **entry}


@app.get("/api/anchors")
async def list_anchors():
    """Recorded testnet anchors, each re-checked: device signature on the memo, saved bundle recomputes the root,
    and - for the mission that is running now - whether the LIVE journal still matches (live: true/false/null)."""
    out = []
    for e in load_anchor_log():
        a = check_anchor_memo(e.get("memo", ""))
        try:
            bundle = json.loads((ANCHOR_DIR / Path(e.get("bundle", "")).name).read_text(encoding="utf-8"))
            bundle_ok = a.get("sig_ok", False) and bundle_matches_anchor(bundle, a)
        except (OSError, ValueError):
            bundle_ok = False
        live = journal_matches_anchor(WORLD, a) if a.get("sig_ok") else None
        out.append({**e, "sig_ok": a.get("sig_ok", False), "bundle_ok": bundle_ok, "live": live})
    return {"anchors": out, "mission_id": WORLD.mission_id}


class MemoCheckRequest(BaseModel):
    memo: str = Field(..., max_length=2048)


@app.post("/api/anchors/check")
async def check_memo_from_wallet(req: MemoCheckRequest):
    """Paste the memo text your wallet decrypted from the testnet transaction: is it signed by the device, and does
    the journal (live mission, or the saved bundle of an older mission) still recompute its root?"""
    a = check_anchor_memo(req.memo)
    if "error" in a:
        return {"ok": False, "verdict": "NOT_AN_ANCHOR", "detail": a["error"]}
    if not a["sig_ok"]:
        return {"ok": False, "verdict": "BAD_SIGNATURE", "detail": "the memo is not signed by the device key it names", **a}
    live = journal_matches_anchor(WORLD, a)
    if live is not None:
        return {"ok": live, "verdict": "MATCHES" if live else "HISTORY_REWRITE", "source": "live journal",
                "detail": (f"journal[:{a['n']}] of {a['segment']} recomputes the anchored root" if live else
                           f"the journal of {a['segment']} no longer recomputes the root anchored on Zcash testnet: history was rewritten"), **a}
    bundle_path = ANCHOR_DIR / f"{a['mission']}-{a['segment']}-bundle.json"
    try:
        bundle = json.loads(bundle_path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"ok": False, "verdict": "UNKNOWN_MISSION", "source": None,
                "detail": f"mission {a['mission']} is not running and no saved bundle exists for it", **a}
    ok = bundle_matches_anchor(bundle, a)
    return {"ok": ok, "verdict": "MATCHES" if ok else "HISTORY_REWRITE", "source": f"anchors/{bundle_path.name}",
            "detail": f"saved bundle {'recomputes' if ok else 'does NOT recompute'} the anchored root", **a}
