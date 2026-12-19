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

## 1. Project and team

| | |
|---|---|
| **Project** | Z-Swarm |
| **Team** | Bagration-lab (solo) |
| **Event** | Zcash Build Weekend, 19–20 Dec 2026 |
| **Category** | Records & Verification |
| **Challenge** | none |
| **Demo video** | _link to the post in t.me/zcashkz/595 (added after upload)_ |
| **License** | MIT (`LICENSE`); three.js r160 is MIT (`vendor/THREE_LICENSE`) |

## 2. Problem and solution

**Problem.** After an incident (a front door opened at night, a robot collision, a failed harvest) nobody can
prove what the machines were told and what they did: logs live on the device and can be edited quietly. At the
same time, commands and telemetry are sensitive: who unlocks the door and when, which orders a warehouse picks,
how a farm waters its crops. Public blockchains would make the log tamper-evident but expose all of it.

**Solution.** Two layers:

* **Layer 1 (local, milliseconds):** devices act immediately and append every event to a journal
  (flash) plus an append-only hash chain (secure element).
* **Layer 2 (Zcash, seconds to minutes):** every command and every journal root travels as one fixed-size
  512-byte shielded memo:
  * `INTENT` (gateway → device): Ed25519-signed command with a sequence number and a sealed sensor snapshot;
  * `COMMIT` (device → chain): leaf count + 32-byte SHA-256 Merkle root of the device journal.

**What is new**

1. **Selective audit mapped to physical space.** Each room, robot or greenhouse sector is its own key segment
   (in Zcash terms, its own ZIP-32 account). The insurer gets the front door's viewing key and cannot decrypt the
   bedroom: the key is tried on every chain record and fails (trial decryption, like a wallet scan).
2. **A tamper-evident black box in 32 bytes.** Editing, deleting or re-anchoring the journal is detected and
   localised to a leaf, including a "cover-up" where a compromised device signs a new root.
3. **Commands you cannot replay or forge, inside the 512-byte budget.** Signatures are bound to mission and
   segment; the device enforces the sequence number.
4. **Read ≠ write.** A viewing key reads and verifies but cannot sign, so an auditor cannot frame the operator.

**Who it helps.** Insurers and investigators (prove what happened at 02:14 without seeing the rest of the house),
robot-fleet operators (private routes and order mix, provable incidents), farms (a climate log for certification
without publishing agronomy).

### How it uses Zcash

* **Shielded memos as the transport.** The memo format is designed for the 512-byte Zcash memo field:

  | Bytes | Field |
  |---|---|
  | 1 | `0xFF` (not valid UTF-8, so wallets treat the memo as binary data) |
  | 1 · 1 · 4 · 4 · 2 | version · type (1 INTENT, 2 COMMIT) · sequence number · timestamp · body length |
  | ≤ 435 | body: compact JSON (`{"t":"UNLOCK_DOOR",…,"tm":{sensors}}` or `{"n":leaves,"r":root}`) |
  | 64 | Ed25519 signature over `DST ‖ mission ‖ segment ‖ header ‖ body` |
  | rest | zero padding to exactly 512 bytes |

  An oversized body is refused with `413 MEMO_TOO_LARGE` before any state changes.
* **Viewing keys for selective audit:** one key per segment; the auditor sees only its segment's memos.
* **Zcash as the public, tamper-evident anchor:** once a root is inside a shielded transaction, the device can
  no longer rewrite its history unnoticed, and nobody without the key learns anything about the house.

### Real Zcash testnet anchor

A device-signed journal root of the Smart Home's **Front Door (segment R-2)** was sent from a normal wallet
(Zkool 6.40.1) as the memo of a real **shielded Zcash testnet transaction**:

