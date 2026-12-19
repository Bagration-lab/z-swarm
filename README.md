# Z-Swarm: a black box for machines, private on Zcash

> **Zcash Build Weekend · 19–20 Dec 2026** · track: **Records & Verification** (also Governance & Coordination)
>
> Planes have a flight recorder that nobody on board can quietly edit. Smart homes, warehouse robots and
> farms do not, and their commands are exactly what attackers and competitors want to read.
> **Z-Swarm** sends every machine command as a **signed, replay-proof, fixed-size 512-byte shielded memo**,
> anchors every device journal as a **32-byte Merkle root**, and gives auditors **one viewing key per room,
> robot or sector**: an audit opens one door, not the whole house.

![Smart Home at dusk: signed commands fly through the Zcash pool](docs/home.jpg)

| Audit with one viewing key: history rewrite detected | Warehouse: signed pick orders | Greenhouse: irrigation, grow lights, vents, shade |
|---|---|---|
| ![audit](docs/audit.jpg) | ![warehouse](docs/warehouse.jpg) | ![greenhouse](docs/greenhouse.jpg) |

## Run it (1 minute)

```bash
pip install -r requirements.txt               # fastapi, uvicorn, cryptography
python -m uvicorn backend:app --port 8000
# open http://127.0.0.1:8000
```

* No build step. three.js is vendored in `vendor/` (MIT) and the page falls back to a CDN, then to a 2D canvas.
* **Scripted 3-minute demo:** press **▶ Play 3-min demo** (or `D`). Open `http://127.0.0.1:8000/prompter`
  in a second window for the synced narration (teleprompter). `?lowfx` disables shadows on weak GPUs.
* Tests (server running; they reset the demo): `python smoke_test.py` → 49 checks.
* Offline verification: press **Export audit bundle** (`E`), then `python verify.py zswarm-audit-<mission>-R-2.json`.

## What is new

1. **Selective audit mapped to physical space.** Each room, robot or greenhouse sector is its own key segment
   (in Zcash terms, its own ZIP-32 account). The insurer gets the front door's viewing key and literally cannot
   decrypt the bedroom: the key is tried on every chain record and fails.
2. **A tamper-evident black box in 32 bytes.** Every device event is a leaf in an append-only journal. After each
   event the device anchors `(leaf count, SHA-256 Merkle root)` in a memo. Editing, deleting or re-anchoring the
   journal is detected and localised to a leaf.
3. **Commands you can't replay or forge, within the 512-byte budget.** Intents are Ed25519-signed by the gateway,
   bound to mission + segment, and carry a sequence number the device enforces.
4. **Read ≠ write.** A viewing key reads and verifies but cannot sign, so an auditor cannot frame the operator.

## Two layers

```
 LAYER 1 · local, milliseconds                    LAYER 2 · Zcash, seconds to minutes
 ─────────────────────────────                    ───────────────────────────────────────────────
 lights, TV, curtains, window, vacuum,            one shielded memo per message, always 512 bytes:
 smart lock, hood / pickers, drone /                • INTENT  gateway → device   signed command + sensor snapshot
 irrigation, grow lights, vents, shade              • COMMIT  device  → chain    leaf count + 32-byte Merkle root
          │
          └─ device journal (flash) + append-only hash chain (secure element) ──► COMMIT after every event
```

Real-time control never waits for a block (~75 s). Zcash carries intents and anchors the journal.

## The 512-byte memo

| Bytes | Field |
|---|---|
| 1 | `0xFF`: not valid UTF-8, so wallets treat the memo as binary data, not text |
| 1 | version (`1`) |
| 1 | type (`1` INTENT, `2` COMMIT) |
| 4 | sequence number (device rejects `seq ≤ last accepted`) |
| 4 | timestamp |
| 2 | body length |
| ≤ 435 | body: compact JSON (`{"t":"UNLOCK_DOOR","x":..,"y":..,"tm":{sensor snapshot}}` or `{"n":leaves,"r":root}`) |
| 64 | Ed25519 signature over `DST ‖ mission ‖ segment ‖ header ‖ body` |
| rest | zero padding to exactly 512 bytes |

An oversized body is refused with **HTTP 413 `MEMO_TOO_LARGE`** before any state changes. The demo shows it with a
Cyrillic + emoji note, because the budget counts bytes, not characters.

## What the chain sees vs what the owner sees

* **Observer view:** every record is the same size (32-byte ephemeral key + 528-byte ciphertext). No type, no
  recipient, no length.
* **Owner view:** the hub's own knowledge: which segment, which command, how many bytes of the 512 are used.

**Note-encryption model.** In this MVP each record is sealed to the segment's viewing key with ephemeral X25519,
a BLAKE2b-256 KDF and ChaCha20-Poly1305 with a zero nonce (the key is unique per note). This models
Orchard note encryption, which uses the same pattern on the Pallas curve. Auditors find their records by
**trial decryption**, like a Zcash wallet scanning the chain.

