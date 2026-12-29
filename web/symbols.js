// SignMIDI Standard Symbol Lab — click a symbol, see the exact body motion,
// and compose a real .smid.json note from the standard enumerations.
import { THREE, getClipForGloss, createAvatar, restingPose, solveArm, handshapeLocals } from './core.js';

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

// 3D world-space wrist targets (meters) in canonical Mixamo interpreter space
const LOCATION_ANCHORS = {
  HEAD:          { wrist: [-0.14, 1.58, 0.16], palm: [-0.45, 0.05, -0.88], fingers: [0.05, 0.95, 0.10] },
  TRUNK:         { wrist: [-0.08, 1.32, 0.19], palm: [-0.25, 0.15, -0.95], fingers: [0.55, 0.72, 0.12] },
  ARM:           { wrist: [ 0.09, 1.25, 0.20], palm: [ 0.10, -0.55, -0.82], fingers: [0.65, 0.45, 0.20] },
  HAND:          { wrist: [-0.05, 1.29, 0.24], palm: [-0.35, -0.45, -0.80], fingers: [0.45, 0.55, 0.65] },
  NEUTRAL_SPACE: { wrist: [-0.18, 1.33, 0.25], palm: [-0.25, 0.15, -0.95], fingers: [-0.05, 0.88, 0.45] },
  OTHER:         { wrist: [-0.24, 1.24, 0.22], palm: [-0.20, 0.20, -0.95], fingers: [-0.10, 0.75, 0.60] },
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
      desc: 'Mouth morpheme — subtle jaw & lip opening.' },
    { name: 'CC11 crisp groove', code: 'CC11=127', cc: { 11: 127 },
      desc: 'Fast attack / crisp velocity envelope — accelerates the movement phase within the note.' },
    { name: 'CC11 soft groove', code: 'CC11=8', cc: { 11: 8 },
      desc: 'Slow, held velocity envelope — stretches the onset and softens the stroke.' },
    { name: 'CC71 crisp tension', code: 'CC71=118', cc: { 71: 118, 11: 108 },
      desc: 'High muscular crispness / jerk — snappy joint stiffness and decisive post-stroke arrest (e.g. STOP, NO).' },
    { name: 'CC71 fluid rubato', code: 'CC71=18', cc: { 71: 18, 11: 42 },
      desc: 'Low muscular tension — relaxed, liquid follow-through across wrist and fingers.' },
    { name: 'CC74 convex arc', code: 'CC74=116', movement_type: 1, cc: { 74: 116 },
      desc: 'Positive path curvature (>64) — bows a straight stroke upward into a lifted rainbow arc.' },
    { name: 'CC74 concave scoop', code: 'CC74=14', movement_type: 1, cc: { 74: 14 },
      desc: 'Negative path curvature (<64) — dips a stroke downward into an underhand concave scoop.' },
  ],
  'Word / Gloss': [
    { name: 'IX-2 (you)', code: 'IX_2', gloss: 'IX-2', asl_lex_code: 'IX_2', source: 'CC0 mocap',
      desc: 'Points toward the addressee — real StudioGalt optical mocap retargeted to the Studio-Clay rig.' },
    { name: 'YOU', code: 'YOU', gloss: 'YOU', asl_lex_code: 'YOU', source: 'CC0 mocap',
      desc: 'Real ASL mocap for YOU, active motion trimmed from the optical capture.' },
    { name: 'WHERE', code: 'WHERE', gloss: 'WHERE', asl_lex_code: 'W_02_088', source: 'CC0 mocap', cc: { 21: 112 },
      desc: 'Real ASL mocap for WHERE — paired with CC21 Wh-question brow furrow.' },
    { name: 'APPLE', code: 'APPLE', gloss: 'APPLE', asl_lex_code: 'A_03_054', source: 'CC0 mocap',
      desc: 'Real ASL mocap for APPLE — cheek/face contact with a bent index.' },
    { name: 'HELLO', code: 'HELLO', gloss: 'HELLO', asl_lex_code: 'H_01_001', source: 'CC0 mocap',
      desc: 'Real ASL mocap for HELLO — salute-like forward hand sweep.' },
    { name: 'GO', code: 'GO', gloss: 'GO', asl_lex_code: 'G_01_012', source: 'CC0 mocap · 2-handed symmetrical',
      desc: '2-handed symmetrical ASL GO (SignType 2): dominant-hand forward stroke mirrored across the YZ plane.' },
    { name: 'THANK', code: 'THANK', gloss: 'THANK', asl_lex_code: 'T_01_001', source: 'Anatomical compiler',
      desc: 'Compiled by @three-ws/sign-language from anatomical handshape + body anchor.' },
    { name: 'WHAT', code: 'WHAT', gloss: 'WHAT', asl_lex_code: 'W_01_001', source: 'Anatomical compiler', cc: { 21: 112 },
      desc: 'Compiled Wh-word — combined with CC21 brow furrow for grammatical correctness.' },
    { name: 'YES', code: 'YES', gloss: 'YES', asl_lex_code: 'Y_01_001', source: 'Anatomical compiler', cc: { 20: 108 },
      desc: 'Compiled yes/no sign — combined with CC20 brow raise.' },
    { name: 'LOVE', code: 'LOVE', gloss: 'LOVE', asl_lex_code: 'L_01_001', source: 'Anatomical compiler',
      desc: 'Compiled sign from the anatomical lexicon.' },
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
  cc: { 11: 64, 71: 64, 74: 64, 20: 64, 21: 64, 22: 64, 23: 0 },
  mode: 'phoneme',
  gloss: null,
  asl_lex_code: 'CUSTOM',
  source: 'phoneme synthesizer',
  playing: true,
  playbackRate: 0.75,
};
let activeSymbol = null;
let avatar = null;
let nowSec = 0;
let glossClip = null;