| | |
|---|---|
| **txid** | [`bcf3f22be51ef422a0b88d7ab2ad41a2a39d468667d64d1d1832dbf80ae009c8`](https://testnet.zcashexplorer.app/transactions/bcf3f22be51ef422a0b88d7ab2ad41a2a39d468667d64d1d1832dbf80ae009c8) |
| **block** | 4 761 886 (19 Dec 2026, 09:09 UTC) · shielded, tx version 6 (Zkool shows the Ironwood pool) |
| **transfer** | 0.001 TAZ to the wallet's own address, fee 0.00002 TAZ |
| **memo (305 of 512 bytes)** | `zswarm/1 anchor m=B20C3F s=R-2 q=5 n=4 r=a1935790…85254e k=d271b8fa…331d6d sig=32519…79f0d` |

The memo is plain text (wallet UIs accept text memos) and carries the mission, segment, commit sequence, leaf
count `n`, Merkle root `r`, the device public key `k` and an Ed25519 signature by that device over all of it
(`DST = "z-swarm/v1/anchor\0"`). The full memo and the audit bundle of that mission are in `anchors/`:

```bash
python verify.py anchors/B20C3F-R-2-bundle.json --anchor anchors/B20C3F-R-2-memo.txt
#   VERDICT          VERIFIED
#   TESTNET ANCHOR   MATCHES: device signature OK, journal[:4] recomputes root a193579011d99d3d...
```

Change one character of the journal in the bundle and the anchor check fails. In the UI, panel **4 · Real Zcash
testnet anchor** (key `Z`) prepares such a memo for any segment, and after you paste the txid it shows the
recorded anchor with both checks (device signature, bundle recomputes the root).

**Read the memo on-chain yourself.** The explorer shows only that the transaction exists and is fully shielded.
To see the memo, use the **viewing key of this testnet wallet** (read-only: it cannot spend, and testnet coins
have no value; we publish it so that the jury can check the anchor, exactly as an owner would hand a key to an
auditor):

```
uviewtest1pzwtl84ad7nesfqeers7rrm8uny6z9lcdu5dd9td35wc06yd83z25uz3letq0n2j4xy9vp6960d0lp6n2f3lxfhlz6rav53vasnfssgejaux2n03q8yruvk7k6yc346jdc67k4dj2wqr07pzcnkjawzudxcrwq95lv0g93hzg9cwl9ftse434jxmjmgq2t4ls73zk9fpkyv8aw06yfzhvtcr7zsvxypth904t3pw84ypeg0et8hx4qxujam4qqfufcg53nt2zpktdcuuh3w42ex03h07e4869ehnyrc0cr9cgvflaxjdnz467ej3f5c59n639tkp0e62hwnar9ts0h9qka59z4yr5dr9887t7vcvazwlm8c06rvafkc9sxwcypjzdk0zj8eulxxlzkkw73h7rhrytew6ejfkkved6fvwy42lkwzxgd6mxphzn85m8uncyx0k6878vffjwegejvklw5ysfxdc3c4xyylc5vmmsqrheuf8awg3
```

In Zkool: *Settings → Database Manager → +* (network **Testnet**) → restart → *New Account → Restore Account*,
paste the key, birth height `4761800` → sync → tab **Memos** shows `zswarm/1 anchor m=B20C3F s=R-2 …`, the same
text as `anchors/B20C3F-R-2-memo.txt`.

## 3. Submitted version

* Repository: <https://github.com/Bagration-lab/z-swarm>
* Commit submitted for review: _full 40-character hash of the final commit_
* Tag `pre-weekend` (commit `b3dba43`) holds the code exactly as it was before the event; every later commit
  was made during the event (see section 5).

## 4. Setup and testing

Requirements: Python 3.10+, a browser with WebGL (Chrome recommended).

```bash
pip install -r requirements.txt               # fastapi, uvicorn, cryptography
python -m uvicorn backend:app --port 8000     # Windows: double-click run_windows.bat
# open http://127.0.0.1:8000     (?lowfx on weak GPUs, ?2d forces the 2D fallback)
```

* **Scripted 3-minute demo:** press **▶ Play 3-min demo** (`D`); open `http://127.0.0.1:8000/prompter` in a
  second window for the synced narration.
* **Tests** (server running; they reset the demo): `python smoke_test.py` → 60 checks (memo format, signatures,
  trial decryption, Merkle, attacks, all three scenes, testnet anchor memo and memo check).
* **Offline verification:** press **Export audit bundle** (`E`), then `python verify.py zswarm-audit-<mission>-R-2.json`
  (exit code 0 = VERIFIED, 2 = TAMPERED / HISTORY_REWRITE). The testnet anchor check is shown above.

### Test it yourself on the real Zcash testnet (about 10 minutes)

The video uses the local adapter; this is how to repeat the real-network part with **your own** wallet:

1. **Wallet.** Install [Zkool](https://github.com/hhanh00/zkool2/releases) → *Settings → Database Manager → +*,
   network **Testnet** → restart → *New Account* → *Receive* → copy your Unified Address (`utest1…`).
   Any testnet wallet that can send memos works.
2. **Test coins.** <https://faucet.testnet.valargroup.dev/> sends 0.125 TAZ in 1–2 minutes (no captcha).
   During the event fauzec.com reported a different chain height and its drips did not reach our wallet.
3. **Do something** in Z-Swarm, e.g. Smart Home → segment **R-2** → *Unlock door*, *Lock door*.
4. Panel **4** → **Prepare anchor memo** (`Z`) → paste your testnet address → **Copy payment link**. It is a
   ZIP-321 link (`zcash:<your address>?amount=0.001&memo=<base64url>`): paste it into Zkool's *Send → Address*
   field and Zkool fills in the amount and the memo by itself. Send.
5. Paste the **txid** → **Save txid**. The header shows `ZCASH TESTNET ✓`, the anchor row shows
   `live journal matches ✓`, and the explorer link opens your transaction.
6. **Attack.** Press **Cover-up** (`U`) on R-2: the row turns `live journal REWRITTEN ✕`, **Audit** (`A`) adds
   `Zcash testnet tx … contradicts the journal`. Copy the memo from your wallet's *Memos* tab into
   **Check a memo from your wallet** → `HISTORY_REWRITE`. **Restore** (`R`) → `MATCHES` again.
7. **Offline.** `python verify.py anchors/<mission>-R-2-bundle.json --anchor anchors/<mission>-R-2-memo.txt`
   (both files are written when you press Prepare).

| Try in the UI | What happens |
|---|---|
| click a room / rack / sector | a signed command is sent; the device acts (light, TV, curtains, window, vacuum, lock, hood · pick order, aisle scan · irrigation, grow lights, vents, shade) |
| **Audit** (`A`) | one viewing key opens only its segment, verifies signatures, checks the journal against every anchored root |
| **Cover-up** (`U`) | a compromised device erases the 02:14 unlock and anchors a validly signed new root → `HISTORY REWRITE` |
| **Replay** (`P`) | an old signed `UNLOCK_DOOR` is sent again → rejected by sequence number, the door stays locked |
| **Forge** (`F`) | someone with only a viewing key plants a commit → ignored, bad signature |
| **Overflow** (`X`) | an oversized memo → `413 MEMO_TOO_LARGE`, nothing is published |
| **Testnet anchor** (`Z`) | commit the segment now and get the signed memo for a real testnet transaction |

## 5. Existing work and AI

**Built before the event (tag `pre-weekend`):** the whole interactive demo: FastAPI backend with the 512-byte
memo format, Ed25519 signatures and sequence numbers, the note-encryption model with trial decryption, Merkle
commits, the attacks and the audit; three 3D scenes (Smart Home, Warehouse, Greenhouse); the director mode and
teleprompter; `verify.py`; the smoke test; the docs.

**Built during the event (commits after `pre-weekend`):**
* the real Zcash testnet anchor: device-signed text anchor memo, `POST /api/anchor/{rid}` + txid recording
  (`anchors/testnet_anchors.json`), `GET /api/anchors` with re-verification against the saved bundle and the
  live journal, `POST /api/anchors/check` for a memo pasted from a wallet, a ZIP-321 payment link, UI panel 4,
  the header badge and an audit line, `verify.py --anchor`, 11 new tests; the testnet wallet setup and the
  transaction above;
* `run_windows.bat`, this README in the organizers' template, the demo video.

**Demo video.** The picture is a screen recording of the app's own scripted director mode (`▶ Play 3-min demo`)
running live in Chrome on my laptop, without editing apart from trimming. The English narration is a synthetic
voice: [Piper TTS](https://github.com/rhasspy/piper) (GPL-3.0) with its LibriTTS voice, trained on the LibriTTS
corpus by Zen et al. (CC BY 4.0, <https://www.openslr.org/60/>). The narration text is `NARRATION` in `director.js`.

**My role:** the idea (an aviation-style black box for machines on Zcash), choice of use cases and attacks,
product and design decisions, testing every scene, the testnet wallet and transaction, the demo story, the video
and its narration.

**AI assistance.** Most of the code was generated with AI and then reviewed, run and tested by me:
* a first prototype (backend, `index.html`, a 3D scene) was made with an AI coding assistant before the event;
* Claude (Anthropic) wrote the rewrite: the crypto core in `backend.py` (memo format, Ed25519, sequence numbers,
  X25519 + ChaCha20-Poly1305 note model, HKDF keys, attacks, audit, testnet anchor), the 3D scenes (`scene*.js`),
  `index.html`, `director.js`, `prompter.html`, `verify.py`, `smoke_test.py` and the documentation, and helped
  set up the testnet wallet, recorded the demo video and generated its narration (see below).

**Libraries:** FastAPI (MIT), Uvicorn (BSD-3), cryptography (Apache-2.0 / BSD), three.js r160 (MIT, vendored).
No code was copied from other projects.

## 6. Privacy and limitations

**What stays private:** commands, telemetry, journal roots, which device a record belongs to, its type and its
length. Every record on the demo chain has the same size (32-byte ephemeral key + 528-byte ciphertext). An
auditor sees only the segment whose viewing key it holds and cannot sign anything. The testnet anchor is a
shielded self-send: the explorer shows no addresses, amounts or memo.

**Known limitations**
* The interactive demo runs on a **local chain adapter** (records in memory) so it reacts in milliseconds
  without a faucet. The bridge to the real network today is the testnet anchor above, sent manually from a
  wallet; broadcasting every memo automatically (light-client integration) is future work.
* The testnet anchor is a **text** memo; the binary 512-byte format is used on the local chain.
* The note encryption on the local chain is a **model** of Orchard's (X25519 instead of Pallas). The memo
  format, signatures, sequence numbers, Merkle commits and the trial-decryption audit are real, tested code.
* **IP privacy:** Zcash hides sender, receiver, amount and memo, not the network address or timing. Production
  needs Tor or a mixnet, batching and cover traffic.
* The **secure element is emulated**; keys live in process memory, derived per mission with HKDF.
* A device that lies **before** hashing (false sensor data) is out of scope: it needs attested sensors.
* A UFVK reveals its whole account, so selective audit comes from **segmentation** (one account per segment).
* Blocks take about 75 s, so real-time control stays local; Zcash carries intents and journal anchors.
* No secrets are in this repository: no seed phrase, spending key or password. Two viewing keys are published
  on purpose: the demo mission's R-2 key inside the audit bundle in `anchors/` (what an auditor receives) and the
  read-only viewing key of the testnet wallet that sent the anchor.

More: `THREAT_MODEL.md` (attacker → defence → what the UI shows), `DEMO_SCRIPT.md` (video guide and narration).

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
```
