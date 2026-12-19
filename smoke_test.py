#!/usr/bin/env python3
"""
End-to-end smoke test for Z-Swarm. Start the server first, then:  python smoke_test.py [http://127.0.0.1:8000]
It resets the demo state. Unit checks import backend.py and verify.py from this folder.
"""
import asyncio
import json
import os
import sys
import tempfile
import time
import urllib.error
import urllib.request

os.environ["ZSWARM_ANCHOR_DIR"] = tempfile.mkdtemp(prefix="zswarm-anchor-test-")   # never touch ./anchors
import backend as B
import verify as V

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000").rstrip("/")
passed = failed = 0


def check(cond, msg):
    global passed, failed
    if cond:
        passed += 1
        print(f"  ok    {msg}")
    else:
        failed += 1
        print(f"  FAIL  {msg}")


def call(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method, headers={"Content-Type": "application/json"} if data else {})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"null")


def state():
    return call("GET", "/api/state")[1]


def tele(rid):
    return next(r for r in state()["robots"] if r["id"] == rid)["telemetry"]


def intent(task, rid=None, x=50, y=50, note=None):
    body = {"task": task, "x": x, "y": y, "target_robot": rid}
    if note:
        body["note"] = note
    return call("POST", "/api/intent", body)


# ---------------------------------------------------------------------------------------------
print("[1] memo format, signatures, note encryption, Merkle (unit)")
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey
sk = Ed25519PrivateKey.generate()
check(B.MAX_BODY == 435 and B.HDR_BYTES == 13, "budget: 512 = 13 header + 435 body + 64 signature")
m = B.build_memo(B.T_INTENT, 7, 1_700_000_000, {"t": "UNLOCK_DOOR"}, sk, "ABC123", "R-2")
p = B.parse_memo(m)
check(len(m) == 512 and m[0] == 0xFF, "every memo is exactly 512 bytes, first byte 0xFF (binary, not UTF-8 text)")
check(B.verify_memo(p, sk.public_key(), "ABC123", "R-2"), "Ed25519 signature verifies for the right mission and segment")
check(not B.verify_memo(p, sk.public_key(), "ABC123", "R-3"), "the same memo fails for another segment (no splicing)")
check(not B.verify_memo(p, sk.public_key(), "ZZZ999", "R-2"), "the same memo fails for another mission (no cross-mission replay)")
filler = lambda n: {"n": "x" * (n - 8)}                       # compact JSON {"n":"..."} has 8 bytes of overhead
check(len(B.build_memo(1, 1, 1, filler(435), sk, "M", "R-1")) == 512, "435-byte body fits exactly")
try:
    B.build_memo(1, 1, 1, filler(436), sk, "M", "R-1"); check(False, "436-byte body must raise")
except B.MemoTooLarge as e:
    check(e.total == 513, "436-byte body -> MemoTooLarge (513 B)")
ivk, other = X25519PrivateKey.generate(), X25519PrivateKey.generate()
rec = B.seal_note(m, ivk.public_key())
check(B.try_open_note(rec, ivk) == m, "the viewing key opens its own note")
check(B.try_open_note(rec, other) is None, "another viewing key fails (trial decryption)")
check(len(bytes.fromhex(rec["ct"])) == 528 and len(bytes.fromhex(rec["epk"])) == 32, "chain record = 32 B epk + 528 B ciphertext, always")
check(B.compute_merkle_root(["a", "b"]) != B.compute_merkle_root(["b", "a"]), "Merkle root is order-sensitive")
r3, r4 = B.compute_merkle_root(["a", "b", "c"]), B.compute_merkle_root(["a", "b", "c", "c"])
check(r3 == r4 and (3, r3) != (4, r4), "duplicate-last-leaf roots collide (CVE-2012-2459), so each commit also carries the leaf count")

# ---------------------------------------------------------------------------------------------
print("\n[2] Smart Home: devices, routing, budget")
st, d = call("POST", "/api/scenario/home")
check(st == 200 and d["scenario"] == "home", f"new mission {d['mission_id']}: fresh keys")
s = state()
check(len({k["ivk_fp"] for k in s["keys"].values()}) == 4, "four distinct viewing keys (one per room)")
for task, rid, key, want in [("TOGGLE_TV", "R-1", "tv", "ON"), ("TOGGLE_CURTAINS", "R-1", "curtains", "CLOSED"), ("START_VACUUM", "R-1", "vacuum", "CLEANING"),
                             ("TOGGLE_WINDOW", "R-3", "window", "OPEN"), ("TOGGLE_LIGHT", "R-3", "light", "ON"), ("HOOD_BOOST", "R-4", "hood", "ON"),
                             ("UNLOCK_DOOR", "R-2", "door", "UNLOCKED"), ("LOCK_DOOR", "R-2", "door", "LOCKED")]:
    st, d = intent(task, rid)
    check(st == 200 and d["accepted"] and tele(rid)[key] == want, f"{task} -> {rid} {key}={want} (memo {d.get('memo_used')}/512 B used)")
