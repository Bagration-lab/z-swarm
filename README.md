# Z-Swarm: a black box for machines, private on Zcash

> Planes have a flight recorder that nobody on board can quietly edit. Smart homes, warehouse robots and farms
> do not, and their commands are exactly what attackers and competitors want to read. **Z-Swarm** sends every
> machine command as a **signed, replay-proof, fixed-size 512-byte shielded memo**, anchors every device journal
> as a **32-byte Merkle root**, and gives auditors **one viewing key per room, robot or sector**: an audit opens
> one door, not the whole house. A real journal root is anchored in a **shielded Zcash testnet transaction**.

![Smart Home at dusk: signed commands fly through the Zcash pool](docs/home.jpg)

| Audit with one viewing key: history rewrite detected | Warehouse: signed pick orders | Greenhouse: irrigation, grow lights, vents, shade |
|---|---|---|
| ![audit](docs/audit.jpg) | ![warehouse](docs/warehouse.jpg) | ![greenhouse](docs/greenhouse.jpg) |

| | |
|---|---|
| **Event** | Zcash Build Weekend, 19–20 Dec 2026 |
| **Category** | Records & Verification (History & Provenance Tracking · Selective Disclosure · Proof of Integrity) |
| **Challenge** | none |
| **Demo video** | posted in the Zcash KZ *Submission* topic: <https://t.me/zcashkz/595> (3 min, English) |
| **Repository** | <https://github.com/Bagration-lab/z-swarm> |
| **License** | MIT (`LICENSE`); three.js r160 is MIT (`vendor/THREE_LICENSE`) |

## 1. Team

- **Name:** Bagration-lab (GitHub) — solo participant
- **Role:** everything: idea, use cases and attack scenarios, product and design decisions, testing every scene,
  the Zcash testnet wallet and transaction, the demo story and video. The code was written with AI assistance
  (section 8 says exactly what).

## 2. Project Description

- **What problem does your project solve?**
  After an incident (a front door opened at night, a robot collision, a failed harvest) nobody can prove what the
  machines were told and what they did: logs live on the device and can be edited quietly. At the same time,
  commands and telemetry are sensitive: who unlocks the door and when, which orders a warehouse picks, how a farm
  waters its crops. A public blockchain would make the log tamper-evident but would expose all of it.

- **Who is it for?**
  Insurers and investigators (prove what happened at 02:14 without seeing the rest of the house), robot-fleet
  operators (private routes and order mix, provable incidents), farms (a climate log for certification without
  publishing their agronomy), and owners of smart homes who want a record they control.

- **How does it work?**
  Two layers:
  * **Layer 1 (local, milliseconds):** devices act immediately and append every event to a journal (flash) plus an
    append-only hash chain (secure element).
  * **Layer 2 (Zcash, seconds to minutes):** every command and every journal root travels as one fixed-size
    512-byte shielded memo:
    * `INTENT` (gateway → device): an Ed25519-signed command with a sequence number and a sealed sensor snapshot;
    * `COMMIT` (device → chain): leaf count + 32-byte SHA-256 Merkle root of the device journal.

  | Bytes | Field of the 512-byte memo |
  |---|---|
  | 1 | `0xFF`: "arbitrary data" memo (ZIP-302), so wallets do not show it as text |
  | 1 · 1 · 4 · 4 · 2 | version · type (1 INTENT, 2 COMMIT) · sequence number · timestamp · body length |
  | ≤ 435 | body: compact JSON (`{"t":"UNLOCK_DOOR",…,"tm":{sensors}}` or `{"n":leaves,"r":root}`) |
  | 64 | Ed25519 signature over `DST ‖ mission ‖ segment ‖ header ‖ body` |
  | rest | zero padding to exactly 512 bytes (an oversized body is refused with `413 MEMO_TOO_LARGE`) |

  **What is new:**
  1. **Selective audit mapped to physical space.** Each room, robot or greenhouse sector is its own key segment
     (in Zcash terms, its own ZIP-32 account). The insurer gets the front door's viewing key and cannot decrypt the
     bedroom: the key is tried on every chain record and fails (trial decryption, like a wallet scan).
  2. **A tamper-evident black box in 32 bytes.** Editing, deleting or re-anchoring the journal is detected and
     localised to a leaf, including a "cover-up" where a compromised device signs a new root.
  3. **Commands you cannot replay or forge, inside the 512-byte budget.** Signatures are bound to mission and
     segment; the device enforces the sequence number.
  4. **Read ≠ write.** A viewing key reads and verifies but cannot sign, so an auditor cannot frame the owner.

  **Three scenes:** *Smart Home* (light, TV, curtains, window, robot vacuum, smart lock, kitchen hood; story: who
  unlocked the door at 02:14?), *Warehouse* (three picking robots fetch totes and deliver them to a conveyor, a
  scout drone scans aisles), *Greenhouse* (drip irrigation, LED grow lights, roof vents, shade screens; the sensor
  snapshot is sealed in every command).

