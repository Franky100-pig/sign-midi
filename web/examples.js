// Worked Examples Controller: connects 24 common ASL words & 7 complete sentences
// to the seamless Studio-Clay SkinnedMesh interpreter, 9-byte inspector, and A/B Studio.

import { encodeSMID, getClipForGloss, createAvatar, bakePhraseClip, coreStrokeState } from './core.js';
import { WORKED_WORDS, WORKED_SENTENCES, WORD_PROFILES } from './examples_catalog.js';

const $ = (id) => document.getElementById(id);

const SIGN_TYPE_LABELS = [
  'One-Handed (Dominant)',
  'Two-Handed Alternating',
  'Two-Handed Symmetrical',
  '2H Asymmetrical (Same Shape)',
  '2H Asymmetrical (Base + Active)',
];
const FLEXION_LABELS = [
  'Fully Open / Extended',
  'Bent / Hooked Knuckles',
  'Flat / Adducted Together',
  'Curved / Claw Arch',
  'Closed Fist / Pinched',
  'Crossed Digits',
  'Stacked Digits',
  'Other Flexion',
];
const LOCATION_LABELS = [
  'Head / Face / Forehead',
  'Trunk / Chest / Heart',
  'Non-Dominant Arm',
  'Non-Dominant Base Hand',
  'Neutral Space (Chest-Front)',
  'Other Anchor',
];
const MOVEMENT_LABELS = [
  'Static Postural Hold',
  'Straight Linear Stroke',
  'Curved Arc Sweep',
  'Circular Rub / Loop',
  'Back-and-Forth Oscillation',
  'Zigzag Path',
  'Internal Wrist / Finger Twist',
  'Other Trajectory',
];
const FINGER_DEFS = [
  { bit: 1, short: 'Thumb' },
  { bit: 2, short: 'Index' },
  { bit: 4, short: 'Mid' },
  { bit: 8, short: 'Ring' },
  { bit: 16, short: 'Pinky' },
];

let mode = 'words'; // 'words' | 'sentences'
let activeCategory = 'All';
let activeItem = WORKED_WORDS[0];
let inspectedNoteIdx = 0;
let nmfEnabled = true;
let playing = true;
let playbackRate = 0.85;

let avatar = null;
let phraseClip = null;
let phraseSegments = [];
let warpTables = new Map();
let totalTicks = 600;
let currentTick = 0;
let bakeGen = 0;

// Precompute exact binary .smid byte size for every catalog entry
for (const item of [...WORKED_WORDS, ...WORKED_SENTENCES]) {
  item.smidBytes = encodeSMID(item.score);
  item.byteLen = item.smidBytes.byteLength;
}

const CATEGORIES = ['All', ...new Set(WORKED_WORDS.map((w) => w.category))];

function sampleCC(score, ccNumber, tick, neutral = 64) {
  const pts = score.controls
    .filter((c) => c.cc_number === ccNumber)
    .sort((a, b) => a.tick - b.tick);
  if (!pts.length) return neutral;
  if (tick <= pts[0].tick) return pts[0].value;
  for (let i = 1; i < pts.length; i++) {
    if (tick <= pts[i].tick) {
      const span = pts[i].tick - pts[i - 1].tick || 1;
      const t = (tick - pts[i - 1].tick) / span;
      return pts[i - 1].value + (pts[i].value - pts[i - 1].value) * t;
    }
  }
  return pts[pts.length - 1].value;
}

function buildWarpTables(score) {
  warpTables = new Map();
  for (const note of score.notes) {
    const steps = 40;
    const cum = [0];
    for (let s = 1; s <= steps; s++) {
      const t = note.tick_on + (note.duration * s) / steps;
      const speed = 0.42 + Math.pow(sampleCC(score, 11, t) / 127, 1.2) * 1.25;
      cum.push(cum[s - 1] + speed);
    }
    const sum = cum[steps] || 1;
    warpTables.set(note, cum.map((v) => v / sum));
  }
}

function warpedPhase(note, p) {
  const table = warpTables.get(note);
  if (!table) return p;
  const target = Math.max(0, Math.min(1, p));
  let k = 0;
  while (k < table.length - 2 && table[k + 1] < target) k++;
  const a = table[k], b = table[k + 1] ?? 1;
  const frac = b > a ? (target - a) / (b - a) : 0;
  return Math.max(0, Math.min(1, (k + frac) / (table.length - 1)));
}

