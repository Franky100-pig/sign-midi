// SignMIDI Standard Symbol Lab — click a symbol, see the exact body motion,
// and compose a real .smid.json note from the standard enumerations.
import { THREE, loader, AVATAR_URL, MOCAP, getClipForGloss, createAvatar } from './core.js';

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------------------
// Standard enumerations (mirrors src/sign_midi/schema.py & docs/SPEC.md)
// ---------------------------------------------------------------------------
const FINGER_BITS = { T: 1, I: 2, M: 4, R: 8, P: 16 };
const FLEXIONS = ['FULLY_OPEN', 'BENT', 'FLAT', 'CURVED', 'CLOSED', 'CROSSED', 'STACKED', 'OTHER'];
const SIGN_TYPES = [
  'ONE_HANDED', 'SYMMETRICAL_ALTERNATING', 'SYMMETRICAL_SIMULTANEOUS',
  'ASYMMETRICAL_SAME_HANDSHAPE', 'ASYMMETRICAL_DIFF_HANDSHAPE',
];
const LOCATIONS = ['HEAD', 'TRUNK', 'ARM', 'HAND', 'NEUTRAL_SPACE', 'OTHER'];
const MOVEMENTS = ['NONE', 'STRAIGHT', 'CURVED', 'CIRCLE', 'BACK_AND_FORTH', 'ZIGZAG', 'INTERNAL', 'OTHER'];

// Right-arm Euler (XYZ rad) bases derived from the CC0 signer's A-pose rest.
// Left arm mirrors X/Y/Z signs for symmetric signs.
const LOCATION_POSE = {
  HEAD:          { arm: [0.05, 0.65, -0.95], fore: [0.00, 0.95, 0.00] },
  TRUNK:         { arm: [0.05, 0.60, -0.35], fore: [0.00, 0.95, 0.00] },
  ARM:           { arm: [0.00, 0.35, -0.20], fore: [0.05, 0.65, -0.30] },
  HAND:          { arm: [0.05, 0.65, -0.22], fore: [0.05, 0.85, 0.00] },
  NEUTRAL_SPACE: { arm: [0.02, 0.62, -0.12], fore: [0.02, 0.70, 0.00] },
  OTHER:         { arm: [0.00, 0.35, -0.05], fore: [0.00, 0.25, 0.00] },
};