## 3. Zcash Integration

- **How does your project use or contribute to Zcash?**
  * **Shielded memos as the transport** for signed commands and journal roots (format above).
  * **Viewing keys for selective audit:** one key per segment; an auditor sees only that segment's memos.
  * **Zcash as the public, tamper-evident anchor:** once a root is inside a shielded transaction, the device can
    no longer rewrite its history unnoticed, and nobody without a key learns anything about the house.
  * **A real anchor on Zcash testnet.** The Front Door's (segment R-2) journal root, signed by the device key, was
    sent from a normal wallet (Zkool 6.40.1) as the memo of a real shielded testnet transaction:

    | | |
    |---|---|
    | **txid** | [`bcf3f22be51ef422a0b88d7ab2ad41a2a39d468667d64d1d1832dbf80ae009c8`](https://testnet.zcashexplorer.app/transactions/bcf3f22be51ef422a0b88d7ab2ad41a2a39d468667d64d1d1832dbf80ae009c8) |
    | **block** | 4 761 886 (19 Dec 2026, 09:09 UTC) · fully shielded, tx version 6 (Zkool shows the Ironwood pool) |
    | **transfer** | 0.001 TAZ to the wallet's own address, fee 0.00002 TAZ |
    | **memo** (305 of 512 bytes) | `zswarm/1 anchor m=B20C3F s=R-2 q=5 n=4 r=a1935790…85254e k=d271b8fa…331d6d sig=32519…79f0d` |

    The memo carries mission, segment, commit sequence, leaf count `n`, Merkle root `r`, the device public key `k`
    and an Ed25519 signature by that device over all of it (`DST = "z-swarm/v1/anchor\0"`). The full memo, the
    audit bundle of that mission and the txid record are in `anchors/`. The explorer shows only that the
    transaction exists and is fully shielded. To read the memo, use the **viewing key of this testnet wallet**
    (read-only: it cannot spend, testnet coins have no value; it is published so that judges can check the anchor,
    exactly as an owner would hand a key to an auditor):

    ```
    uviewtest1pzwtl84ad7nesfqeers7rrm8uny6z9lcdu5dd9td35wc06yd83z25uz3letq0n2j4xy9vp6960d0lp6n2f3lxfhlz6rav53vasnfssgejaux2n03q8yruvk7k6yc346jdc67k4dj2wqr07pzcnkjawzudxcrwq95lv0g93hzg9cwl9ftse434jxmjmgq2t4ls73zk9fpkyv8aw06yfzhvtcr7zsvxypth904t3pw84ypeg0et8hx4qxujam4qqfufcg53nt2zpktdcuuh3w42ex03h07e4869ehnyrc0cr9cgvflaxjdnz467ej3f5c59n639tkp0e62hwnar9ts0h9qka59z4yr5dr9887t7vcvazwlm8c06rvafkc9sxwcypjzdk0zj8eulxxlzkkw73h7rhrytew6ejfkkved6fvwy42lkwzxgd6mxphzn85m8uncyx0k6878vffjwegejvklw5ysfxdc3c4xyylc5vmmsqrheuf8awg3
    ```

    In Zkool: *Settings → Database Manager → +* (network **Testnet**) → restart → *New Account → Restore Account*,
    paste the key, birth height `4761800` → sync → tab **Memos** shows `zswarm/1 anchor m=B20C3F s=R-2 …`, the same
    text as `anchors/B20C3F-R-2-memo.txt`.
  * **Judges can anchor their own run** with their own wallet in about 10 minutes (section 6, part D): the app
    produces a ZIP-321 payment link with the memo, checks the memo a wallet decrypted against the live journal,
    and shows when a recorded testnet anchor contradicts a rewritten journal.

- **Which Zcash tools, libraries or protocols does it use?**
  Zcash shielded transactions and the 512-byte memo field (ZIP-302 memo conventions), unified viewing keys
  (ZIP-316), ZIP-321 payment request URIs, the ZIP-32 account model (one account per segment in a full
  deployment); on testnet: the Zkool wallet with the `testnet.zec.rocks` lightwalletd server, the Valar testnet
  faucet and the Nighthawk testnet explorer. In the code: Python `cryptography` (Ed25519, X25519,
  ChaCha20-Poly1305, HKDF-SHA256) and BLAKE2b; the note-encryption model follows the pattern of Orchard note
  encryption (ephemeral key agreement → KDF → AEAD, found by trial decryption).

- **What information remains private, if applicable?**
  Commands, telemetry, journal roots, which device a record belongs to, its type and its length. Every record on
  the demo chain has the same size (32-byte ephemeral key + 528-byte ciphertext). The testnet anchor is a shielded
  self-send: the explorer shows no addresses, amounts or memo.

- **Who can access this information, if applicable?**

  | Key | Holder | Can |
  |---|---|---|
  | segment viewing key (X25519) | the device and the auditor of that segment | decrypt that segment's memos only |
  | device signing key (Ed25519) | device secure element | sign COMMITs (journal roots) |
  | gateway signing key (Ed25519) | owner / fleet gateway | sign INTENTs (commands) |
  | testnet wallet viewing key (published above) | anyone | read the anchor transaction, never spend |

  Keys are derived per mission with HKDF from one seed. An auditor can read and verify but cannot sign.

## 4. Installation

- **Prerequisites:** Python 3.10+; Chrome or Edge with WebGL (a 2D fallback exists). Only for your own testnet
  anchor: a Zcash testnet wallet that can send memos, e.g. [Zkool](https://github.com/hhanh00/zkool2/releases).
- **Dependencies:** `fastapi`, `uvicorn`, `cryptography` (`requirements.txt`). three.js r160 is vendored in
  `vendor/` (MIT); no build step, no Node.js.
- **Installation steps:**
  ```bash
  git clone https://github.com/Bagration-lab/z-swarm.git
  cd z-swarm
  pip install -r requirements.txt
  ```

## 5. Running the Project

- **Configuration requirements:** none. Optional: `ZCASH_RPC_URL` (+ `ZCASH_RPC_USER` / `ZCASH_RPC_PASSWORD`)
  only probes a node read-only; `ZSWARM_ANCHOR_DIR` moves the `anchors/` folder. URL options: `?lowfx` (no
  shadows on weak GPUs), `?2d` (2D fallback), `?director` (start the scripted demo on load), `?proof` (full-screen
  card with the recorded testnet anchor, checked live).
- **Commands to run the project:**
  ```bash
  python -m uvicorn backend:app --port 8000      # Windows: double-click run_windows.bat
  # open http://127.0.0.1:8000
  # optional teleprompter for the scripted demo: http://127.0.0.1:8000/prompter
  ```
  Click a room, rack or sector to send a signed command; press **▶ Play 3-min demo** (`D`) for the scripted story.

## 6. Testing

- **Steps to test the project:**

  **A. Automated (server running; the test resets the demo):**
  ```bash
  python smoke_test.py            # 60 checks
  ```

  **B. In the UI** (Smart Home, segment chip `R-2` = Front Door):

  | Action | Expected result |
  |---|---|
  | send *Unlock door*, then *Lock door*, then **Audit** (`A`) | the door opens and closes; a 560-byte record per memo appears in *1 · The chain*; audit `VERIFIED`, the other segments' records stay sealed |
  | **Cover-up** (`U`), then **Audit** | `HISTORY REWRITE DETECTED`: the signed `UNLOCK_DOOR` is on the chain but missing from the journal |
  | **Replay** (`P`) | `REPLAY REJECTED`, the door stays locked; audit counts the rejected replay |
  | **Forge** (`F`) | the planted commit is ignored (bad signature); audit shows `forged commits ignored: 1` |
  | **Tamper** (`T`) on a fresh mission (press `1`, send a command to R-2 first) | audit `TAMPER DETECTED` with the leaf number |
  | **Overflow** (`X`) | `413 MEMO_TOO_LARGE`, nothing is published |
  | **Restore** (`R`) | the journal comes back from its backup; the cover-up commit stays on the chain, so the audit keeps reporting it (the chain keeps every record). Switching the scene starts a fresh mission |

  **C. Offline verification of the real testnet anchor (no server needed):**
  ```bash
  python verify.py anchors/B20C3F-R-2-bundle.json --anchor anchors/B20C3F-R-2-memo.txt
  ```
  Also: press **Export audit bundle** (`E`) and run `python verify.py zswarm-audit-<mission>-R-2.json`.

  **D. Your own anchor on the real Zcash testnet (about 10 minutes):**
  1. **Wallet.** Install Zkool → *Settings → Database Manager → +*, network **Testnet** → restart →
     *New Account* → *Receive* → copy your Unified Address (`utest1…`). Any testnet wallet with memos works.
  2. **Test coins.** <https://faucet.testnet.valargroup.dev/> sends 0.125 TAZ in 1–2 minutes (no captcha).
  3. **Do something** in Smart Home → segment **R-2** → *Unlock door*, *Lock door*.
  4. Panel **4** → **Prepare anchor memo** (`Z`) → paste your testnet address → **Copy payment link**. It is a
     ZIP-321 link (`zcash:<your address>?amount=0.001&memo=<base64url>`): paste it into Zkool's *Send → Address*
     field and Zkool fills in the amount and the memo itself. Send.
  5. Paste the **txid** → **Save txid**.
  6. Press **Cover-up** (`U`) on R-2, then **Audit** (`A`). Paste the memo from your wallet's *Memos* tab into
     **Check a memo from your wallet**. Then **Restore** (`R`) and check again.
  7. `python verify.py anchors/<mission>-R-2-bundle.json --anchor anchors/<mission>-R-2-memo.txt`

- **Expected results:**
  * A: `ALL 60 CHECKS PASSED`.
  * B: the results in the table.
  * C: `VERDICT VERIFIED` and `TESTNET ANCHOR MATCHES: device signature OK, journal[:4] recomputes root a1935790…`;
    edit one character of the journal in a copy of the bundle → `TAMPERED` and `TESTNET ANCHOR FAILS`.
  * D: step 5 → header `ZCASH TESTNET ✓`, anchor row `live journal matches ✓`, the explorer shows your shielded
    transaction; step 6 → row `live journal REWRITTEN ✕`, audit line `Zcash testnet tx … contradicts the
    journal`, memo check `HISTORY_REWRITE`; after Restore → `MATCHES`; step 7 → `MATCHES`.

## 7. Project Limitations

- **Incomplete features:**
  * The interactive demo runs on a **local chain adapter** (records in memory) so it reacts in milliseconds
    without a faucet. The bridge to the real network is the testnet anchor, sent from a wallet; broadcasting every
    memo automatically (a light client inside the gateway) is the next step.
  * The testnet anchor is a **text** memo (wallet UIs accept text); the binary 512-byte format is used on the
    local chain.
  * The note encryption on the local chain is a **model** of Orchard's (X25519 instead of Pallas). The memo format,
    signatures, sequence numbers, Merkle commits and the trial-decryption audit are real, tested code.
  * The **secure element is emulated**; keys live in process memory. No Tor transport, batching or cover traffic yet.
- **Known issues:**
  * **IP privacy:** Zcash hides sender, receiver, amount and memo, not the network address or timing.
  * A device that lies **before** hashing (false sensor data) is out of scope: it needs attested sensors.
  * A UFVK reveals its whole account, so selective audit comes from **segmentation** (one account per segment).
  * Blocks take about 75 s, so real-time control stays local; Zcash carries intents and journal anchors.
  * Demo state lives in memory and resets when the server restarts (recorded testnet anchors stay in `anchors/`).
  * Weak GPUs: use `?lowfx` or `?2d`.
  * Zkool with a comma decimal locale reads `0.001` as `1`: type `0,001` or use the payment link (it sets the amount).
  * During the event fauzec.com reported a different chain height than the testnet explorer and its drips did not
    reach the wallet; the Valar faucet worked.

More: `THREAT_MODEL.md` (attacker → defence → what the UI shows), `DEMO_SCRIPT.md` (video guide and narration).

## 8. Existing work and AI

**Built before the event (tag `pre-weekend`, commit `b3dba43`):** the whole interactive demo: FastAPI backend with
the 512-byte memo format, Ed25519 signatures and sequence numbers, the note-encryption model with trial
decryption, Merkle commits, the attacks and the audit; three 3D scenes; the director mode and teleprompter;
`verify.py`; the smoke test; the docs.

**Built during the event (every commit after `pre-weekend`):** the real Zcash testnet anchor (device-signed text
anchor memo, txid recording in `anchors/testnet_anchors.json`, re-verification against the saved bundle and the
live journal, memo check for a memo pasted from a wallet, ZIP-321 payment link, UI panel 4, header badge, audit
line, `verify.py --anchor`, 11 new tests), the testnet wallet setup and the transaction above, `run_windows.bat`,
the recording mode, this README and the demo video.

**AI assistance.** Most of the code was generated with AI and then reviewed, run and tested by me:
* a first prototype (backend, `index.html`, a 3D scene) was made with an AI coding assistant before the event;
* Claude (Anthropic) wrote the rewrite: the crypto core in `backend.py` (memo format, Ed25519, sequence numbers,
  X25519 + ChaCha20-Poly1305 note model, HKDF keys, attacks, audit, testnet anchor), the 3D scenes (`scene*.js`),
  `index.html`, `director.js`, `prompter.html`, `verify.py`, `smoke_test.py` and the documentation; it also helped
  set up the testnet wallet and recorded the demo video.

**Demo video.** A screen recording of the app's own scripted director mode (`▶ Play 3-min demo`) running live in
Chrome on my laptop, plus a 14-second real-network part recorded the same way: the testnet explorer page of the
anchor transaction, Zkool's *Memos* tab with the decrypted memo, and the app's proof card (`?proof`), which checks
the recorded anchor live. The English narration is a synthetic voice:
[Piper TTS](https://github.com/rhasspy/piper) (GPL-3.0) with its LibriTTS voice, trained on the LibriTTS corpus by
Zen et al. (CC BY 4.0, <https://www.openslr.org/60/>). The narration text is `NARRATION` in `director.js`.

**Libraries:** FastAPI (MIT), Uvicorn (BSD-3), cryptography (Apache-2.0 / BSD), three.js r160 (MIT, vendored).
No code was copied from other projects.

**Secrets:** none in this repository (no seed phrase, spending key, password or API secret). Two viewing keys are
published on purpose: the demo mission's R-2 key inside the audit bundle in `anchors/` (what an auditor receives)
and the read-only viewing key of the testnet wallet.

## 9. Submitted version

* Repository: <https://github.com/Bagration-lab/z-swarm>, branch `main`.
* The exact commit for review is the full hash given in the submission form: the last commit on `main` before the
  deadline (nothing is changed after it).
* Tag `pre-weekend` (commit `b3dba43`) holds the code exactly as it was before the event.

## Files

```
backend.py           FastAPI: memo format, signatures, note model, Merkle, attacks, audit, export, testnet anchor
verify.py            independent offline verifier (audit bundle + optional testnet anchor memo)
index.html           UI: observer / owner views, memo anatomy, audit, attacks, testnet anchor panel, director mode
director.js          the scripted 3-minute video (actions + narration on one timeline)
prompter.html        teleprompter window synced with the director
scene3d.js · scene_kit.js · scene_home.js · scene_warehouse.js · scene_greenhouse.js     3D stage and worlds
smoke_test.py        60 end-to-end checks
anchors/             the testnet anchor: memo, audit bundle, txid record
run_windows.bat      install + start on Windows
THREAT_MODEL.md      attacker → defence → what the UI shows
DEMO_SCRIPT.md       recording guide (RU) + English narration
```
