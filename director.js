// director.js — the 3-minute video, scripted. index.html runs ACTIONS (camera, commands, attacks, captions);
// prompter.html shows NARRATION in sync (BroadcastChannel). Times are seconds from t = 0.
// Read the narration at ~150 words/min; every line fits its slot.

export const DURATION = 180;

export const NARRATION = [
  [0.5, 'Planes have a black box that nobody on board can quietly edit. Smart homes, warehouse robots and farms don\'t — and their commands are exactly what attackers and competitors want to see.'],
  [13.0, 'Z-Swarm splits every system into two layers. Layer one: devices act locally, in milliseconds — the TV, the curtains, the robot vacuum.'],
  [22.5, 'Layer two is Zcash. Every command, and every root of the device\'s journal, travels as one signed, sequence-numbered, 512-byte shielded memo.'],
  [36.0, 'This is what the chain sees: identical ciphertexts. No device, no command — not even the length.'],
  [44.5, 'Inside, the owner sees the real memo: a 13-byte header, the command, a 64-byte Ed25519 signature, and padding to exactly 512 bytes.'],
  [55.0, 'Now a story. Night. At 2:14, the front door is unlocked — and locked again a minute later. In the morning, a laptop is gone.'],
  [69.0, 'The attacker controls the hub. He erases the 2:14 unlock from the journal and anchors a fresh, validly signed commit.'],
  [78.0, 'Then he replays yesterday\'s signed unlock memo. The lock checks the sequence number — rejected. Nothing moves.'],
  [90.0, 'The insurer gets exactly one viewing key: the front door\'s. It trial-decrypts the chain, finds only this door\'s memos, and checks the journal against every anchored root.'],
  [102.0, 'History rewrite detected: the 2:14 unlock is on the chain, but missing from the device. The other rooms stay sealed — the key simply fails on them.'],
  [114.0, 'And the insurer cannot frame the family: a viewing key reads, it cannot sign. A planted commit fails the signature check.'],
  [123.5, 'Budgets are enforced, too: an oversized note is refused before anything is broadcast.'],
  [130.5, 'The same core runs a warehouse. Pick orders are signed intents; robots fetch totes, and every pick and delivery is logged and anchored. Routes and order mix stay private — incidents stay provable.'],
  [150.5, 'And a greenhouse: irrigation, grow lights, roof vents and shade — a climate log for certification, without publishing the farm\'s agronomy.'],
  [164.0, 'Z-Swarm: private, replay-proof commands, a black box in 32 bytes, and audits that open one door — not the whole house. Today it runs on a local adapter; a testnet anchor and Tor are next. Thank you.'],
];

// Camera views (orbit around a target): theta = azimuth, phi = angle from vertical, radius = distance.
const V = {
  homeFar: { target: [0, 1, 0], radius: 80, phi: 1.12, theta: -0.75 },
  home: { target: [0, 0.5, 0], radius: 47, phi: 0.78, theta: 0.52 },
  living: { radius: 23, phi: 0.82, theta: 0.95, y: 0.8 },
  layer2: { target: [-3, 4, 2], radius: 46, phi: 0.98, theta: 0.25 },
  bedroom: { radius: 21, phi: 0.92, theta: -1.15, y: 1 },
  night: { target: [0, 0.5, 0], radius: 44, phi: 0.7, theta: 0.3 },
  door: { radius: 17, phi: 0.95, theta: 0.42, y: 1.0 },
  coverup: { target: [6, 6, -6], radius: 36, phi: 0.92, theta: 2.45 },
  top: { target: [0, 0, 0], radius: 50, phi: 0.36, theta: 0.5 },
  whFar: { target: [0, 1, 0], radius: 70, phi: 1.0, theta: 1.1 },
  wh: { target: [0, 1.2, 1.5], radius: 52, phi: 0.86, theta: 0.6 },
  whClose: { target: [0, 1, 4], radius: 33, phi: 0.92, theta: 0.32 },
  ghFar: { target: [0, 2, 0], radius: 72, phi: 1.02, theta: -0.4 },
  gh: { target: [0, 2.0, 0.5], radius: 50, phi: 0.88, theta: 0.42 },
};

