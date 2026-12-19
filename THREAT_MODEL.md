# Z-Swarm threat model (one page)

**Assets:** what machines were told to do (commands, routes, order mix, climate settings) and what they actually
did (the device journal). **Goal:** keep the first private and make the second provable.

| # | Attacker / failure | Attack | Defence | What the UI shows |
|---|---|---|---|---|
| 1 | Chain observer (anyone) | Read commands, learn which device or what kind of message | Every record is a fixed-size sealed note (32 B epk + 528 B ciphertext); type, segment and length live inside | **What the chain sees**: identical 560 B records |
| 2 | Chain observer | Infer from memo length | Memo is always exactly 512 B (zero padding) | Memo anatomy: header + body + signature + padding = 512 |
| 3 | Thief of the device flash | Edit a journal entry | Every event is a leaf; after every event the device anchors (leaf count, Merkle root); audit checks **all** anchored roots | `TAMPERED`, suspect leaf |
| 4 | Fully compromised device or hub (has its signing key) | Erase the 02:14 unlock, then anchor a fresh, validly signed root for the edited journal (**cover-up**) | Older anchored roots contradict the edited journal; the gateway-signed intent is still on the chain | `HISTORY REWRITE`, intent "on-chain, not in journal" |
| 5 | Anyone who saw an old memo (e.g. a viewing-key holder) | **Replay** yesterday's signed `UNLOCK_DOOR` in a new transaction | Device enforces `seq > last accepted`; signature binds mission + segment, so no cross-room or cross-mission splicing | `REPLAY REJECTED`, door stays locked, rejection logged and anchored |
| 6 | Auditor / insurer (has a viewing key only) | **Forge** a commit to frame the owner | Viewing key (X25519) cannot produce an Ed25519 device signature | Forged commit ignored, audit stays `VERIFIED` |
| 7 | Auditor | Read other rooms | One key per segment (one ZIP-32 account each in Zcash terms); trial decryption fails on other segments | `SEALED` rooms, "N sealed (key fails)" |
| 8 | Buggy client / user | Oversized memo | Budget enforced before any state change | `413 MEMO_TOO_LARGE`, nothing published |
| 9 | Operator server | Lie in the audit UI | `verify.py` re-implements the format independently and verifies an exported bundle offline | same verdict, computed on the auditor's machine |

## Out of scope (stated, not hidden)

* **Network metadata:** Zcash hides sender, receiver, amount and memo, but not IP addresses or timing. Production
  needs Tor / a mixnet between the gateway and the node, plus batching and cover traffic.
* **Lying sensors:** a device that reports false data *before* hashing is not detected by Merkle commits. That
  needs attested sensors or cross-checks between devices.
* **Live chain:** the interactive demo uses a local chain adapter and a modelled note encryption (X25519 instead of
  the Pallas curve). Memo format, signatures, sequence numbers, Merkle commits and trial-decryption audit are real
  code and covered by `smoke_test.py`. The bridge to the real network is the testnet anchor: a device-signed
  journal root inside a shielded Zcash testnet transaction (README, section 3), checked by `verify.py --anchor`
  and by the app against the live journal. Until every commit is anchored this way, a fully compromised local
  chain could hide a rewrite between two testnet anchors.
* **Key management:** keys are derived per mission with HKDF and kept in process memory; the secure element is emulated.