// Catalog of standard symbol presets. Each entry is a testable symbol.
const CATALOG = {
  'Handshape': [
    { name: 'imrp · FullyOpen', code: 'mask=30 · flex=0', mask: 30, flexion: 0,
      desc: 'Four fingers extended (no thumb), fully open — the most common ASL-LEX handshape (1221/2723 signs).' },
    { name: 'i · FullyOpen', code: 'mask=2 · flex=0', mask: 2, flexion: 0,
      desc: 'Index finger extended, others curled — pointing / IX (712 signs).' },
    { name: 'im · Flat', code: 'mask=6 · flex=2', mask: 6, flexion: 2,
      desc: 'Index + middle flat together, others curled — "V" / two (381 signs).' },
    { name: 't · FullyOpen', code: 'mask=1 · flex=0', mask: 1, flexion: 0,
      desc: 'Thumb extended only, fingers curled — THUMBS UP / T (156 signs).' },
    { name: 'i · Bent', code: 'mask=2 · flex=1', mask: 2, flexion: 1,
      desc: 'Index finger bent at the joints, other fingers closed.' },
    { name: 'imrp · Curved', code: 'mask=30 · flex=3', mask: 30, flexion: 3,
      desc: 'All four fingers in a relaxed curve — claw / C-hand (579 signs use Curved).' },
    { name: 'imrp · FullyClosed', code: 'mask=30 · flex=4', mask: 30, flexion: 4,
      desc: 'Fist / fully closed fingers (173 signs).' },
    { name: 'p · FullyOpen', code: 'mask=16 · flex=0', mask: 16, flexion: 0,
      desc: 'Pinky extended only, other fingers curled (90 signs).' },
    { name: 'm · Flat', code: 'mask=4 · flex=2', mask: 4, flexion: 2,
      desc: 'Middle finger flat only, others curled (123 signs).' },
    { name: 'i · CROSSED', code: 'mask=2 · flex=5', mask: 2, flexion: 5,
      desc: 'Crossed-finger configuration on the selected digit (32 signs).' },
  ],
  'Location': [
    { name: 'HEAD (0)', code: 'major=0', major_location: 0, selected_fingers: 2, flexion: 0,
      desc: 'Hand rises to the forehead / face zone — concepts tied to head, mind, or Wh- questions (726 signs).' },
    { name: 'TRUNK (1)', code: 'major=1', major_location: 1, selected_fingers: 30, flexion: 3,
      desc: 'Hand in front of the chest / body — self, heart, or abstract body-related signs (255 signs).' },
    { name: 'ARM (2)', code: 'major=2', major_location: 2, selected_fingers: 2, flexion: 0,
      desc: 'Hand contacts the opposite arm — location marked on the arm (71 signs).' },
    { name: 'HAND (3)', code: 'major=3', major_location: 3, selected_fingers: 30, flexion: 2,
      desc: 'Hand meets the other hand — the non-dominant hand acts as a base (682 signs).' },
    { name: 'NEUTRAL_SPACE (4)', code: 'major=4', major_location: 4, selected_fingers: 30, flexion: 0,
      desc: 'Hand signs in the neutral space in front of the torso — default signing area (988 signs).' },
    { name: 'OTHER (5)', code: 'major=5', major_location: 5, selected_fingers: 30, flexion: 0,
      desc: 'Out-of-standard location, reserved by the specification (1 sign in ASL-LEX).' },
  ],
  'Movement': [
    { name: 'NONE (0)', code: 'move=0', movement_type: 0, major_location: 4,
      desc: 'Static hold — no wrist translation, posture is held (417 signs).' },
    { name: 'STRAIGHT (1)', code: 'move=1', movement_type: 1, major_location: 4,
      desc: 'Straight-line wrist stroke, e.g. forward push or downward chop (1245 signs).' },
    { name: 'CURVED (2)', code: 'move=2', movement_type: 2, major_location: 4,
      desc: 'Arc trajectory with a lifted apex — sweeping, flowing path (632 signs).' },
    { name: 'CIRCLE (3)', code: 'move=3', movement_type: 3, major_location: 4,
      desc: 'Circular wrist path in the signing plane (208 signs).' },
    { name: 'BACK_AND_FORTH (4)', code: 'move=4', movement_type: 4, major_location: 4,
      desc: 'Rapid repeated oscillation along one axis (72 signs).' },
    { name: 'ZIGZAG (5)', code: 'move=5', movement_type: 5, major_location: 4,
      desc: 'Z-shaped / angular multi-segment path (93 signs).' },
    { name: 'INTERNAL (6)', code: 'move=6', movement_type: 6, major_location: 4,
      desc: 'No wrist travel — rotation of the wrist and finger articulation only.' },
    { name: 'OTHER (7)', code: 'move=7', movement_type: 7, major_location: 4,
      desc: 'Movement not covered by the 7 canonical types (45 signs).' },
  ],
  'SignType': [
    { name: 'ONE_HANDED (0)', code: 'type=0', sign_type: 0,
      desc: 'Dominant hand only; non-dominant hand rests naturally (1067 signs).' },
    { name: 'SYMM_ALTERNATING (1)', code: 'type=1', sign_type: 1,
      desc: 'Both hands mirror each other in alternation, out of phase (939 signs).' },
    { name: 'SYMM_SIMULTANEOUS (2)', code: 'type=2', sign_type: 2,
      desc: 'Both hands move together in mirror symmetry, e.g. GO (939 signs).' },
    { name: 'ASYMM_SAME_SHAPE (3)', code: 'type=3', sign_type: 3,
      desc: 'Both hands share a handshape but occupy different locations (162 signs).' },
    { name: 'ASYMM_DIFF_SHAPE (4)', code: 'type=4', sign_type: 4,
      desc: 'Non-dominant hand serves as a base with a different handshape (476 signs).' },
  ],
  'NMF / CC': [
    { name: 'CC20 brow raise', code: 'CC20=110', cc: { 20: 110 },
      desc: 'Yes/No question marker — raises inner/outer brows, widens eyes slightly, tilts head back.' },
    { name: 'CC21 brow furrow', code: 'CC21=118', cc: { 21: 118 },
      desc: 'Wh-question marker (WHERE/WHAT) — lowers brows, squints eyes, leans head forward.' },
    { name: 'CC22 head yaw left', code: 'CC22=12', cc: { 22: 12 },
      desc: 'Head turns left — negation headshake or spatial reference toward the left.' },
    { name: 'CC22 head yaw right', code: 'CC22=116', cc: { 22: 116 },
      desc: 'Head turns right — spatial reference toward the right.' },
    { name: 'CC23 mouth open', code: 'CC23=96', cc: { 23: 96 },
      desc: 'Mouth morpheme — jawOpen ×0.7 + mouthFunnel ×0.3.' },
    { name: 'CC11 crisp groove', code: 'CC11=127', cc: { 11: 127 },
      desc: 'Fast attack / crisp velocity envelope — accelerates the movement phase within the note.' },
    { name: 'CC11 soft groove', code: 'CC11=8', cc: { 11: 8 },
      desc: 'Slow, held velocity envelope — stretches the onset and softens the stroke.' },
  ],
  'Word / Gloss': [
    { name: 'IX-2 (you)', code: 'IX_2', gloss: 'IX-2', asl_lex_code: 'IX_2', source: 'CC0 mocap',
      desc: 'Points toward the addressee — real StudioGalt optical mocap retargeted to the CC0 rig.' },
    { name: 'YOU', code: 'YOU', gloss: 'YOU', asl_lex_code: 'YOU', source: 'CC0 mocap',
      desc: 'Real ASL mocap for YOU, 2–3 s active motion trimmed from the 10 s capture.' },
    { name: 'WHERE', code: 'WHERE', gloss: 'WHERE', asl_lex_code: 'W_02_088', source: 'CC0 mocap',
      desc: 'Real ASL mocap for WHERE — typically paired with CC21 brow furrow.' },
    { name: 'APPLE', code: 'APPLE', gloss: 'APPLE', asl_lex_code: 'A_03_054', source: 'CC0 mocap',
      desc: 'Real ASL mocap for APPLE — cheek/face contact with a bent index.' },
    { name: 'HELLO', code: 'HELLO', gloss: 'HELLO', asl_lex_code: 'H_01_001', source: 'CC0 mocap',
      desc: 'Real ASL mocap for HELLO —salute-like forward hand sweep.' },
    { name: 'GO', code: 'GO', gloss: 'GO', asl_lex_code: 'G_01_012', source: 'CC0 mocap · 2-handed symmetrical',
      desc: '2-handed symmetrical ASL GO (SignType 2): dominant-hand forward stroke mirrored across the YZ plane so both hands travel forward together.' },
    { name: 'THANK', code: 'THANK', gloss: 'THANK', asl_lex_code: 'T_01_001', source: 'Anatomical compiler',
      desc: 'Compiled by @three-ws/sign-language from anatomical handshape + body anchor.' },
    { name: 'WHAT', code: 'WHAT', gloss: 'WHAT', asl_lex_code: 'W_01_001', source: 'Anatomical compiler',
      desc: 'Compiled Wh-word — combine with CC21 brow furrow for grammatical correctness.' },
    { name: 'YES', code: 'YES', gloss: 'YES', asl_lex_code: 'Y_01_001', source: 'Anatomical compiler',
      desc: 'Compiled yes/no response — combine with CC20 brow raise for a question.' },
    { name: 'LOVE', code: 'LOVE', gloss: 'LOVE', asl_lex_code: 'L_01_001', source: 'Anatomical compiler',
      desc: 'Compiled sign from the 71-word anatomical lexicon.' },
    { name: 'FINGERSPELL A', code: 'SPELL:a', gloss: 'A', asl_lex_code: '0xFFFF', source: 'Fingerspell',
      desc: 'Unknown words fall back to ASL fingerspelling, letter by letter.' },
  ],
};