const FLEXIONS_EDU = [
  'Straight / Open', 'Bent Knuckles', 'Flat Together', 'Curved / Claw',
  'Closed Fist', 'Crossed Fingers', 'Stacked Fingers', 'Other',
];
const SIGN_TYPES_EDU = [
  'One Hand Only', 'Two Hands Alternating', 'Two Hands Together (Mirror)',
  'Two Hands (Same Shape)', 'Active Hand on Base Hand',
];
const LOCATIONS_EDU = [
  'Head / Face', 'Chest / Trunk', 'Opposite Arm', 'Base Hand', 'Front Signing Space', 'Other',
];
const MOVEMENTS_EDU = [
  'Hold Still', 'Straight Line', 'Smooth Arc', 'Circle',
  'Back & Forth', 'Zigzag', 'Wrist Twist Only', 'Other',
];
const CATEGORY_EDU_LABELS = {
  'Handshape': 'Handshape',
  'Location': 'Body Position',
  'Movement': 'Movement',
  'SignType': 'One / Two Hands',
  'NMF / CC': 'Expression & Style',
  'Word / Gloss': 'Common Signs',
};

let uiMode = 'education';

function cleanEduText(txt) {
  return String(txt || '')
    .replace(/\s*\(\d+\/\d+\s+signs\)/gi, '')
    .replace(/\s*\(\d+\s+signs[^)]*\)/gi, '')
    .replace(/CC20/g, 'eyebrow raise')
    .replace(/CC21/g, 'eyebrow furrow')
    .replace(/CC22/g, 'head turn')
    .replace(/CC23/g, 'mouth opening')
    .replace(/CC71/g, 'crispness')
    .replace(/CC74/g, 'path curve')
    .replace(/CC11/g, 'tempo');
}