function formatNoteHex(note) {
  const chType = (((note.channel ?? 0) & 1) << 7) | (note.sign_type & 0x7f);
  const lid = note.lex_id & 0xffff;
  const ff = ((note.selected_fingers & 0x1f) << 3) | (note.flexion & 0x07);
  const loc = ((note.major_location & 0x07) << 5) | ((note.minor_location ?? 0) & 0x1f);
  const bytes = [
    chType,
    (lid >> 8) & 0xff,
    lid & 0xff,
    ff,
    loc,
    note.movement_type & 0xff,
    note.velocity & 0x7f,
    note.attack_pct & 0xff,
    note.hold_pct & 0xff,
  ];
  return bytes.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
}

function fingerSummaryText(mask) {
  if (mask === 31) return 'All 5 Digits (Thumb–Pinky)';
  if (mask === 30) return '4 Fingers (Index–Pinky)';
  if (mask === 0) return 'No Extended Digits (Fist)';
  const names = FINGER_DEFS.filter((f) => (mask & f.bit) !== 0).map((f) => f.short);
  return names.join(' + ');
}

function describeNMF(score, note) {
  const mid = note.tick_on + note.duration * 0.5;
  const end = note.tick_on + note.duration;
  const c20 = Math.round(Math.max(sampleCC(score, 20, mid), sampleCC(score, 20, end * 0.85)));
  const c21 = Math.round(Math.max(sampleCC(score, 21, mid), sampleCC(score, 21, end * 0.85)));
  const c22Min = Math.min(...score.controls.filter((c) => c.cc_number === 22 && c.tick >= note.tick_on && c.tick <= end).map((c) => c.value), 64);
  const c22Max = Math.max(...score.controls.filter((c) => c.cc_number === 22 && c.tick >= note.tick_on && c.tick <= end).map((c) => c.value), 64);
  const hasShake = (c22Max - c22Min) >= 20;

  let label = 'Neutral Relaxed Face';
  if (c21 >= 90 && hasShake) label = 'Wh-Question Furrow + Subtle Head Turn';
  else if (c21 >= 90) label = 'Wh-Question Brow Furrow (Grammatical Marker)';
  else if (c20 >= 95) label = 'Yes/No Question Brow Raise (Polar Marker)';
  else if (hasShake) label = 'Negation Side-to-Side Headshake (CC22)';
  else if (c21 >= 78) label = 'Apologetic / Concerned Brow Knit';
  else if (c20 >= 76) label = 'Warm / Friendly Brow Lift';

  return {
    label,
    code: `CC20=${c20} · CC21=${c21} · CC22=${hasShake ? `${c22Min}↔${c22Max}` : '64'}`,
    c20,
    c21,
    c22: hasShake ? c22Min : 64,
  };
}

function renderCatalog() {
  const pillsEl = $('cat-pills');
  const listEl = $('ex-list');

  if (mode === 'words') {
    pillsEl.style.display = 'flex';
    pillsEl.innerHTML = '';
    for (const cat of CATEGORIES) {
      const btn = document.createElement('button');
      btn.className = 'pill' + (cat === activeCategory ? ' active' : '');
      btn.textContent = cat;
      btn.onclick = () => {
        activeCategory = cat;
        renderCatalog();
      };
      pillsEl.appendChild(btn);
    }

    const filtered = activeCategory === 'All'
      ? WORKED_WORDS
      : WORKED_WORDS.filter((w) => w.category === activeCategory);
    $('lib-count').textContent = `${filtered.length} words`;
    listEl.innerHTML = '';

    for (const item of filtered) {
      const btn = document.createElement('button');
      btn.className = 'ex-item' + (item.id === activeItem.id ? ' active' : '');
      const pairHtml = item.pairBadge ? `<span class="pair-tag">${item.pairBadge}</span>` : '';
      btn.innerHTML = `
        <div class="ex-top">
          <span>${item.gloss}</span>
          <span style="font-weight:400;color:var(--muted);">— ${item.english}</span>
          <span class="ex-bytes">${item.byteLen} B</span>
        </div>
        <div class="ex-sub">
          <span>${item.zh}</span>
          ${pairHtml}
        </div>
      `;
      btn.onclick = () => selectExample(item);
      listEl.appendChild(btn);
    }
  } else {
    pillsEl.style.display = 'none';
    $('lib-count').textContent = `${WORKED_SENTENCES.length} sentences`;
    listEl.innerHTML = '';

    for (const item of WORKED_SENTENCES) {
      const btn = document.createElement('button');
      btn.className = 'ex-item' + (item.id === activeItem.id ? ' active' : '');
      btn.innerHTML = `
        <div class="ex-top">
          <span>${item.english}</span>
          <span class="ex-bytes">${item.byteLen} B</span>
        </div>
        <div class="ex-sub">
          <span style="font-family:ui-monospace,monospace;color:var(--blue);">${item.glossTitle}</span>
          <span class="pair-tag">${item.grammarTag}</span>
        </div>
        <div class="ex-sub"><span>${item.zh}</span></div>
      `;
      btn.onclick = () => selectExample(item);
      listEl.appendChild(btn);
    }
  }
}