// [time, action]. `D` is the director API exposed by index.html.
export const ACTIONS = [
  // ---- prep (t < 0): clean mission, evening, title card
  [-3.0, (D) => D.scenario('home')],
  [-2.2, (D) => { D.clock(null); D.night(0, 0); D.view('operator'); D.panels({ stream: false, anatomy: false, audit: false }); D.fly(V.homeFar, 0); D.card('Z-SWARM', 'A flight recorder for machines — private by default, provable on Zcash', 8.5); }],

  // ---- 0:00 hook
  [0.0, (D) => D.fly(V.home, 12)],
  [7.0, (D) => D.caption('THE PROBLEM', 'Machines have no black box — and their commands leak', 5.5)],

  // ---- 0:13 Layer 1
  [13.0, (D) => { D.caption('LAYER 1 · LOCAL', 'Devices act in milliseconds', 9); D.focus('R-1', V.living, 2.6); }],
  [15.0, (D) => D.intent('TOGGLE_TV', 'R-1')],
  [17.4, (D) => D.intent('TOGGLE_CURTAINS', 'R-1')],
  [19.8, (D) => D.intent('START_VACUUM', 'R-1')],

  // ---- 0:22 Layer 2
  [22.5, (D) => { D.caption('LAYER 2 · ZCASH', 'Every command → one signed, numbered, 512-byte shielded memo', 12); D.fly(V.layer2, 3); D.panels({ stream: true }); }],
  [24.5, (D) => D.intent('TOGGLE_WINDOW', 'R-3')],
  [27.0, (D) => D.intent('TOGGLE_LIGHT', 'R-3')],
  [29.5, (D) => D.intent('HOOD_BOOST', 'R-4')],
  [32.5, (D) => D.fly(V.home, 3.5)],

  // ---- 0:36 observer vs owner
  [36.0, (D) => { D.view('observer'); D.highlight('stream'); D.caption('WHAT THE CHAIN SEES', 'Identical ciphertexts · no device · no command · no length', 8); }],
  [38.0, (D) => D.intent('TOGGLE_LIGHT', 'R-2')],
  [41.0, (D) => D.intent('TOGGLE_CURTAINS', 'R-3')],
  [44.5, (D) => { D.view('operator'); D.panels({ anatomy: true }); D.highlight('anatomy'); D.caption('WHAT THE OWNER SEES', '13 B header · command · 64 B Ed25519 signature · padding = 512 B', 9.5); }],
  [46.5, (D) => D.intent('TOGGLE_LIGHT', 'R-2')],
  [54.0, (D) => D.highlight(null)],

  // ---- 0:55 the night
  [55.0, (D) => { D.night(1, 4); D.fly(V.night, 4); D.panels({ anatomy: false }); D.caption('THE STORY', 'Night. Everyone is asleep.', 5); }],
  [55.3, (D) => D.intent('TOGGLE_LIGHT', 'R-1')],
  [55.9, (D) => D.intent('TOGGLE_TV', 'R-1')],
  [56.5, (D) => D.intent('TOGGLE_LIGHT', 'R-4')],
  [57.1, (D) => D.intent('TOGGLE_LIGHT', 'R-3')],
  [57.7, (D) => D.intent('TOGGLE_WINDOW', 'R-3')],
  [58.2, (D) => { D.clock('02:13:59'); D.focus('R-2', V.door, 3); }],
  [60.2, (D) => { D.intent('UNLOCK_DOOR', 'R-2'); D.caption('02:14', 'Front door UNLOCKED', 3.6); }],
  [63.0, (D) => D.clock('02:15:21')],
  [63.6, (D) => { D.intent('LOCK_DOOR', 'R-2'); D.caption('02:15', 'Locked again. In the morning, a laptop is gone.', 5); }],

  // ---- 1:09 attacks
  [69.0, (D) => { D.fly(V.coverup, 3); D.caption('ATTACK 1 · COVER-UP', 'Compromised hub erases the 02:14 unlock and anchors a new, validly signed commit', 8.5); }],
  [70.5, (D) => D.attack('coverup', 'R-2')],
  [78.0, (D) => { D.focus('R-2', V.door, 2.2); D.caption('ATTACK 2 · REPLAY', 'Yesterday\'s signed UNLOCK memo, sent again', 6); }],
  [80.0, (D) => D.attack('replay', 'R-2')],
  [84.2, (D) => D.caption('REPLAY REJECTED', 'Old sequence number · the lock does not move', 5.5)],

  // ---- 1:30 audit
  [90.0, (D) => { D.fly(V.top, 3); D.panels({ stream: false, anatomy: false }); D.caption('THE AUDIT · ONE VIEWING KEY', 'The insurer gets the front-door key — nothing else', 8); }],
  [92.5, (D) => D.audit('R-2')],
  [102.0, (D) => D.caption('HISTORY REWRITE DETECTED', 'The 02:14 unlock is on the chain but missing from the device journal', 7)],
  [109.0, (D) => D.caption('OTHER ROOMS: SEALED', 'The key is tried on every memo — and fails on theirs', 5)],

  // ---- 1:54 key separation + budget
  [114.0, (D) => { D.caption('VIEWING ≠ SIGNING', 'A viewing key reads. It cannot write.', 9); D.attack('forge', 'R-2'); }],
  [116.5, (D) => D.audit('R-2')],
  [123.5, (D) => { D.panels({ anatomy: true }); D.overflow(); D.caption('512-BYTE BUDGET', 'Oversized memo → HTTP 413 · nothing is broadcast', 6.5); }],

  // ---- 2:10 warehouse
  [130.0, (D) => { D.clearAudit(); D.panels({ anatomy: false, stream: true }); D.scenario('warehouse'); }],
  [130.6, (D) => { D.fly(V.whFar, 0); D.fly(V.wh, 4.5); D.caption('WAREHOUSE ROBOTICS', 'Same core · every robot has its own keys', 6); }],
  [131.4, (D) => D.intent('PICK_ORDER', 'R-1', 33, 26)],
  [132.4, (D) => D.intent('PICK_ORDER', 'R-2', 47, 44)],
  [133.4, (D) => D.intent('PICK_ORDER', 'R-3', 72, 52)],
  [134.6, (D) => D.intent('SCAN_AISLE', 'R-4', 50, 30)],
  [137.5, (D) => D.caption('SIGNED PICK ORDERS', 'Every pick and delivery is logged on the robot and anchored', 6.5)],
  [139.0, (D) => D.fly(V.whClose, 7)],
  [144.5, (D) => D.caption('PRIVATE ROUTES · PROVABLE INCIDENTS', 'Competitors can\'t read the order mix', 5)],

  // ---- 2:30 greenhouse
  [150.0, (D) => D.scenario('greenhouse')],
  [150.6, (D) => { D.fly(V.ghFar, 0); D.fly(V.gh, 4.5); D.caption('SMART GREENHOUSE', 'Irrigation · grow lights · roof vents · shade screen', 8); }],
  [151.6, (D) => D.intent('IRRIGATE', 'R-1')],
  [153.4, (D) => D.intent('TOGGLE_GROW_LIGHTS', 'R-3')],
  [155.2, (D) => D.intent('TOGGLE_VENTS', 'R-2')],
  [157.0, (D) => D.intent('TOGGLE_SHADE', 'R-4')],
  [158.8, (D) => D.intent('TOGGLE_GROW_LIGHTS', 'R-4')],
  [160.0, (D) => D.orbit(true)],

  // ---- 2:44 outro
  [164.0, (D) => D.outro(16)],
  [180.0, (D) => D.end()],
];