function populateSelect(id, expItems, eduItems) {
  const prev = $(id).value;
  const isEdu = uiMode === 'education';
  const items = isEdu ? eduItems : expItems;
  $(id).innerHTML = items
    .map((s, i) => `<option value="${i}">${isEdu ? s : `${i} · ${s}`}</option>`)
    .join('');
  if (prev !== '') $(id).value = prev;
}

function populateAllSelects() {
  populateSelect('c-flexion', FLEXIONS, FLEXIONS_EDU);
  populateSelect('c-signtype', SIGN_TYPES, SIGN_TYPES_EDU);
  populateSelect('c-location', LOCATIONS, LOCATIONS_EDU);
  populateSelect('c-movement', MOVEMENTS, MOVEMENTS_EDU);
  syncControlsFromState();
}

function syncControlsFromState() {
  document.querySelectorAll('[data-finger]').forEach((el) => {
    el.checked = (state.selected_fingers & Number(el.dataset.finger)) !== 0;
  });
  $('mask-val').textContent = `mask = ${state.selected_fingers} (0b${state.selected_fingers.toString(2).padStart(5, '0')})`;
  $('c-flexion').value = String(state.flexion);
  $('c-signtype').value = String(state.sign_type);
  $('c-location').value = String(state.major_location);
  $('c-movement').value = String(state.movement_type);
  for (const cc of [11, 71, 74, 20, 21, 22, 23]) {
    if ($(`c-cc${cc}`)) $(`c-cc${cc}`).value = String(state.cc[cc]);
    if ($(`v-cc${cc}`)) $(`v-cc${cc}`).textContent = String(state.cc[cc]);
  }
}
populateAllSelects();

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

