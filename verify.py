#!/usr/bin/env python3
"""
verify.py: offline verifier for a Z-Swarm audit bundle. "Don't trust our server, run this."

It re-implements the published format from scratch and does not import backend.py:
  1. trial-decrypts EVERY chain record with ONE viewing key (X25519 + BLAKE2b-256 KDF + ChaCha20-Poly1305);
  2. parses each 512-byte memo (0xFF | ver | type | seq | ts | len | body | Ed25519 sig | padding);
  3. verifies signatures: intents against the gateway key, commits against the device key, both bound to
     mission and segment;
  4. recomputes the journal's SHA-256 Merkle root (0x00 leaf, 0x01 node) for every anchored commit;
  5. checks that every signed intent on the chain is still present in the device journal.

Usage:  python verify.py zswarm-audit-<mission>-R-2.json      (exit code 0 = VERIFIED, 2 = not verified)
Needs:  pip install cryptography
"""
import hashlib
import json
import re
import struct
import sys

from cryptography.exceptions import InvalidSignature, InvalidTag
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
from cryptography.hazmat.primitives.ciphers.aead import ChaCha20Poly1305

HDR = struct.Struct(">BBBIIH")
DST = b"z-swarm/v1/memo-sig\x00"
PERSON = b"ZSwarm_NoteKDF__"


def open_note(rec, ivk):
    epk = bytes.fromhex(rec["epk"])
    key = hashlib.blake2b(ivk.exchange(X25519PublicKey.from_public_bytes(epk)) + epk, digest_size=32, person=PERSON).digest()
    try:
        return ChaCha20Poly1305(key).decrypt(b"\x00" * 12, bytes.fromhex(rec["ct"]), None)
    except InvalidTag:
        return None


def parse(memo):
    marker, ver, mtype, seq, ts, blen = HDR.unpack(memo[:13])
    assert len(memo) == 512 and marker == 0xFF and ver == 1, "not a z-swarm v1 memo"
    return {"type": mtype, "seq": seq, "ts": ts, "body": json.loads(memo[13:13 + blen]), "signed": memo[:13 + blen], "sig": memo[13 + blen:13 + blen + 64]}


def sig_ok(p, pub, mission, segment):
    try:
        pub.verify(p["sig"], DST + mission.encode() + b"\x00" + segment.encode() + b"\x00" + p["signed"])
        return True
    except InvalidSignature:
        return False


def merkle_root(entries):
    level = [hashlib.sha256(b"\x00" + e.encode()).digest() for e in entries]
    if not level:
        return hashlib.sha256(b"\x02empty").hexdigest()
    while len(level) > 1:
        if len(level) % 2:
            level.append(level[-1])
        level = [hashlib.sha256(b"\x01" + level[i] + level[i + 1]).digest() for i in range(0, len(level), 2)]
    return level[0].hex()


def verify(bundle):
    mission, seg = bundle["mission"], bundle["segment"]
    ivk = X25519PrivateKey.from_private_bytes(bytes.fromhex(bundle["viewing_key"]))
    node_pk = Ed25519PublicKey.from_public_bytes(bytes.fromhex(bundle["node_pubkey"]))
    gw_pk = Ed25519PublicKey.from_public_bytes(bytes.fromhex(bundle["gateway_pubkey"]))
    journal = bundle["journal"]

    mine = [m for m in (open_note(r, ivk) for r in bundle["chain"]) if m is not None]
    commits, intents, forged = [], [], 0
    for memo in mine:
        p = parse(memo)
        if not sig_ok(p, node_pk if p["type"] == 2 else gw_pk, mission, seg):
            forged += 1
            continue
        (commits if p["type"] == 2 else intents).append(p)
    checks = []
    for c in sorted(commits, key=lambda c: c["seq"]):
        n = c["body"]["n"]
        checks.append((c["seq"], n, n <= len(journal) and merkle_root(journal[:n]) == c["body"]["r"]))
    failed = [c for c in checks if not c[2]]
    logged = {int(m.group(1)) for e in journal for m in [re.search(r"\|INTENT\|seq=(\d+)\|", e)] if m}
    missing = sorted({(p["seq"], p["body"].get("t")) for p in intents if p["seq"] not in logged})
    if not failed:
        verdict = "VERIFIED"
    else:
        first_bad = min(n for _, n, ok in failed)
        verdict = "HISTORY_REWRITE" if any(ok and n >= first_bad for _, n, ok in checks) else "TAMPERED"
    return {
        "segment": f"{seg} {bundle.get('name', '')}".strip(), "mission": mission,
        "chain_records": len(bundle["chain"]), "opened_with_this_key": len(mine), "sealed": len(bundle["chain"]) - len(mine),
        "commits_checked": len(checks), "commits_failed": len(failed), "forged_ignored": forged,
        "intents_missing_from_journal": missing, "verdict": verdict,
    }


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(1)
    with open(sys.argv[1], encoding="utf-8") as f:
        r = verify(json.load(f))
    print(f"Segment {r['segment']} · mission {r['mission']}")
    print(f"  chain records         {r['chain_records']}  (opened with this viewing key: {r['opened_with_this_key']}, sealed: {r['sealed']})")
    print(f"  anchored roots        {r['commits_checked'] - r['commits_failed']}/{r['commits_checked']} match the journal")
    print(f"  forged memos ignored  {r['forged_ignored']}  (bad Ed25519 signature)")
    for seq, task in r["intents_missing_from_journal"]:
        print(f"  MISSING from journal  intent #{seq} {task} is signed on the chain but absent from the device journal")
    print(f"  VERDICT               {r['verdict']}")
    sys.exit(0 if r["verdict"] == "VERIFIED" else 2)


if __name__ == "__main__":
    main()
