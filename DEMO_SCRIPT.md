# Z-Swarm: запись 3-минутного видео

Видео собирается **автоматически**: кнопка **▶ Play 3-min demo** (или клавиша `D`) запускает режиссёрский режим.
Он сам переключает сцены, двигает камеру, отправляет команды, проводит атаки, аудит и показывает титры.
Тебе нужно только читать текст. Длительность ровно **3:00**, озвучка — 351 слово, это спокойный темп (~120 слов в минуту), у каждой фразы есть запас по времени.

## Подготовка (5 минут)

1. `python -m uvicorn backend:app --port 8000`, открыть `http://127.0.0.1:8000` в Chrome.
2. Окно браузера на весь экран **F11**, масштаб 100 %. Лучше всего экран 1920×1080.
   Если ноутбук тормозит, открой `http://127.0.0.1:8000/?lowfx` (без теней).
3. Во **втором окне того же Chrome** (на втором мониторе или сбоку от основного) открой
   `http://127.0.0.1:8000/prompter`. С телефона суфлёр не синхронизируется: нужен тот же браузер на том же компьютере. Это телесуфлёр: он синхронизируется с основным окном сам и показывает
   текущую фразу крупно, следующую фразу и обратный отсчёт.
4. OBS Studio: *Источник → Захват окна* (основное окно Chrome), 1920×1080, 60 fps, микрофон отдельной дорожкой.
5. Один пробный прогон без записи: так ты отрепетируешь темп, а браузер закэширует всё нужное.

## Запись

**Вариант A (проще, рекомендую): картинка и голос отдельно.**
1. OBS → Start Recording → в браузере нажать `D`. Через 3,5 с начнётся таймлайн; ровно через 3:00 появится финальная карточка.
2. Голос записать отдельно (Audacity, телефон или OBS только с микрофоном), читая с суфлёра (в нём есть режим
   репетиции: пробел — старт без основного окна).
3. В CapCut / DaVinci Resolve положить голос на дорожку и выровнять по таймкодам из таблицы ниже.

**Вариант B: одним дублем.** OBS пишет окно и микрофон, ты читаешь с суфлёра в другом окне (суфлёр не попадёт
в кадр при захвате окна). Если сбился, нажми `Esc` и начни заново: каждый запуск начинает новую миссию с чистыми ключами.

Обрежь первые 3–4 секунды (подготовка) — первым кадром должна быть карточка **Z-SWARM**.

## Ручное управление (если захочешь доснять кадры)

`1 2 3` — сцены · клик по сцене — подписанная команда · `N` — сегмент · `M` — команда · `A` — аудит ·
`T U P F X` — атаки (Tamper, Cover-up, Replay, Forge, Overflow) · `R` — restore · `V` — вид сети ·
`O` — облёт камеры · `C` — режим видео · `E` — экспорт пакета аудита для `verify.py`.

## Таймлайн и текст озвучки (English)

Таймкоды совпадают с `director.js`: если правишь текст, правь его там, и суфлёр подхватит изменения.