function prettyItemName(item) {
  if (uiMode !== 'education') return item.name;
  return item.name
    .replace(/^CC20\s+/i, 'Eyebrow Raise · ')
    .replace(/^CC21\s+/i, 'Eyebrow Furrow · ')
    .replace(/^CC22\s+/i, 'Head Turn · ')
    .replace(/^CC23\s+/i, 'Mouth · ')
    .replace(/^CC11\s+/i, 'Tempo · ')
    .replace(/^CC71\s+/i, 'Crispness · ')
    .replace(/^CC74\s+/i, 'Path Curve · ')
    .replace(/\s*\(\d+\)$/, '');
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
    state.cc = { 11: 64, 71: 64, 74: 64, 20: 64, 21: 64, 22: 64, 23: 0, ...(item.cc ?? {}) };
  } else {
    state.cc = { 11: 64, 71: 64, 74: 64, 20: 64, 21: 64, 22: 64, 23: 0, ...(item.cc ?? {}) };
  }
  syncControlsFromState();
  const isEdu = uiMode === 'education';
  const catLabel = isEdu ? (CATEGORY_EDU_LABELS[category] ?? category) : category;
  $('sym-title').textContent = `${catLabel} · ${prettyItemName(item)}`;
  $('sym-desc').textContent = isEdu ? cleanEduText(item.desc) : item.desc;
  $('mode').textContent = state.mode;
  $('gloss').textContent = state.gloss ?? (isEdu ? prettyItemName(item) : '—');
  $('source').textContent = state.source;
  $('sym-chips').innerHTML = [
    `<span class="chip">${item.code}</span>`,
    `<span class="chip">mask=${state.selected_fingers}</span>`,
    `<span class="chip">flex=${state.flexion}</span>`,
    `<span class="chip">loc=${state.major_location}</span>`,
    `<span class="chip">move=${state.movement_type}</span>`,
    `<span class="chip">CC71=${state.cc[71]} · CC74=${state.cc[74]}</span>`,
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

const tabsEl = $('tabs');
const listEl = $('sym-list');
let currentCategory = 'Handshape';
for (const [category] of Object.entries(CATALOG)) {
  const tab = document.createElement('button');
  tab.className = 'tab' + (category === currentCategory ? ' active' : '');
  tab.dataset.cat = category;
  tab.textContent = CATEGORY_EDU_LABELS[category] ?? category;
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
  const isEdu = uiMode === 'education';
  const items = CATALOG[currentCategory];
  $('cat-count').textContent = `${items.length} ${isEdu ? 'items' : 'symbols'}`;
  listEl.innerHTML = '';
  items.forEach((item) => {
    const btn = document.createElement('button');
    btn.className = 'sym' + (item === activeSymbol ? ' active' : '');
    if (item === activeSymbol) activeSymbol._el = btn;
    const mask = item.selected_fingers ?? item.mask;
    const dots = mask !== undefined ? handDots(mask) : '';
    const desc = isEdu ? cleanEduText(item.desc) : item.desc;
    btn.innerHTML = `<div class="sym-title">${dots}<span>${prettyItemName(item)}</span><span class="sym-code expert-only">${item.code}</span></div><div class="sym-desc">${desc}</div>`;
    btn.onclick = () => { item._el = btn; showSymbol(item, currentCategory); };
    listEl.appendChild(btn);
  });
}
renderList();

function composerChanged() {
  const isEdu = uiMode === 'education';
  state.mode = 'phoneme';
  state.gloss = null;
  state.source = 'phoneme synthesizer';
  state.selected_fingers = [...document.querySelectorAll('[data-finger]:checked')]
    .reduce((m, el) => m | Number(el.dataset.finger), 0);
  state.flexion = Number($('c-flexion').value);
  state.sign_type = Number($('c-signtype').value);
  state.major_location = Number($('c-location').value);
  state.movement_type = Number($('c-movement').value);
  for (const cc of [11, 71, 74, 20, 21, 22, 23]) state.cc[cc] = Number($(`c-cc${cc}`).value);
  syncControlsFromState();
  $('mode').textContent = state.mode;
  $('gloss').textContent = isEdu ? 'Custom Sign' : '—';
  $('source').textContent = state.source;
  $('sym-title').textContent = isEdu ? 'Custom Hand & Face Pose' : 'Custom SignNote · CH0 + CH2/CH3';
  $('sym-desc').textContent = isEdu
    ? 'Live custom pose: toggle individual fingers, choose where the hand sits and how it moves, or adjust facial expressions and motion feel!'
    : 'Live phoneme synthesis: selected fingers + flexion drive the 15 finger joints; major location + movement + CC74 arc drive 2-bone analytical arm IK; CC11/CC71 drive groove & muscular crispness; CC20–23 drive 3D brow/gaze grammar.';
  $('sym-chips').innerHTML = [
    `<span class="chip">mask=${state.selected_fingers}</span>`,
    `<span class="chip">flex=${state.flexion}</span>`,
    `<span class="chip">type=${state.sign_type}</span>`,
    `<span class="chip">loc=${state.major_location}</span>`,
    `<span class="chip">move=${state.movement_type}</span>`,
    `<span class="chip">CC71=${state.cc[71]} · CC74=${state.cc[74]}</span>`,
  ].join('');
  $('sym-json').textContent = JSON.stringify(currentScore(), null, 2);
}

function applyUiMode(nextMode, persist = true) {
  uiMode = nextMode === 'expert' ? 'expert' : 'education';
  const isEdu = uiMode === 'education';
  document.body.dataset.ui = uiMode;
  $('ui-edu')?.classList.toggle('active', isEdu);
  $('ui-exp')?.classList.toggle('exp-active', !isEdu);

  if ($('hdr-title')) $('hdr-title').textContent = isEdu ? 'Hand & Expression Explorer' : 'Standard Symbol Lab';
  if ($('nav-studio')) $('nav-studio').textContent = isEdu ? 'Studio' : 'Studio (A/B + Piano Roll)';
  if ($('nav-examples')) $('nav-examples').textContent = isEdu ? 'Learn Examples' : 'Worked Examples';
  if ($('nav-symbols')) $('nav-symbols').textContent = isEdu ? 'Hand Explorer' : 'Symbol Lab';
  if ($('nav-bridge')) $('nav-bridge').textContent = isEdu ? 'Live Bridge' : 'Live Bridge (Preview)';
  if ($('cat-head-title')) $('cat-head-title').textContent = isEdu ? 'Building Blocks' : 'Standard symbols';
  if ($('stage-card-title')) $('stage-card-title').textContent = isEdu ? '3D Hand & Face View' : 'Avatar renderer';
  if ($('comp-head-title')) $('comp-head-title').textContent = isEdu ? 'Try Customizing Hands & Face' : 'Compose a SignNote';

  document.querySelectorAll('.fg-lbl').forEach((sp) => {
    sp.textContent = isEdu ? sp.dataset.friendly : sp.dataset.short;
  });

  const labelPairs = [
    ['lbl-c-flexion', 'Finger Curl', 'Flexion'],
    ['lbl-c-signtype', 'One or Two Hands', 'Sign type'],
    ['lbl-c-location', 'Body Position', 'Location'],
    ['lbl-c-movement', 'Hand Path', 'Movement'],
    ['lbl-c-cc11', 'Motion Tempo', 'CC11 speed'],
    ['lbl-c-cc71', 'Motion Crispness', 'CC71 tension'],
    ['lbl-c-cc74', 'Path Curve', 'CC74 arc'],
    ['lbl-c-cc20', 'Eyebrow Raise', 'CC20 raise'],
    ['lbl-c-cc21', 'Eyebrow Furrow', 'CC21 furrow'],
    ['lbl-c-cc22', 'Head Turn', 'CC22 yaw'],
    ['lbl-c-cc23', 'Mouth Opening', 'CC23 mouth'],
  ];
  for (const [id, eduText, expText] of labelPairs) {
    if ($(id)) $(id).textContent = isEdu ? eduText : expText;
  }
  if ($('reset')) $('reset').textContent = isEdu ? 'Reset to Default' : 'Reset';

  tabsEl.querySelectorAll('.tab').forEach((t) => {
    const cat = t.dataset.cat;
    t.textContent = isEdu ? (CATEGORY_EDU_LABELS[cat] ?? cat) : cat;
  });

  populateAllSelects();
  renderList();
  if (activeSymbol) showSymbol(activeSymbol, currentCategory);

  if (persist) {
    try { sessionStorage.setItem('signmidi_ui_mode', uiMode); } catch {}
  }
  requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
}

if ($('ui-edu')) $('ui-edu').onclick = () => applyUiMode('education', true);
if ($('ui-exp')) $('ui-exp').onclick = () => applyUiMode('expert', true);
if ($('banner-to-edu')) $('banner-to-edu').onclick = () => applyUiMode('education', true);

document.querySelectorAll('[data-finger]').forEach((el) => (el.onchange = composerChanged));
for (const id of ['c-flexion', 'c-signtype', 'c-location', 'c-movement', 'c-cc11', 'c-cc71', 'c-cc74', 'c-cc20', 'c-cc21', 'c-cc22', 'c-cc23']) {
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
function formatSpeed(v) {
  return `${v.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')}×`;
}

function setPlaybackRate(next, persist = true) {
  const clamped = Math.max(0.20, Math.min(1.50, Math.round(Number(next) * 20) / 20 || 0.75));
  state.playbackRate = clamped;
  if ($('rate')) $('rate').value = String(clamped);
  if ($('rate-val')) $('rate-val').textContent = formatSpeed(clamped);
  document.querySelectorAll('.speed-pill[data-speed]').forEach((btn) => {
    btn.classList.toggle('active', Math.abs(Number(btn.dataset.speed) - clamped) < 0.026);
  });
  if (persist) {
    try { sessionStorage.setItem('signmidi_playback_rate', String(clamped)); } catch {}
  }
}

$('play').onclick = () => { state.playing = !state.playing; $('play').textContent = state.playing ? 'Pause' : 'Play'; };
if ($('rate')) {
  $('rate').oninput = (e) => setPlaybackRate(parseFloat(e.target.value), true);
  $('rate').onchange = (e) => setPlaybackRate(parseFloat(e.target.value), true);
}
document.querySelectorAll('.speed-pill[data-speed]').forEach((btn) => {
  btn.onclick = () => setPlaybackRate(parseFloat(btn.dataset.speed), true);
});
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (e.code === 'Space') {
    e.preventDefault();
    $('play').click();
  } else if (e.key === '[') {
    e.preventDefault();
    setPlaybackRate(state.playbackRate - 0.10, true);
  } else if (e.key === ']') {
    e.preventDefault();
    setPlaybackRate(state.playbackRate + 0.10, true);
  }
});
let closeUp = false;
$('view').onclick = () => {
  closeUp = !closeUp;
  $('view').textContent = closeUp ? 'Full body' : 'Hand close-up';
};