// ---------------------------------------------------------------------------
// State & UI wiring
// ---------------------------------------------------------------------------
const state = {
  selected_fingers: 2,
  flexion: 0,
  sign_type: 0,
  major_location: 4,
  movement_type: 1,
  cc: { 11: 64, 20: 64, 21: 64, 22: 64, 23: 0 },
  mode: 'phoneme',
  gloss: null,
  asl_lex_code: 'CUSTOM',
  source: 'phoneme synthesizer',
  playing: true,
};
let activeSymbol = null;
let avatar = null;
let nowSec = 0;
let glossClip = null;

function populateSelect(id, items) {
  $(id).innerHTML = items.map((s, i) => `<option value="${i}">${i} · ${s}</option>`).join('');
}
populateSelect('c-flexion', FLEXIONS);
populateSelect('c-signtype', SIGN_TYPES);
populateSelect('c-location', LOCATIONS);
populateSelect('c-movement', MOVEMENTS);

function syncControlsFromState() {
  document.querySelectorAll('[data-finger]').forEach((el) => {
    el.checked = (state.selected_fingers & Number(el.dataset.finger)) !== 0;
  });
  $('mask-val').textContent = `mask = ${state.selected_fingers} (0b${state.selected_fingers.toString(2).padStart(5, '0')})`;
  $('c-flexion').value = String(state.flexion);
  $('c-signtype').value = String(state.sign_type);
  $('c-location').value = String(state.major_location);
  $('c-movement').value = String(state.movement_type);
  for (const cc of [11, 20, 21, 22, 23]) {
    $(`c-cc${cc}`).value = String(state.cc[cc]);
    $(`v-cc${cc}`).textContent = String(state.cc[cc]);
  }
}