function updateInspector(noteIdx) {
  const score = activeItem.score;
  const notes = score.notes;
  inspectedNoteIdx = Math.max(0, Math.min(notes.length - 1, noteIdx));
  const note = notes[inspectedNoteIdx];
  const lexMap = new Map(score.lexicon.map((e) => [e.lex_id, e]));
  const ent = lexMap.get(note.lex_id);
  const gloss = ent?.gloss ?? 'SIGN';
  const prof = WORD_PROFILES[gloss === 'IX-2' ? 'YOU' : gloss];

  $('inspected-tag').textContent = notes.length > 1
    ? `Word ${inspectedNoteIdx + 1}/${notes.length} · ${gloss}`
    : `Single Sign · ${ent?.asl_lex_code ?? ''}`;

  if (mode === 'words') {
    $('ins-title').textContent = `${activeItem.gloss} — ${activeItem.english}`;
    $('ins-zh').textContent = activeItem.zh;
    $('ins-choreo').textContent = activeItem.choreography;
    $('ins-insight').innerHTML = `<b>Why these bytes?</b> ${activeItem.insight}`;
  } else {
    $('ins-title').textContent = activeItem.english;
    $('ins-zh').textContent = activeItem.zh;
    const wordNote = prof ? `\n\n[Inspecting ${gloss}]: ${prof.choreography}` : '';
    $('ins-choreo').textContent = activeItem.choreography + wordNote;
    $('ins-insight').innerHTML = `<b>ASL Sentence Grammar:</b> ${activeItem.insight}`;
  }

  $('ins-hex').textContent = formatNoteHex(note);
  $('anat-handshape').textContent = `${fingerSummaryText(note.selected_fingers)} · ${FLEXION_LABELS[note.flexion]}`;
  $('anat-handshape-code').textContent = `mask = ${note.selected_fingers} (0b${note.selected_fingers.toString(2).padStart(5, '0')}) · flexion = ${note.flexion}`;

  const fViz = $('finger-viz');
  fViz.innerHTML = FINGER_DEFS.map((f) => {
    const on = (note.selected_fingers & f.bit) !== 0;
    return `<span class="f-pill ${on ? 'on' : ''}">${f.short}</span>`;
  }).join('');

  $('anat-signtype').textContent = SIGN_TYPE_LABELS[note.sign_type] ?? `Type ${note.sign_type}`;
  $('anat-signtype-code').textContent = `sign_type = ${note.sign_type}`;

  $('anat-location').textContent = LOCATION_LABELS[note.major_location] ?? `Loc ${note.major_location}`;
  $('anat-location-code').textContent = `major_location = ${note.major_location} · minor = ${note.minor_location ?? 0}`;

  $('anat-movement').textContent = MOVEMENT_LABELS[note.movement_type] ?? `Move ${note.movement_type}`;
  $('anat-movement-code').textContent = `movement_type = ${note.movement_type}`;

  $('anat-dynamics').textContent = note.velocity >= 85 ? 'Crisp / Emphatic Stroke' : note.velocity <= 68 ? 'Soft / Gentle Stroke' : 'Natural Conversational';
  $('anat-dynamics-code').textContent = `vel=${note.velocity} · atk=${note.attack_pct}% · hold=${note.hold_pct}%`;

  const nmf = describeNMF(score, note);
  $('anat-nmf').textContent = nmf.label;
  $('anat-nmf-code').textContent = nmf.code;

  renderTokenBar();
}