// ---------------------------------------------------------------------------
// Phoneme -> 2-bone analytical IK + calibrated handshape synthesizer
// ---------------------------------------------------------------------------
const FLEXION_SHAPE_CODE = ['5', 'X', 'B', 'C', 'S', 'R', 'K', '5'];
const FINGER_NAMES = [
  ['T', 'Thumb'],
  ['I', 'Index'],
  ['M', 'Middle'],
  ['R', 'Ring'],
  ['P', 'Pinky'],
];

function applyCalibratedHandshape(pose, side, mask, flexion) {
  const openMap = handshapeLocals(FLEXION_SHAPE_CODE[flexion] || '5', side);
  const closedMap = handshapeLocals('S', side);
  for (const [letter, fgName] of FINGER_NAMES) {
    const selected = (mask & FINGER_BITS[letter]) !== 0;
    const src = selected ? openMap : closedMap;
    for (let j = 1; j <= 3; j++) {
      const bName = `${side}Hand${fgName}${j}`;
      if (src[bName]) pose.setLocal(bName, src[bName]);
    }
  }
}

function movementDeltaMeters(move, t) {
  const s = Math.sin(t * 1.4), c = Math.cos(t * 1.4);
  switch (move) {
    case 0: return [0, 0, 0, 0];                                   // NONE
    case 1: return [0, 0, 0.09 * s, 0];                            // STRAIGHT forward/back
    case 2: return [0.05 * s, 0.06 * Math.abs(s), 0.07 * s, 0];    // CURVED arc
    case 3: return [0.055 * c, 0.055 * s, 0.02 * s, 0];            // CIRCLE
    case 4: return [0.055 * Math.sign(s) * Math.abs(s), 0, 0, 0];  // BACK_AND_FORTH
    case 5: return [0.05 * s, 0.04 * Math.sin(t * 2.8), 0.03 * c, 0]; // ZIGZAG
    case 6: return [0, 0, 0, 0.42 * s];                            // INTERNAL wrist twist
    default: return [0.03 * s, 0.03 * c, 0.03 * s, 0];
  }
}