function currentScore() {
  const controls = [];
  for (const [num, val] of Object.entries(state.cc)) controls.push({ tick: 0, cc_number: Number(num), value: val });
  return {
    format_version: 1,
    language: 'ASL',
    ppqn: 480,
    lexicon: [{ lex_id: 0, asl_lex_code: state.asl_lex_code, gloss: state.gloss ?? 'CUSTOM' }],
    notes: [{
      tick_on: 0, duration: 480, channel: 0, lex_id: 0,
      sign_type: state.sign_type,
      selected_fingers: state.selected_fingers,
      flexion: state.flexion,
      major_location: state.major_location,
      minor_location: 0,
      movement_type: state.movement_type,
      velocity: Math.max(16, Math.min(127, Math.round(64 + (state.cc[11] - 64) * 0.6))),
      attack_pct: 34, hold_pct: 24,
    }],
    controls,
  };
}

function showSymbol(item, category) {
  activeSymbol = item;
  state.mode = item.gloss ? 'gloss' : 'phoneme';
  state.gloss = item.gloss ?? null;
  state.asl_lex_code = item.asl_lex_code ?? 'CUSTOM';
  state.source = item.source ?? 'phoneme synthesizer';
  if (!item.gloss) {
    state.selected_fingers = item.selected_fingers ?? item.mask ?? 2;
    state.flexion = item.flexion ?? 0;
    state.sign_type = item.sign_type ?? 0;
    state.major_location = item.major_location ?? 4;
    state.movement_type = item.movement_type ?? 1;
    state.cc = { 11: 64, 20: 64, 21: 64, 22: 64, 23: 0, ...(item.cc ?? {}) };
  } else {
    state.cc = { 11: 64, 20: 64, 21: 64, 22: 64, 23: 0, ...(item.cc ?? {}) };
  }
  syncControlsFromState();
  $('sym-title').textContent = `${category} · ${item.name}`;
  $('sym-desc').textContent = item.desc;
  $('mode').textContent = state.mode;
  $('gloss').textContent = state.gloss ?? '—';
  $('source').textContent = state.source;
  $('sym-chips').innerHTML = [
    `<span class="chip">${item.code}</span>`,
    `<span class="chip">mask=${state.selected_fingers}</span>`,
    `<span class="chip">flex=${state.flexion}</span>`,
    `<span class="chip">loc=${state.major_location}</span>`,
    `<span class="chip">move=${state.movement_type}</span>`,
    `<span class="chip">CC21=${state.cc[21]}</span>`,
  ].join('');
  $('sym-json').textContent = JSON.stringify(currentScore(), null, 2);
  document.querySelectorAll('.sym').forEach((b) => b.classList.toggle('active', b === activeSymbol._el));
  glossClip = null;
  if (state.mode === 'gloss' && state.gloss) {
    getClipForGloss(state.gloss).then((res) => {
      if (activeSymbol === item) {
        glossClip = res;
        $('source').textContent = res.source;
      }
    });
  }
}