st, d = intent("UNLOCK_DOOR", None, 25, 25)
check(st == 200 and d["chosen_robot"] == "R-2", "UNLOCK_DOOR clicked in the living room auto-routes to R-2 (the only door)")
intent("LOCK_DOOR", "R-2")
st, d = intent("UNLOCK_DOOR", "R-1")
check(st == 422, "UNLOCK_DOOR sent to the living room -> 422 (no door actuator)")
before = state()["tx_count"]
note = "Ночная заметка 🔑 " * 30
st, d = intent("TOGGLE_LIGHT", "R-2", note=note)
check(st == 413 and d["detail"]["error"] == "MEMO_TOO_LARGE", f"oversized note -> 413 ({d['detail']['body_bytes']} B body for {d['detail']['chars']} chars: bytes, not chars)")
check(state()["tx_count"] == before, "413 changed nothing: no record was published")
s = state()
check(len({r["bytes"] for r in s["ledger"]}) == 1, f"observer view: every chain record has the same size ({s['ledger'][0]['bytes']} B)")
check(all(set(r) == {"n", "txid", "epk", "ct", "bytes"} for r in s["ledger"]), "observer view carries no type, segment or length")

# ---------------------------------------------------------------------------------------------
print("\n[3] audit with ONE viewing key, and the attacks")
st, a = call("GET", "/api/audit/R-2")
check(st == 200 and a["verdict"] == "VERIFIED", f"R-2 VERIFIED ({a['commits_checked']} roots match)")
check(a["trial_decrypted"] + a["foreign_memos_sealed"] == a["wire_total"] and a["foreign_memos_sealed"] > 0, f"key opened {a['trial_decrypted']} records, {a['foreign_memos_sealed']} stay sealed")
check(all(e["sig_ok"] for e in a["decrypted_events"]), "every decrypted memo has a valid signature")
st, d = call("POST", "/api/attack/replay/R-2")
check(st == 200 and not d["accepted"] and d["reason"] == "REPLAY" and tele("R-2")["door"] == "LOCKED", f"replay of {d['task']} #{d['seq']} rejected (last {d['last']}), door stays LOCKED")
st, d = call("POST", "/api/attack/forge/R-2")
st, a = call("GET", "/api/audit/R-2")
check(a["verdict"] == "VERIFIED" and a["forged_rejected"] == 1 and a["replays_rejected"] == 1, "forged commit ignored (bad signature), replay logged; audit still VERIFIED")
st, d = call("POST", "/api/attack/coverup/R-2")
check(st == 200 and "UNLOCK_DOOR" in d["erased"], f"cover-up erased leaf #{d['leaf']} and anchored a validly signed root")
st, a = call("GET", "/api/audit/R-2")
check(a["verdict"] == "HISTORY_REWRITE" and any(m["task"] == "UNLOCK_DOOR" for m in a["missing_intents"]), f"HISTORY_REWRITE detected, UNLOCK_DOOR missing from the journal, suspect leaf {a['suspect_leaf_range']}")
st, bundle = call("GET", "/api/export/R-2")
r = V.verify(bundle)
check(r["verdict"] == "HISTORY_REWRITE" and r["sealed"] == a["foreign_memos_sealed"], "verify.py (independent code) reaches the same verdict offline")
call("POST", "/api/attack/tamper/R-3")
st, a = call("GET", "/api/audit/R-3")
check(a["verdict"] == "TAMPERED" and a["suspect_leaf_range"], f"tamper on R-3 detected, suspect leaf {a['suspect_leaf_range']}")
call("POST", "/api/restore/R-3")
st, a = call("GET", "/api/audit/R-3")
check(a["verdict"] == "VERIFIED", "R-3 restored from backup -> VERIFIED")
st, d = call("POST", "/api/clock", {"epoch": 1_800_000_000})
check(st == 200 and abs(d["clock"] - 1_800_000_000) < 2, "story clock can be set for the video")
call("POST", "/api/clock", {"epoch": None})

# ---------------------------------------------------------------------------------------------
print("\n[4] Warehouse: pick orders and scan")
call("POST", "/api/scenario/warehouse")
st, d = intent("PICK_ORDER", "R-1", 33, 26)
check(st == 200 and d["chosen_robot"] == "R-1", "PICK_ORDER (aisle B) accepted by Picker 1")
st, d = intent("SCAN_AISLE", None, 52, 30)
check(st == 200 and d["chosen_robot"] == "R-4", "SCAN_AISLE auto-routes to the scout drone")
st, d = intent("PICK_ORDER", "R-4", 33, 26)
check(st == 422, "PICK_ORDER to the drone -> 422 (no lift)")
t0, picked, delivered = time.time(), False, False
while time.time() - t0 < 45 and not delivered:
    s = state()
    r1 = next(r for r in s["robots"] if r["id"] == "R-1")
    picked = picked or bool(r1["telemetry"].get("cargo"))
    delivered = any(e["type"] == "drop" and e["rid"] == "R-1" for e in s["events"])
    time.sleep(0.5)