export function applyPhonemePose(bone, time = nowSec) {
  const t = time * (0.45 + state.cc[11] / 180);
  const pose = restingPose();
  const base = LOCATION_ANCHORS[LOCATIONS[state.major_location]] ?? LOCATION_ANCHORS.NEUTRAL_SPACE;
  const [dx, dy, dz, twist] = movementDeltaMeters(state.movement_type, t);
  const arcNorm = ((state.cc[74] ?? 64) - 64) / 63;
  const arcBowY = arcNorm * 0.11 * Math.abs(Math.sin(t * 1.4));

  solveArm(pose, 'Right', {
    wrist: [base.wrist[0] + dx, base.wrist[1] + dy + arcBowY, base.wrist[2] + dz],
    palm: base.palm,
    fingers: base.fingers,
  });
  applyCalibratedHandshape(pose, 'Right', state.selected_fingers, state.flexion);

  const st = state.sign_type;
  if (st === 1 || st === 2 || st === 3) {
    const phaseT = st === 1 ? t + Math.PI / 1.4 : t;
    const [lx, ly, lz] = movementDeltaMeters(state.movement_type, phaseT);
    const leftArcY = arcNorm * 0.11 * Math.abs(Math.sin(phaseT * 1.4));
    solveArm(pose, 'Left', {
      wrist: [-base.wrist[0] - lx, base.wrist[1] + ly + leftArcY, base.wrist[2] + lz],
      palm: [-base.palm[0], base.palm[1], base.palm[2]],
      fingers: [-base.fingers[0], base.fingers[1], base.fingers[2]],
    });
    applyCalibratedHandshape(pose, 'Left', state.selected_fingers, state.flexion);
  } else if (st === 4 || state.major_location === 2 || state.major_location === 3) {
    solveArm(pose, 'Left', {
      wrist: [0.06, 1.24, 0.21],
      palm: [0.15, 0.85, -0.50],
      fingers: [-0.85, 0.15, 0.45],
    });
    applyCalibratedHandshape(pose, 'Left', 30, 2);
  }

  for (const [short, qArr] of pose.local.entries()) {
    const b = bone(short);
    if (b) b.quaternion.set(qArr[0], qArr[1], qArr[2], qArr[3]);
  }
  if (twist !== 0) {
    const rh = bone('RightHand');
    if (rh) rh.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), twist));
  }
}