// Build catalog tabs & cards
const tabsEl = $('tabs');
const listEl = $('sym-list');
let currentCategory = 'Handshape';
for (const [category, items] of Object.entries(CATALOG)) {
  const tab = document.createElement('button');
  tab.className = 'tab' + (category === currentCategory ? ' active' : '');
  tab.textContent = category;
  tab.onclick = () => {
    currentCategory = category;
    tabsEl.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === tab));
    renderList();
  };
  tabsEl.appendChild(tab);
}
function handDots(mask) {
  return `<span class="hand-dots">${[1, 2, 4, 8, 16].map((b) => `<i class="hd ${mask & b ? 'on' : ''}"></i>`).join('')}</span>`;
}
function renderList() {
  const items = CATALOG[currentCategory];
  $('cat-count').textContent = `${items.length} symbols`;
  listEl.innerHTML = '';
  items.forEach((item) => {
    const btn = document.createElement('button');
    btn.className = 'sym';
    const mask = item.selected_fingers ?? item.mask;
    const dots = mask !== undefined ? handDots(mask) : '';
    btn.innerHTML = `<div class="sym-title">${dots}<span>${item.name}</span><span class="sym-code">${item.code}</span></div><div class="sym-desc">${item.desc}</div>`;
    btn.onclick = () => { item._el = btn; showSymbol(item, currentCategory); };
    listEl.appendChild(btn);
  });
}
renderList();