check(picked and delivered, f"Picker 1 fetched a tote and delivered it to packing ({time.time() - t0:.0f} s)")
st, a = call("GET", "/api/audit/R-1")
check(a["verdict"] == "VERIFIED" and any("PICKED" in e for e in a["journal_tail"]) and any("DELIVERED" in e for e in a["journal_tail"]), "R-1 journal holds PICKED + DELIVERED, every root matches")

# ---------------------------------------------------------------------------------------------
print("\n[5] Greenhouse: irrigation, grow lights, vents, shade")
call("POST", "/api/scenario/greenhouse")
soil0 = tele("R-1")["soil"]
for task, key, want in [("IRRIGATE", "soil", None), ("TOGGLE_GROW_LIGHTS", "grow", "ON"), ("TOGGLE_VENTS", "vents", "OPEN"), ("TOGGLE_SHADE", "shade", "DEPLOYED")]:
    st, d = intent(task, "R-1")
    v = tele("R-1")[key]
    check(st == 200 and (v > soil0 if want is None else v == want), f"{task} -> {key}={v}")
st, a = call("GET", "/api/audit/R-1")
check(a["verdict"] == "VERIFIED" and "tm" in a["decrypted_events"][0]["body"], "sensor snapshot is sealed inside each command memo")

# ---------------------------------------------------------------------------------------------
print("\n[6] Zcash testnet anchor memo (unit, temp folder)")
B.WORLD.reset("home")
for t in ("UNLOCK_DOOR", "LOCK_DOOR"):
    B.WORLD.log("R-2", f"{int(time.time())}|INTENT|seq=0|{t}|test")
prep = asyncio.run(B.prepare_anchor("R-2"))
chk = B.check_anchor_memo(prep["memo"])
check(prep["bytes"] <= 512 and prep["memo"].isascii(), f"anchor memo is plain ASCII text, {prep['bytes']} B <= 512 B")
check(chk["sig_ok"] and chk["n"] == 2 and chk["root"] == prep["root"], "anchor memo carries n + root, signed by the device key")
bad = prep["memo"].replace(" n=2 ", " n=1 ")
check(not B.check_anchor_memo(bad)["sig_ok"], "editing n inside the memo breaks the device signature")
rec = asyncio.run(B.record_anchor_txid("R-2", B.TxidRequest(txid="ab" * 32)))
lst = asyncio.run(B.list_anchors())["anchors"]
check(rec["ok"] and lst and lst[-1]["sig_ok"] and lst[-1]["bundle_ok"], "txid recorded; saved bundle recomputes the anchored root")
bundle = json.load(open(os.path.join(os.environ["ZSWARM_ANCHOR_DIR"], os.path.basename(prep["bundle"])), encoding="utf-8"))
check(V.check_anchor(bundle, prep["memo"])["ok"], "verify.py --anchor: MATCHES on the untouched bundle")
bundle["journal"][0] = bundle["journal"][0].replace("UNLOCK", "LOCK")
check(not V.check_anchor(bundle, prep["memo"])["ok"], "verify.py --anchor: FAILS once the journal is edited")
chk = asyncio.run(B.check_memo_from_wallet(B.MemoCheckRequest(memo=prep["memo"])))
check(chk["verdict"] == "MATCHES" and chk["source"] == "live journal", "memo pasted from the wallet: MATCHES the live journal")
check(asyncio.run(B.list_anchors())["anchors"][-1]["live"] is True, "recorded anchor of the running mission: live journal matches")
B.WORLD.journal["R-2"][0] = B.WORLD.journal["R-2"][0].replace("UNLOCK", "LOCK")          # rewrite history after anchoring
chk = asyncio.run(B.check_memo_from_wallet(B.MemoCheckRequest(memo=prep["memo"])))
check(chk["verdict"] == "HISTORY_REWRITE", "after a journal rewrite the testnet memo says HISTORY_REWRITE")
check(asyncio.run(B.list_anchors())["anchors"][-1]["live"] is False and B.audit_segment(B.WORLD, "R-2")["testnet_anchors"][0]["journal_match"] is False,
      "anchor list and audit both show the testnet anchor contradicting the journal")
check(asyncio.run(B.check_memo_from_wallet(B.MemoCheckRequest(memo=bad)))["verdict"] == "BAD_SIGNATURE", "an edited memo is rejected: BAD_SIGNATURE")

call("POST", "/api/scenario/home")
print(f"\n{'ALL ' if not failed else ''}{passed} CHECKS PASSED" + (f", {failed} FAILED" if failed else "") + " · demo reset to Smart Home")
sys.exit(1 if failed else 0)