// ---------------------------------------------------------------------------
// Boot & frame loop
// ---------------------------------------------------------------------------
async function boot() {
  const params = new URLSearchParams(location.search);
  if (params.has('ui')) {
    applyUiMode(params.get('ui'), true);
  } else {
    try {
      const savedUi = sessionStorage.getItem('signmidi_ui_mode');
      applyUiMode(savedUi === 'expert' ? 'expert' : 'education', false);
    } catch {
      applyUiMode('education', false);
    }
  }
  avatar = await createAvatar($('stage'), 0x4c9aff, 'load');
  if (params.has('speed')) {
    setPlaybackRate(parseFloat(params.get('speed')), true);
  } else {
    try {
      const savedSpeed = parseFloat(sessionStorage.getItem('signmidi_playback_rate'));
      setPlaybackRate(Number.isFinite(savedSpeed) ? savedSpeed : 0.75, false);
    } catch {
      setPlaybackRate(0.75, false);
    }
  }
  function clampInt(v, min, max, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
  }
  if (params.get('from') === 'examples') {
    state.mode = 'phoneme';
    state.gloss = null;
    state.asl_lex_code = params.get('label') || 'CUSTOM';
    state.source = 'phoneme synthesizer';
    if (params.has('mask')) state.selected_fingers = clampInt(params.get('mask'), 0, 31, state.selected_fingers);
    if (params.has('flex')) state.flexion = clampInt(params.get('flex'), 0, 7, state.flexion);
    if (params.has('type')) state.sign_type = clampInt(params.get('type'), 0, 4, state.sign_type);
    if (params.has('loc')) state.major_location = clampInt(params.get('loc'), 0, 5, state.major_location);
    if (params.has('move')) state.movement_type = clampInt(params.get('move'), 0, 7, state.movement_type);
    for (const cc of [11, 71, 74, 20, 21, 22, 23]) {
      if (params.has(`cc${cc}`)) state.cc[cc] = clampInt(params.get(`cc${cc}`), 0, 127, state.cc[cc]);
    }
    syncControlsFromState();
    const lbl = params.get('label') || 'WORKED';
    const isEdu = uiMode === 'education';
    $('mode').textContent = state.mode;
    $('gloss').textContent = lbl;
    $('source').textContent = 'worked example → phoneme tweak';
    $('sym-title').textContent = isEdu ? `Explore Sign Details · ${lbl}` : `Tweak Worked Example · ${lbl}`;
    $('sym-desc').textContent = isEdu
      ? `Inspecting the handshape and motion of "${lbl}". Try changing Finger Curl on the right (for example, Flat Together ↔ Closed Fist turns PLEASE into SORRY) or slow down the speed!`
      : `Loaded phonological parameters from "${lbl}". Try flipping Flexion (e.g. Flat ↔ Closed for PLEASE ↔ SORRY), CC71 Tension, or CC74 Arc to see how 1 byte alters performance!`;
    $('sym-chips').innerHTML = [
      `<span class="chip">mask=${state.selected_fingers}</span>`,
      `<span class="chip">flex=${state.flexion}</span>`,
      `<span class="chip">type=${state.sign_type}</span>`,
      `<span class="chip">loc=${state.major_location}</span>`,
      `<span class="chip">move=${state.movement_type}</span>`,
      `<span class="chip">CC71=${state.cc[71]} · CC74=${state.cc[74]}</span>`,
      `<span class="chip">CC20=${state.cc[20]} · CC21=${state.cc[21]}</span>`,
    ].join('');
    $('sym-json').textContent = JSON.stringify(currentScore(), null, 2);
  } else {
    const cat = CATALOG[params.get('cat')] ? params.get('cat') : 'Handshape';
    const idx = Number(params.get('sym'));
    const target = CATALOG[cat][Number.isInteger(idx) && CATALOG[cat][idx] ? idx : 0];
    const tab = [...tabsEl.querySelectorAll('.tab')].find((t) => t.dataset.cat === cat);
    if (tab) tab.click();
    target._el = listEl.children[CATALOG[cat].indexOf(target)];
    showSymbol(target, cat);
  }
  if (params.get('view') === 'hand') $('view').click();

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (state.playing) nowSec += dt * state.playbackRate;
    const expression = {
      browRaise: Math.max(0, (state.cc[20] - 64) / 63),
      browFurrow: Math.max(0, (state.cc[21] - 64) / 63),
      headYaw: ((state.cc[22] - 64) / 63) * 0.40,
      mouthOpen: state.cc[23] / 127,
    };
    $('cc11-val').textContent = String(state.cc[11]);
    if (state.mode === 'gloss' && glossClip?.clip) {
      const clip = glossClip.clip;
      const u = 0.08 + ((nowSec * (0.32 + state.cc[11] / 260)) % 0.82);
      avatar.setPose(clip, u * clip.duration, expression, now / 1000, state.cc[11], state.gloss, null, null, state.cc[71]);
    } else if (state.mode === 'phoneme') {
      avatar.setPose(null, 0, expression, now / 1000, state.cc[11], 'phoneme', (bone) => applyPhonemePose(bone, nowSec), null, state.cc[71]);
    } else {
      avatar.setPose(null, 0, expression, now / 1000, state.cc[11], null, null, null, state.cc[71]);
    }
    if (closeUp) {
      avatar.root.updateMatrixWorld(true);
      const hand = avatar.bone('RightHand');
      if (hand) {
        const p = hand.getWorldPosition(new THREE.Vector3());
        avatar.camera.fov = 28;
        avatar.camera.position.set(p.x, p.y + 0.05, p.z + 0.58);
        avatar.camera.lookAt(p.x, p.y + 0.01, p.z);
      }
    } else {
      avatar.camera.fov = 34;
      avatar.camera.position.set(0, 1.45, 2.06);
      avatar.camera.lookAt(0, 1.37, 0.04);
    }
    avatar.camera.updateProjectionMatrix();
    requestAnimationFrame(frame);
  }
  window.__signmidi = { avatar, get state() { return state; } };
  requestAnimationFrame(frame);
}

boot().catch((err) => { $('status').textContent = `Avatar load failed: ${err.message}`; });