// Composer events — switch to live phoneme synthesis on any manual tweak
function composerChanged() {
  state.mode = 'phoneme';
  state.gloss = null;
  state.source = 'phoneme synthesizer';
  state.selected_fingers = [...document.querySelectorAll('[data-finger]:checked')]
    .reduce((m, el) => m | Number(el.dataset.finger), 0);
  state.flexion = Number($('c-flexion').value);
  state.sign_type = Number($('c-signtype').value);
  state.major_location = Number($('c-location').value);
  state.movement_type = Number($('c-movement').value);
  for (const cc of [11, 20, 21, 22, 23]) state.cc[cc] = Number($(`c-cc${cc}`).value);
  syncControlsFromState();
  $('mode').textContent = state.mode;
  $('gloss').textContent = '—';
  $('source').textContent = state.source;
  $('sym-title').textContent = 'Custom SignNote · CH0 + CH2/CH3';
  $('sym-desc').textContent = 'Live phoneme synthesis: selected fingers + flexion drive the 15 finger joints; major location + movement drive the arm anchor and trajectory; CC11–23 drive groove and facial grammar.';
  $('sym-chips').innerHTML = [
    `<span class="chip">mask=${state.selected_fingers}</span>`,
    `<span class="chip">flex=${state.flexion}</span>`,
    `<span class="chip">type=${state.sign_type}</span>`,
    `<span class="chip">loc=${state.major_location}</span>`,
    `<span class="chip">move=${state.movement_type}</span>`,
  ].join('');
  $('sym-json').textContent = JSON.stringify(currentScore(), null, 2);
}
document.querySelectorAll('[data-finger]').forEach((el) => (el.onchange = composerChanged));
for (const id of ['c-flexion', 'c-signtype', 'c-location', 'c-movement', 'c-cc11', 'c-cc20', 'c-cc21', 'c-cc22', 'c-cc23']) {
  $(id).onchange = composerChanged;
  $(id).oninput = composerChanged;
}
$('download').onclick = () => {
  const blob = new Blob([JSON.stringify(currentScore(), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `signmidi_${state.gloss ?? 'custom'}.smid.json`;
  a.click();
  URL.revokeObjectURL(a.href);
};
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(JSON.stringify(currentScore(), null, 2)); $('status').textContent = 'Copied to clipboard.'; }
  catch { $('status').textContent = 'Clipboard blocked by browser; use Download instead.'; }
};
$('reset').onclick = () => {
  renderList();
  const first = CATALOG.Handshape[0];
  first._el = listEl.firstElementChild;
  showSymbol(first, 'Handshape');
};
$('play').onclick = () => { state.playing = !state.playing; $('play').textContent = state.playing ? 'Pause' : 'Play'; };
let closeUp = false;
$('view').onclick = () => {
  closeUp = !closeUp;
  $('view').textContent = closeUp ? 'Full body' : 'Hand close-up';
};

// ---------------------------------------------------------------------------
// Phoneme -> skeleton synthesizer (Channel A direct from SignNote fields)
// ---------------------------------------------------------------------------
const FINGER_CHAINS = {
  T: ['RightHandThumb1', 'RightHandThumb2', 'RightHandThumb3'],
  I: ['RightHandIndex1', 'RightHandIndex2', 'RightHandIndex3'],
  M: ['RightHandMiddle1', 'RightHandMiddle2', 'RightHandMiddle3'],
  R: ['RightHandRing1', 'RightHandRing2', 'RightHandRing3'],
  P: ['RightHandPinky1', 'RightHandPinky2', 'RightHandPinky3'],
};
const FLEXION_ANGLE = [0.02, 0.72, 0.06, 0.36, 1.22, 0.95, 0.85, 0.18];

function setBoneEuler(bone, name, rx, ry, rz) {
  const b = bone(name);
  if (b) b.quaternion.setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ'));
}

function applyHandshape(bone, mask, flexion) {
  const entries = Object.entries(FINGER_CHAINS);
  for (let f = 0; f < entries.length; f++) {
    const [letter, chain] = entries[f];
    const selected = (mask & FINGER_BITS[letter]) !== 0;
    const base = selected ? FLEXION_ANGLE[flexion] : 1.18;
    const spread = 2 - f; // thumb..pinky: +2 .. -2
    chain.forEach((name, seg) => {
      const factor = [0.55, 0.85, 0.65][seg];
      let rx = base * factor;
      let ry = 0, rz = 0;
      if (letter === 'T') { rx = base * 0.45 * factor; ry = -0.42 * (selected ? 1 : 0.6); rz = 0.18; }
      else if (flexion === 2) rz = spread * 0.03; // FLAT: fingers adduct
      else if (flexion === 5) rz = spread * 0.16; // CROSSED
      else if (flexion === 6) rz = -spread * 0.10; // STACKED
      setBoneEuler(bone, name, rx, ry, rz);
    });
    const leftChain = chain.map((n) => n.replace('Right', 'Left'));
    leftChain.forEach((name, seg) => {
      const factor = [0.55, 0.85, 0.65][seg];
      setBoneEuler(bone, name, base * factor, letter === 'T' ? 0.42 : 0, letter === 'T' ? -0.18 : 0);
    });
  }
}

function movementOffset(move, t) {
  const s = Math.sin(t * 2.3), c = Math.cos(t * 2.3);
  switch (move) {
    case 0: return [0, 0, 0, 0, 0, 0];                       // NONE
    case 1: return [0, 0.28 * s, 0, 0, 0.22 * s, 0];         // STRAIGHT (forward/back stroke)
    case 2: return [0.22 * Math.abs(s), 0.26 * s, -0.10 * Math.abs(s), 0, 0.18 * s, 0]; // CURVED (arc)
    case 3: return [0.16 * s, 0.22 * c, 0.14 * s, 0.10 * c, 0.16 * s, 0];               // CIRCLE
    case 4: return [0, 0.18 * Math.sign(s), 0, 0, 0.16 * Math.sign(s), 0];               // BACK_AND_FORTH
    case 5: return [0.14 * Math.sign(s), 0.20 * Math.sign(c), 0, 0, 0.12 * s, 0];        // ZIGZAG
    case 6: return [0, 0, 0, 0.10 * s, 0.22 * s, 0.25 * Math.sin(t * 3.1)];              // INTERNAL wrist twist
    default: return [0.08 * s, 0.10 * c, 0, 0, 0.06 * s, 0];
  }
}

function applyPhonemePose(bone, time) {
  const t = time * (0.65 + state.cc[11] / 100);
  const loc = LOCATION_POSE[LOCATIONS[state.major_location]] ?? LOCATION_POSE.NEUTRAL_SPACE;
  const [drx, dry, drz, dfrx, dfry, dfrz] = movementOffset(state.movement_type, t);

  // Reset both arms to a clean baseline
  for (const side of ['Right', 'Left']) {
    setBoneEuler(bone, `${side}Shoulder`, 0, 0, 0);
    setBoneEuler(bone, `${side}Arm`, 0, 0, 0);
    setBoneEuler(bone, `${side}ForeArm`, 0, 0, 0);
    setBoneEuler(bone, `${side}Hand`, 0, 0, 0);
  }
  applyHandshape(bone, state.selected_fingers, state.flexion);

  const st = state.sign_type;
  const right = {
    arm: [loc.arm[0] + drx, loc.arm[1] + dry, loc.arm[2] + drz],
    fore: [loc.fore[0] + dfrx, loc.fore[1] + dfry, loc.fore[2] + dfrz],
  };
  setBoneEuler(bone, 'RightArm', ...right.arm);
  setBoneEuler(bone, 'RightForeArm', ...right.fore);
  setBoneEuler(bone, 'RightHand', 0, 0.18 * Math.sin(t * 2.3), 0);

  if (st === 1) {
    // SYMMETRICAL_ALTERNATING: opposite phase
    const alt = Math.sin(t * 2.3 + Math.PI);
    setBoneEuler(bone, 'LeftArm', loc.arm[0], -loc.arm[1], -loc.arm[2] + 0.22 * alt);
    setBoneEuler(bone, 'LeftForeArm', loc.fore[0], -loc.fore[1], -loc.fore[2] - 0.16 * alt);
    setBoneEuler(bone, 'LeftHand', 0, -0.18 * alt, 0);
  } else if (st === 2 || st === 3) {
    // SYMMETRICAL_SIMULTANEOUS / ASYMMETRICAL_SAME_HANDSHAPE: mirrored, in phase
    setBoneEuler(bone, 'LeftArm', loc.arm[0], -loc.arm[1], -loc.arm[2] - drz);
    setBoneEuler(bone, 'LeftForeArm', loc.fore[0], -loc.fore[1], -loc.fore[2] - dfrz);
    setBoneEuler(bone, 'LeftHand', 0, -0.18 * Math.sin(t * 2.3), 0);
  } else if (st === 4) {
    // ASYMMETRICAL_DIFF_HANDSHAPE: non-dominant hand held as a base in front of chest
    setBoneEuler(bone, 'LeftArm', 0.05, -0.32, 0.30);
    setBoneEuler(bone, 'LeftForeArm', 0.05, -0.68, 0.05);
    setBoneEuler(bone, 'LeftHand', 0, -0.35, 0);
    applyHandshape(bone, 30, 2); // flat base hand
  }
}

// ---------------------------------------------------------------------------
// Boot & frame loop
// ---------------------------------------------------------------------------
async function boot() {
  const avatarGltf = await loader.loadAsync(AVATAR_URL);
  avatar = await createAvatar($('stage'), 0x4c9aff, 'load', avatarGltf);
  const params = new URLSearchParams(location.search);
  const cat = CATALOG[params.get('cat')] ? params.get('cat') : 'Handshape';
  const idx = Number(params.get('sym'));
  const target = CATALOG[cat][Number.isInteger(idx) && CATALOG[cat][idx] ? idx : 0];
  const tab = [...tabsEl.querySelectorAll('.tab')].find((t) => t.textContent === cat);
  if (tab) tab.click();
  target._el = listEl.children[CATALOG[cat].indexOf(target)];
  showSymbol(target, cat);
  if (params.get('view') === 'hand') $('view').click();

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (state.playing) nowSec += dt;
    const expression = {
      browRaise: Math.max(0, (state.cc[20] - 64) / 63),
      browFurrow: Math.max(0, (state.cc[21] - 64) / 63),
      headYaw: ((state.cc[22] - 64) / 63) * 0.40,
      mouthOpen: state.cc[23] / 127,
    };
    $('cc11-val').textContent = String(state.cc[11]);
    if (state.mode === 'gloss' && glossClip?.clip) {
      const clip = glossClip.clip;
      const p = (nowSec * (0.6 + state.cc[11] / 150)) % clip.duration;
      avatar.setPose(clip, p, expression, now / 1000, state.cc[11], state.gloss);
    } else if (state.mode === 'phoneme') {
      avatar.setPose(null, 0, expression, now / 1000, state.cc[11], 'phoneme', applyPhonemePose);
    } else {
      avatar.setPose(null, 0, expression, now / 1000, state.cc[11]);
    }
    if (closeUp) {
      avatar.root.updateMatrixWorld(true);
      const hand = avatar.bone('RightHand');
      if (hand) {
        const p = hand.getWorldPosition(new THREE.Vector3());
        avatar.camera.fov = 30;
        avatar.camera.position.set(p.x, p.y + 0.08, p.z + 0.82);
        avatar.camera.lookAt(p.x, p.y, p.z);
      }
    } else {
      avatar.camera.fov = 34;
      avatar.camera.position.set(0, 1.35, 2.95);
      avatar.camera.lookAt(0, 1.10, 0);
    }
    avatar.camera.updateProjectionMatrix();
    requestAnimationFrame(frame);
  }
  window.__signmidi = { avatar, get state() { return state; } };
  requestAnimationFrame(frame);
}

boot().catch((err) => { $('status').textContent = `Avatar load failed: ${err.message}`; });