| Time | On screen | Narration |
|---|---|---|
| **0:00** | Title card → camera glides down to the house at dusk | Planes have a black box that nobody on board can quietly edit. Smart homes, warehouse robots and farms don't — and their commands are exactly what attackers and competitors want to see. |
| **0:13** | Living room close-up: TV on, curtains close, robot vacuum starts | Z-Swarm splits every system into two layers. Layer one: devices act locally, in milliseconds — the TV, the curtains, the robot vacuum. |
| **0:22** | Wide shot with the Zcash pool: window opens, bedroom light, kitchen hood; capsules fly through the pool | Layer two is Zcash. Every command, and every root of the device's journal, travels as one signed, sequence-numbered, 512-byte shielded memo. |
| **0:36** | Bottom-left panel switches to WHAT THE CHAIN SEES (identical 560 B records) | This is what the chain sees: identical ciphertexts. No device, no command — not even the length. |
| **0:44** | WHAT THE OWNER SEES + the 512-cell memo anatomy (highlighted) | Inside, the owner sees the real memo: a 13-byte header, the command, a 64-byte Ed25519 signature, and padding to exactly 512 bytes. |
| **0:55** | Dusk turns to night, lights go off; clock 02:14; camera at the front door: UNLOCK, then LOCK | Now a story. Night. At 2:14, the front door is unlocked — and locked again a minute later. In the morning, a laptop is gone. |
| **1:09** | ATTACK 1 · COVER-UP: red capsule from the door to the pool, room turns red | The attacker controls the hub. He erases the 2:14 unlock from the journal and anchors a fresh, validly signed commit. |
| **1:18** | ATTACK 2 · REPLAY: red capsule into the door → "REPLAY REJECTED" | Then he replays yesterday's signed unlock memo. The lock checks the sequence number — rejected. Nothing moves. |
| **1:30** | Top view, audit card: one viewing key, other rooms dimmed and SEALED | The insurer gets exactly one viewing key: the front door's. It trial-decrypts the chain, finds only this door's memos, and checks the journal against every anchored root. |
| **1:42** | Audit card: HISTORY REWRITE DETECTED · UNLOCK_DOOR on-chain, not in journal | History rewrite detected: the 2:14 unlock is on the chain, but missing from the device. The other rooms stay sealed — the key simply fails on them. |
| **1:54** | Forged commit → ignored (bad signature) | And the insurer cannot frame the family: a viewing key reads, it cannot sign. A planted commit fails the signature check. |
| **2:03** | Memo anatomy turns red: 413 MEMO_TOO_LARGE | Budgets are enforced, too: an oversized note is refused before anything is broadcast. |
| **2:10** | Warehouse: three pickers drive to racks, lift totes, deliver to the conveyor; drone scans an aisle | The same core runs a warehouse. Pick orders are signed intents; robots fetch totes, and every pick and delivery is logged and anchored. Routes and order mix stay private — incidents stay provable. |
| **2:30** | Greenhouse: irrigation, grow lights, roof vents, shade screen | And a greenhouse: irrigation, grow lights, roof vents and shade — a climate log for certification, without publishing the farm's agronomy. |
| **2:44** | Outro card: what is new · honest limits · verify.py | Z-Swarm: private, replay-proof commands, a black box in 32 bytes, and audits that open one door — not the whole house. A real journal root is already anchored on Zcash testnet. Thank you. |

## Шпаргалка: вопросы жюри

**Is this on Zcash mainnet/testnet?** The live demo runs on a local adapter, and the UI says so (`LOCAL ADAPTER`),
because it has to react in milliseconds. The bridge to the real network: the Front Door's journal root, signed by
the device key, was sent as the memo of a real shielded testnet transaction (txid `bcf3f22b…ae009c8`, block
4 761 886). `python verify.py anchors/B20C3F-R-2-bundle.json --anchor anchors/B20C3F-R-2-memo.txt` shows that the
memo matches the journal. Next step: a light client inside the gateway that sends every COMMIT automatically.

**Why a binary memo and 0xFF?** A memo starting with a byte ≥ 0xF5 is not valid UTF-8, so wallets treat it as data,
not text. The layout is 13 B header + body + 64 B Ed25519 signature + zero padding = 512 B, always.

**Can the memo size leak information?** No: memos are always 512 B and every chain record is 560 B (32 B ephemeral key
+ 528 B ciphertext). Type, segment and length are inside.

**What stops replay?** The device accepts only `seq > last accepted`, and the signature binds mission + segment, so a
memo cannot be replayed into another room or another mission.

**Can the auditor frame the family?** No. A viewing key decrypts and verifies; it cannot produce the device's Ed25519
signature. A planted commit is ignored.

**What if the device itself is compromised?** It can sign a fresh root, but every older anchored root contradicts the
edited journal and the gateway-signed intent stays on the chain → `HISTORY REWRITE`. A device that lies *before*
hashing (bad sensor data) is out of scope: that needs attested sensors.

**Can one UFVK reveal just one room or one day?** No, a UFVK reveals its whole account. That's why each room / robot /
sector is its own segment (its own ZIP-32 account in Zcash terms).

**Latency?** Blocks are ~75 s. Real-time control stays local (Layer 1); Zcash carries intents and journal anchors.

**Network privacy?** Zcash hides sender, receiver, amount and memo, not IP addresses. Production needs Tor/mixnet,
plus batching against timing analysis.

**Why is this ethical?** No token, no speculation, no lending. It is accountability and privacy for machines.