function renderTokenBar() {
  const bar = $('token-bar');
  const score = activeItem.score;
  const lexMap = new Map(score.lexicon.map((e) => [e.lex_id, e]));
  bar.innerHTML = `<span class="lbl">${score.notes.length > 1 ? 'Click word to inspect / jump:' : 'Active SignNote:'}</span>`;

  score.notes.forEach((n, idx) => {
    if (idx > 0) {
      const arr = document.createElement('span');
      arr.className = 'tok-arrow';
      arr.textContent = '→';
      bar.appendChild(arr);
    }
    const gloss = lexMap.get(n.lex_id)?.gloss ?? `N${idx}`;
    const btn = document.createElement('button');
    btn.className = 'tok-btn' + (idx === inspectedNoteIdx ? ' inspected' : '');
    btn.dataset.idx = String(idx);
    btn.textContent = gloss;
    btn.onclick = () => {
      currentTick = n.tick_on + 8;
      updateInspector(idx);
      renderMiniRoll();
    };
    bar.appendChild(btn);
  });
}

async function selectExample(item) {
  activeItem = item;
  inspectedNoteIdx = 0;
  currentTick = 0;
  playing = true;
  $('play').textContent = 'Pause';
  renderCatalog();

  const score = item.score;
  const maxNote = Math.max(420, ...score.notes.map((n) => n.tick_on + n.duration));
  const maxCC = Math.max(0, ...score.controls.map((c) => c.tick));
  totalTicks = Math.max(maxNote, maxCC) + 260;

  buildWarpTables(score);
  updateInspector(0);

  const durSec = totalTicks / score.ppqn;
  const estMp4Bytes = Math.round(durSec * 1_080_000); // ~1.08 MB/s 1080p H.264 clip
  const ratio = Math.round(estMp4Bytes / item.byteLen).toLocaleString();
  $('ov-ratio').textContent = `MP4 ~${(estMp4Bytes / 1e6).toFixed(1)} MB → .smid ${item.byteLen} B (${ratio}×)`;
  $('stage-heading').textContent = mode === 'words'
    ? `Common Word · ${item.category}`
    : `Worked Sentence · ${item.grammarTag}`;

  const gen = ++bakeGen;
  phraseClip = null;
  $('status').textContent = '';

  const lexMap = new Map(score.lexicon.map((e) => [e.lex_id, e]));
  const glosses = [...new Set(score.notes.map((n) => lexMap.get(n.lex_id)?.gloss).filter(Boolean))];
  const loaded = await Promise.all(glosses.map(async (g) => [g, await getClipForGloss(g)]));
  if (gen !== bakeGen) return;
  const clipMap = new Map(loaded);

  const sources = [...new Set(loaded.map(([, res]) => res?.source).filter(Boolean))];
  $('src-badge').textContent = sources.join(' + ');

  const notes = score.notes;
  phraseSegments = notes.map((n, i) => {
    const gloss = lexMap.get(n.lex_id)?.gloss ?? '—';
    const prev = notes[i - 1], next = notes[i + 1];
    const gapBefore = prev ? n.tick_on - (prev.tick_on + prev.duration) : Infinity;
    const gapAfter = next ? next.tick_on - (n.tick_on + n.duration) : Infinity;
    const res = clipMap.get(gloss);
    const isMocap = res?.source?.includes('mocap');
    return {
      clip: res?.clip ?? null,
      gloss,
      source: res?.source ?? 'template',
      note: n,
      startTick: n.tick_on,
      endTick: n.tick_on + n.duration,
      uStart: gapBefore < 240 ? 0.22 : (isMocap ? 0.10 : 0.04),
      uEnd: gapAfter < 240 ? 0.78 : (isMocap ? 0.90 : 0.96),
    };
  });

  phraseClip = bakePhraseClip(phraseSegments, {
    durationSec: totalTicks / score.ppqn,
    ppqn: score.ppqn,
    sampleRate: 60,
    phaseFn: (note, p) => warpedPhase(note, p),
    name: `worked-${item.id}`,
  });
  if (avatar?.studio?.trailLine) avatar.studio.updateTrail(true);
  renderMiniRoll();
}