## Keys (per mission, HKDF from one seed)

| Key | Holder | Can |
|---|---|---|
| segment viewing key (X25519) | device + auditor of that segment | decrypt that segment's memos only |
| device signing key (Ed25519) | device secure element | sign COMMITs |
| gateway signing key (Ed25519) | owner / fleet gateway | sign INTENTs |

## Attacks you can run in the UI

| Button | What happens | Result |
|---|---|---|
| **Tamper** (`T`) | a journal entry is rewritten in flash | audit: `TAMPERED`, suspect leaf shown |
| **Cover-up** (`U`) | compromised device erases the 02:14 unlock and anchors a new, validly signed root | audit: `HISTORY REWRITE`; the signed intent is on the chain but missing from the journal |
| **Replay** (`P`) | an old signed `UNLOCK_DOOR` memo is sent again | device: `REPLAY REJECTED`, door stays locked, rejection is logged |
| **Forge commit** (`F`) | someone with only a viewing key plants a commit | ignored: bad signature, audit stays `VERIFIED` |
| **Overflow 413** (`X`) | memo body larger than 435 bytes | `413 MEMO_TOO_LARGE`, nothing published |

Merkle details: SHA-256 with RFC 6962-style domain separation (`0x00‖leaf`, `0x01‖left‖right`). The commit
carries the leaf count, which closes the duplicate-last-leaf ambiguity (CVE-2012-2459); the smoke test shows it.

## Use cases

* **Smart Home:** Living Room (light, TV, curtains, robot vacuum), Front Door (smart lock, porch light),
  Bedroom (light, curtains, window), Kitchen (light, extractor hood). Story: *who unlocked the door at 02:14?*
* **Warehouse Robotics:** three picking robots and a scout drone. `PICK_ORDER` sends a robot along the aisles to
  a rack bay, it lifts a tote, delivers it to the packing conveyor and docks. `SCAN_AISLE` flies the drone along
  an aisle. Every PICKED / DELIVERED / SCANNED event is logged and anchored. Routes and order mix stay private.
* **Smart Greenhouse:** four crop sectors with drip irrigation, LED grow lights, roof vents and a shade screen.
  The sensor snapshot is sealed inside each command: a climate log for certification without publishing agronomy.

## Honest limitations

* **No live chain yet.** The chain is a local adapter in memory. Nothing is broadcast to mainnet or testnet.
  `ZCASH_RPC_URL` (+ optional `ZCASH_RPC_USER` / `ZCASH_RPC_PASSWORD`) only probes a node read-only.
* **The note encryption is a model** (X25519 instead of Pallas). The memo format, signatures, sequence numbers,
  Merkle commits and trial-decryption audit are real and tested.
* **IP privacy needs Tor or a mixnet.** Zcash hides sender, receiver, amount and memo, not the network address.
  Transaction timing can reveal activity cadence; batching and cover traffic are future work.
* **The secure element is emulated.** A device that lies before hashing (bad sensor data) is out of scope; it
  needs attested sensors or cross-checks.
* **A UFVK reveals its whole account.** Selective audit therefore comes from segmentation (one account per
  segment), not from "show only Tuesday" inside one key.

## Files

```
backend.py           FastAPI: memo format, signatures, note model, Merkle, attacks, audit, export, 3 simulations
verify.py            independent offline verifier for an exported audit bundle
index.html           UI: observer / owner views, 512-cell memo anatomy, audit, attacks, cinematic + director mode
director.js          the scripted 3-minute video (actions + narration, one timeline)
prompter.html        teleprompter window synced with the director
scene3d.js           stage: sky, day/night, Zcash pool, packet flights, camera director
scene_home.js · scene_warehouse.js · scene_greenhouse.js · scene_kit.js     the three worlds + shared helpers
smoke_test.py        49 end-to-end checks
THREAT_MODEL.md      attacker → defence → what the UI shows
DEMO_SCRIPT.md       recording guide (RU) + English narration
```

## Built before / during the weekend

The rules allow bringing an existing project. Z-Swarm was written before the event. The git tag `pre-weekend`
holds that pre-event code exactly as it was on 18 Dec 2026; it was committed when the event opened (git was
set up only then). Every commit after that tag was made during the weekend.

## Next steps

One real anchor on Zcash testnet (send a COMMIT root as a memo with a light-client wallet), Tor transport,
batching commits per time window, a hardware secure element on an MCU, and k-of-n (FROST) approval for critical
commands such as a night-time `UNLOCK_DOOR`.

## License

MIT (see `LICENSE`). three.js is MIT, © three.js authors (`vendor/THREE_LICENSE`).
