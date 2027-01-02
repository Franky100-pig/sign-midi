// Worked Examples Controller: connects 24 common ASL words & 7 complete sentences
// to the seamless Studio-Clay SkinnedMesh interpreter, 9-byte inspector, and A/B Studio.

import { encodeSMID, getClipForNote, createAvatar, bakePhraseClip, coreStrokeState } from './core.js';
import { WORKED_WORDS, WORKED_SENTENCES, WORD_PROFILES } from './examples_catalog.js';
import { compileSequenceText, SEQUENCE_PRESETS } from './sequence_parser.js';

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
const EDU_SIGN_TYPE_LABELS = [
  'One hand',
  'Two hands (take turns)',
  'Two hands (together)',
  'Two hands (same shape)',
  'Two hands (one base)',
];
const EDU_FLEXION_LABELS = [
  'Open',
  'Bent',
  'Flat together',
  'Curved',
  'Fist',
  'Crossed',
  'Stacked',
  'Other',
];
const EDU_LOCATION_LABELS = [
  'Head / Face',
  'Chest / Body',
  'Other arm',
  'Other hand',
  'Front space',
  'Other',
];
const EDU_MOVEMENT_LABELS = [
  'Hold still',
  'Straight line',
  'Curve',
  'Circle',
  'Back and forth',
  'Zigzag',
  'Twist',
  'Other',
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

function fingerSummaryText(mask, isEdu = false) {
  if (mask === 31) return isEdu ? 'All 5 fingers' : 'All 5 Digits (Thumb–Pinky)';
  if (mask === 30) return isEdu ? '4 fingers' : '4 Fingers (Index–Pinky)';
  if (mask === 0) return isEdu ? 'Fist' : 'No Extended Digits (Fist)';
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
  let eduLabel = 'Relaxed face';
  if (c21 >= 90 && hasShake) { label = 'Wh-Question Furrow + Subtle Head Turn'; eduLabel = 'Brows down + head turn'; }
  else if (c21 >= 90) { label = 'Wh-Question Brow Furrow (Grammatical Marker)'; eduLabel = 'Brows down (question)'; }
  else if (c20 >= 95) { label = 'Yes/No Question Brow Raise (Polar Marker)'; eduLabel = 'Brows up (question)'; }
  else if (hasShake) { label = 'Negation Side-to-Side Headshake (CC22)'; eduLabel = 'Head shake (no/not)'; }
  else if (c21 >= 78) { label = 'Apologetic / Concerned Brow Knit'; eduLabel = 'Sorry / worried face'; }
  else if (c20 >= 76) { label = 'Warm / Friendly Brow Lift'; eduLabel = 'Friendly smile'; }

  return {
    label,
    eduLabel,
    code: `CC20=${c20} · CC21=${c21} · CC22=${hasShake ? `${c22Min}↔${c22Max}` : '64'}`, 
    c20,
    c21,
    c22: hasShake ? c22Min : 64,
  };
}

let uiMode = 'education';

function renderCatalog() {
  const pillsEl = $('cat-pills');
  const listEl = $('ex-list');
  const listMode = mode === 'sentences' ? 'sentences' : 'words';

  if (listMode === 'words') {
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
      btn.className = 'ex-item' + (mode === 'words' && item.id === activeItem.id ? ' active' : '');
      const pairHtml = item.pairBadge ? `<span class="pair-tag">${item.pairBadge}</span>` : '';
      btn.innerHTML = `
        <div class="ex-top">
          <span>${item.gloss}</span>
          <span style="font-weight:400;color:var(--muted);">— ${item.english}</span>
          <span class="ex-bytes expert-only">${item.byteLen} B</span>
        </div>
        <div class="ex-sub">
          <span>${item.subtitle}</span>
          ${pairHtml}
        </div>
      `;
      btn.onclick = () => {
        mode = 'words';
        $('mode-words').classList.add('active');
        $('mode-sentences').classList.remove('active');
        selectExample(item);
      };
      listEl.appendChild(btn);
    }
  } else {
    pillsEl.style.display = 'none';
    $('lib-count').textContent = `${WORKED_SENTENCES.length} sentences`;
    listEl.innerHTML = '';

    for (const item of WORKED_SENTENCES) {
      const btn = document.createElement('button');
      btn.className = 'ex-item' + (mode === 'sentences' && item.id === activeItem.id ? ' active' : '');
      btn.innerHTML = `
        <div class="ex-top">
          <span>${item.english}</span>
          <span class="ex-bytes expert-only">${item.byteLen} B</span>
        </div>
        <div class="ex-sub">
          <span style="font-family:ui-monospace,monospace;color:var(--blue);">${item.glossTitle}</span>
          <span class="pair-tag expert-only">${item.grammarTag}</span>
        </div>
        <div class="ex-sub"><span>${item.subtitle}</span></div>
      `;
      btn.onclick = () => {
        mode = 'sentences';
        $('mode-sentences').classList.add('active');
        $('mode-words').classList.remove('active');
        selectExample(item);
      };
      listEl.appendChild(btn);
    }
  }
}

function updateInspector(noteIdx) {
  const isEdu = uiMode === 'education';
  const score = activeItem.score;
  const notes = score.notes;
  inspectedNoteIdx = Math.max(0, Math.min(notes.length - 1, noteIdx));
  const note = notes[inspectedNoteIdx];
  const lexMap = new Map(score.lexicon.map((e) => [e.lex_id, e]));
  const ent = lexMap.get(note.lex_id);
  const rawGloss = ent?.gloss ?? 'CUSTOM';
  const displayGloss = isEdu && rawGloss === 'IX-2' ? 'YOU' : rawGloss;
  const prof = WORD_PROFILES[rawGloss === 'IX-2' ? 'YOU' : rawGloss];

  $('inspected-tag').textContent = notes.length > 1
    ? `Word ${inspectedNoteIdx + 1} of ${notes.length} · ${displayGloss}`
    : isEdu
      ? displayGloss
      : `Single Sign · ${ent?.asl_lex_code ?? 'CUSTOM'}`;

  if (mode === 'words') {
    $('ins-title').textContent = `${activeItem.gloss} — ${activeItem.english}`;
    $('ins-sub').textContent = activeItem.subtitle;
    $('ins-choreo').textContent = activeItem.choreography;
    $('ins-insight').innerHTML = isEdu
      ? `<b>Learning Tip:</b> ${activeItem.eduTip || activeItem.insight}`
      : `<b>Why these bytes?</b> ${activeItem.insight}`;
  } else {
    $('ins-title').textContent = activeItem.english;
    $('ins-sub').textContent = activeItem.subtitle;
    const wordNote = prof ? `\n\nStep ${inspectedNoteIdx + 1} (${displayGloss}): ${prof.choreography}` : '';
    $('ins-choreo').textContent = activeItem.choreography + wordNote;
    $('ins-insight').innerHTML = isEdu
      ? `<b>Learning Tip:</b> ${activeItem.eduTip || prof?.eduTip || activeItem.insight}`
      : `<b>ASL Sequence Grammar:</b> ${activeItem.insight}`;
  }

  $('ins-hex').textContent = formatNoteHex(note);
  $('anat-handshape').textContent = `${fingerSummaryText(note.selected_fingers, isEdu)} · ${(isEdu ? EDU_FLEXION_LABELS : FLEXION_LABELS)[note.flexion]}`;
  $('anat-handshape-code').textContent = `mask = ${note.selected_fingers} (0b${note.selected_fingers.toString(2).padStart(5, '0')}) · flexion = ${note.flexion}`;

  const fViz = $('finger-viz');
  fViz.innerHTML = FINGER_DEFS.map((f) => {
    const on = (note.selected_fingers & f.bit) !== 0;
    return `<span class="f-pill ${on ? 'on' : ''}">${f.short}</span>`;
  }).join('');

  $('anat-signtype').textContent = (isEdu ? EDU_SIGN_TYPE_LABELS : SIGN_TYPE_LABELS)[note.sign_type] ?? `Type ${note.sign_type}`;
  $('anat-signtype-code').textContent = `sign_type = ${note.sign_type}`;

  $('anat-location').textContent = (isEdu ? EDU_LOCATION_LABELS : LOCATION_LABELS)[note.major_location] ?? `Loc ${note.major_location}`;
  $('anat-location-code').textContent = `major_location = ${note.major_location} · minor = ${note.minor_location ?? 0}`;

  $('anat-movement').textContent = (isEdu ? EDU_MOVEMENT_LABELS : MOVEMENT_LABELS)[note.movement_type] ?? `Move ${note.movement_type}`;
  $('anat-movement-code').textContent = `movement_type = ${note.movement_type}`;

  const midTick = note.tick_on + note.duration * 0.45;
  const noteCC71 = Math.round(sampleCC(score, 71, midTick, 64));
  const noteCC74 = Math.round(sampleCC(score, 74, midTick, 64));
  const arcDesc = noteCC74 >= 80 ? 'Curve up' : noteCC74 <= 48 ? 'Curve down' : 'Straight';
  const tensDesc = noteCC71 >= 88 ? 'Sharp' : noteCC71 <= 46 ? 'Soft' : 'Normal';
  $('anat-dynamics').textContent = `${tensDesc} · ${arcDesc}`;
  $('anat-dynamics-code').textContent = `vel=${note.velocity} · CC71=${noteCC71} · CC74=${noteCC74}`;

  const nmf = describeNMF(score, note);
  $('anat-nmf').textContent = isEdu ? nmf.eduLabel : nmf.label;
  $('anat-nmf-code').textContent = nmf.code;

  renderTokenBar();
}

function renderTokenBar() {
  const isEdu = uiMode === 'education';
  const bar = $('token-bar');
  const score = activeItem.score;
  const lexMap = new Map(score.lexicon.map((e) => [e.lex_id, e]));
  bar.innerHTML = `<span class="lbl">${score.notes.length > 1 ? 'Tap a word:' : (isEdu ? 'Sign:' : 'Active SignNote:')}</span>`;

  score.notes.forEach((n, idx) => {
    if (idx > 0) {
      const arr = document.createElement('span');
      arr.className = 'tok-arrow';
      arr.textContent = '→';
      bar.appendChild(arr);
    }
    const rawGloss = lexMap.get(n.lex_id)?.gloss ?? `Step ${idx + 1}`;
    const btn = document.createElement('button');
    btn.className = 'tok-btn' + (idx === inspectedNoteIdx ? ' inspected' : '');
    btn.dataset.idx = String(idx);
    btn.textContent = isEdu && rawGloss === 'IX-2' ? 'YOU' : rawGloss;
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
    : mode === 'custom'
      ? `Custom Sequence · ${item.glossTitle}`
      : `Worked Sentence · ${item.grammarTag}`;

  const gen = ++bakeGen;
  phraseClip = null;
  $('status').textContent = '';

  const lexMap = new Map(score.lexicon.map((e) => [e.lex_id, e]));
  const notes = score.notes;
  const loaded = await Promise.all(notes.map((n) => getClipForNote(n, lexMap.get(n.lex_id)?.gloss)));
  if (gen !== bakeGen) return;

  const sources = [...new Set(loaded.map((res) => res?.source).filter(Boolean))];
  $('src-badge').textContent = sources.join(' + ');

  phraseSegments = notes.map((n, i) => {
    const gloss = lexMap.get(n.lex_id)?.gloss ?? 'CUSTOM';
    const prev = notes[i - 1], next = notes[i + 1];
    const gapBefore = prev ? n.tick_on - (prev.tick_on + prev.duration) : Infinity;
    const gapAfter = next ? next.tick_on - (n.tick_on + n.duration) : Infinity;
    const res = loaded[i];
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
    arcFn: (_, tick) => sampleCC(score, 74, tick, 64),
    name: `worked-${item.id}`,
  });
  if (avatar?.studio?.trailLine) avatar.studio.updateTrail(true);
  renderMiniRoll();
}

function renderMiniRoll() {
  if (uiMode === 'education') return;
  const canvas = $('mini-roll');
  if (!canvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(200, canvas.clientWidth || 620);
  const h = Math.max(96, canvas.clientHeight || 126);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  ctx.fillStyle = '#121822';
  ctx.fillRect(0, 0, w, h);

  const score = activeItem.score;
  const padL = 56, gw = Math.max(60, w - padL - 12);
  const xOf = (t) => padL + (t / totalTicks) * gw;

  const lanes = [
    { y: 18, h: 36, label: 'CH0' },
    { y: 56, h: 32, label: 'CH2 CC' },
    { y: 90, h: 32, label: 'CH3 NMF' },
  ];
  for (const l of lanes) {
    ctx.fillStyle = '#161e2b';
    ctx.fillRect(padL, l.y, gw, l.h);
    ctx.strokeStyle = '#253044';
    ctx.lineWidth = 0.6;
    ctx.beginPath(); ctx.moveTo(0, l.y); ctx.lineTo(w, l.y); ctx.stroke();
    ctx.fillStyle = '#6d7d96';
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillText(l.label, 8, l.y + 13);
  }

  for (let t = 0; t <= totalTicks; t += 240) {
    const x = xOf(t);
    ctx.strokeStyle = '#1f293a';
    ctx.beginPath(); ctx.moveTo(x, 18); ctx.lineTo(x, h); ctx.stroke();
    ctx.fillStyle = '#5c6b82';
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillText((t / score.ppqn).toFixed(1) + 's', x + 3, 12);
  }

  const lexMap = new Map(score.lexicon.map((e) => [e.lex_id, e]));
  score.notes.forEach((n, idx) => {
    const x = xOf(n.tick_on);
    const nw = Math.max(4, xOf(n.tick_on + n.duration) - x);
    const active = currentTick >= n.tick_on && currentTick <= n.tick_on + n.duration;
    ctx.fillStyle = active ? '#3d84e6' : '#2b62b2';
    ctx.beginPath(); ctx.roundRect(x, 22, nw - 2, 28, 5); ctx.fill();
    if (idx === inspectedNoteIdx) {
      ctx.strokeStyle = '#ff9d4c';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.fillStyle = '#eef4fc';
    ctx.font = '600 11px sans-serif';
    const g = lexMap.get(n.lex_id)?.gloss ?? '';
    if (nw > 32) ctx.fillText(g, x + 7, 40);
  });

  const drawCurve = (cc, color, yBottom, chHeight) => {
    const pts = score.controls.filter((c) => c.cc_number === cc).sort((a, b) => a.tick - b.tick);
    if (pts.length < 2) return;
    const isCH2 = cc === 11 || cc === 71 || cc === 74;
    ctx.strokeStyle = nmfEnabled || isCH2 ? color : '#3c4658';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    pts.forEach((c, i) => {
      const x = xOf(c.tick);
      const y = yBottom - (c.value / 127) * chHeight;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();
  };
  drawCurve(11, '#3fd0c9', 86, 28);
  drawCurve(71, '#ffd166', 86, 28);
  drawCurve(74, '#7be495', 86, 28);
  drawCurve(20, '#5ad1ff', 120, 28);
  drawCurve(21, '#b088ff', 120, 28);
  drawCurve(22, '#ff9d4c', 120, 28);

  const px = xOf(currentTick);
  ctx.strokeStyle = '#ff9d4c';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(px, 16); ctx.lineTo(px, h); ctx.stroke();
}

// UI Bindings
$('mode-words').onclick = () => {
  mode = 'words';
  $('mode-words').classList.add('active');
  $('mode-sentences').classList.remove('active');
  selectExample(WORKED_WORDS[0]);
};
$('mode-sentences').onclick = () => {
  mode = 'sentences';
  $('mode-sentences').classList.add('active');
  $('mode-words').classList.remove('active');
  selectExample(WORKED_SENTENCES[0]);
};

function formatSpeed(v) {
  return `${v.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')}×`;
}

function setPlaybackRate(next, persist = true) {
  const clamped = Math.max(0.20, Math.min(1.50, Math.round(Number(next) * 20) / 20 || 0.75));
  playbackRate = clamped;
  if ($('rate')) $('rate').value = String(clamped);
  if ($('rate-val')) $('rate-val').textContent = formatSpeed(clamped);
  document.querySelectorAll('.speed-pill[data-speed]').forEach((btn) => {
    btn.classList.toggle('active', Math.abs(Number(btn.dataset.speed) - clamped) < 0.026);
  });
  if (persist) {
    try { sessionStorage.setItem('signmidi_playback_rate', String(clamped)); } catch {}
  }
}

function stepBySeconds(deltaSec) {
  const score = activeItem?.score;
  if (!score || totalTicks <= 0) return;
  playing = false;
  $('play').textContent = 'Play';
  const deltaTicks = deltaSec * score.ppqn;
  currentTick = ((currentTick + deltaTicks) % totalTicks + totalTicks) % totalTicks;
  if (avatar?.studio?.trailLine && Math.abs(deltaSec) > 0.2) avatar.studio.updateTrail(true);
  renderMiniRoll();
}

$('play').onclick = () => {
  playing = !playing;
  $('play').textContent = playing ? 'Pause' : 'Play';
};
$('replay').onclick = () => {
  currentTick = 0;
  playing = true;
  $('play').textContent = 'Pause';
  if (avatar?.studio?.trailLine) avatar.studio.updateTrail(true);
};
if ($('step-back')) $('step-back').onclick = () => stepBySeconds(-0.08);
if ($('step-fwd')) $('step-fwd').onclick = () => stepBySeconds(0.08);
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
    setPlaybackRate(playbackRate - 0.10, true);
  } else if (e.key === ']') {
    e.preventDefault();
    setPlaybackRate(playbackRate + 0.10, true);
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    stepBySeconds(-0.08);
  } else if (e.key === 'ArrowRight') {
    e.preventDefault();
    stepBySeconds(0.08);
  }
});
function syncNmfButtonText() {
  if (!$('toggle-nmf')) return;
  if (uiMode === 'education') {
    $('toggle-nmf').textContent = nmfEnabled ? 'Face: ON' : 'Face: OFF';
  } else {
    $('toggle-nmf').textContent = nmfEnabled ? 'CH3 Facial NMF: ON' : 'CH3 Facial NMF: FLAT';
  }
  $('toggle-nmf').classList.toggle('off', !nmfEnabled);
}

function applyUiMode(nextMode, persist = true) {
  uiMode = nextMode === 'expert' ? 'expert' : 'education';
  const isEdu = uiMode === 'education';
  document.body.dataset.ui = uiMode;
  $('ui-edu')?.classList.toggle('active', isEdu);
  $('ui-exp')?.classList.toggle('exp-active', !isEdu);

  if ($('hdr-title')) $('hdr-title').textContent = isEdu ? 'Learn Examples' : 'Worked Examples';
  if ($('nav-studio')) $('nav-studio').textContent = isEdu ? 'Studio' : 'Studio (A/B + Piano Roll)';
  if ($('nav-examples')) $('nav-examples').textContent = isEdu ? 'Learn Examples' : 'Worked Examples';
  if ($('nav-symbols')) $('nav-symbols').textContent = isEdu ? 'Hand Explorer' : 'Symbol Lab';
  if ($('nav-bridge')) $('nav-bridge').textContent = isEdu ? 'Live Bridge' : 'Live Bridge (Preview)';
  if ($('lib-title')) $('lib-title').textContent = isEdu ? 'Words & Sentences' : 'Curated ASL Library';
  if ($('mode-words')) $('mode-words').textContent = isEdu ? `Words (${WORKED_WORDS.length})` : `Common Words (${WORKED_WORDS.length})`;
  if ($('mode-sentences')) $('mode-sentences').textContent = isEdu ? `Sentences (${WORKED_SENTENCES.length})` : `Worked Sentences (${WORKED_SENTENCES.length})`;
  if ($('seq-run')) $('seq-run').textContent = isEdu ? 'Play' : 'Compile & Play';
  if ($('seq-input')) {
    $('seq-input').placeholder = isEdu
      ? 'e.g. HELLO -> NICE -> MEET -> YOU   or   PLEASE -> AGAIN'
      : 'e.g. HELLO [warm] -> NICE -> MEET -> YOU   or   {1H imrp:flat @TRUNK >circle}';
  }
  if ($('ins-head-title')) $('ins-head-title').textContent = isEdu ? 'How to Sign' : 'Meaning ↔ SignMIDI Byte Anatomy';
  if ($('lbl-handshape')) $('lbl-handshape').textContent = isEdu ? 'Fingers' : 'Selected Fingers (5-Bit Mask) & Flexion';
  if ($('lbl-signtype')) $('lbl-signtype').textContent = isEdu ? 'Hands' : 'Hand Coordination';
  if ($('lbl-location')) $('lbl-location').textContent = isEdu ? 'Place' : 'Body Anchor Location';
  if ($('lbl-movement')) $('lbl-movement').textContent = isEdu ? 'Move' : 'Wrist Path Trajectory';
  if ($('lbl-dynamics')) $('lbl-dynamics').textContent = isEdu ? 'Feel' : 'CH2 Kinematics Groove';
  if ($('lbl-nmf')) $('lbl-nmf').textContent = isEdu ? 'Face' : 'CH3 Non-Manual Facial Grammar (Brows / Head / Mouth)';
  if ($('open-lab')) $('open-lab').textContent = isEdu ? 'See Hand Close →' : 'Tweak Note in Symbol Lab →';
  if ($('open-studio')) $('open-studio').textContent = isEdu ? 'Open in Studio →' : 'Compare Linear vs. Expressive in A/B Studio →';

  syncNmfButtonText();
  document.querySelectorAll('details[data-edu-fold]').forEach((d) => { d.open = !isEdu; });
  if (activeItem?.score) updateInspector(inspectedNoteIdx);
  if (persist) {
    try { sessionStorage.setItem('signmidi_ui_mode', uiMode); } catch {}
  }
  requestAnimationFrame(() => {
    window.dispatchEvent(new Event('resize'));
    if (activeItem?.score) renderMiniRoll();
  });
}

if ($('ui-edu')) $('ui-edu').onclick = () => applyUiMode('education', true);
if ($('ui-exp')) $('ui-exp').onclick = () => applyUiMode('expert', true);
if ($('banner-to-edu')) $('banner-to-edu').onclick = () => applyUiMode('education', true);

$('toggle-nmf').onclick = () => {
  nmfEnabled = !nmfEnabled;
  syncNmfButtonText();
  renderMiniRoll();
};
$('scrub').oninput = (e) => {
  currentTick = (parseFloat(e.target.value) / 1000) * totalTicks;
  renderMiniRoll();
};

const rollCanvas = $('mini-roll');
let dragging = false;
const scrubToMouse = (e) => {
  const r = rollCanvas.getBoundingClientRect();
  const padL = 56;
  const u = Math.max(0, Math.min(1, (e.clientX - r.left - padL) / Math.max(1, r.width - padL - 12)));
  currentTick = u * totalTicks;
  renderMiniRoll();
};
rollCanvas.addEventListener('pointerdown', (e) => { dragging = true; scrubToMouse(e); });
window.addEventListener('pointermove', (e) => { if (dragging) scrubToMouse(e); });
window.addEventListener('pointerup', () => { dragging = false; });

// Cross-page handoffs & downloads
$('open-studio').onclick = () => {
  try {
    sessionStorage.setItem('signmidi_transfer_score', JSON.stringify({
      title: mode === 'words' ? `${activeItem.gloss} (${activeItem.english})` : activeItem.english,
      score: activeItem.score,
      byteLen: activeItem.byteLen,
    }));
  } catch {}
  location.href = `./index.html?from=examples&id=${encodeURIComponent(activeItem.id)}&speed=${encodeURIComponent(playbackRate)}&ui=${encodeURIComponent(uiMode)}`;
};

$('open-lab').onclick = () => {
  const score = activeItem.score;
  const note = score.notes[inspectedNoteIdx] ?? score.notes[0];
  const lexMap = new Map(score.lexicon.map((e) => [e.lex_id, e]));
  const gloss = lexMap.get(note.lex_id)?.gloss ?? 'CUSTOM';
  const mid = note.tick_on + note.duration * 0.5;
  const q = new URLSearchParams({
    from: 'examples',
    label: gloss,
    ui: uiMode,
    speed: String(playbackRate),
    mask: String(note.selected_fingers),
    flex: String(note.flexion),
    type: String(note.sign_type),
    loc: String(note.major_location),
    move: String(note.movement_type),
    cc11: String(Math.round(sampleCC(score, 11, mid, 84))),
    cc71: String(Math.round(sampleCC(score, 71, mid, 64))),
    cc74: String(Math.round(sampleCC(score, 74, mid, 64))),
    cc20: String(Math.round(sampleCC(score, 20, mid, 64))),
    cc21: String(Math.round(sampleCC(score, 21, mid, 64))),
    cc22: String(Math.round(sampleCC(score, 22, mid, 64))),
    cc23: String(Math.round(sampleCC(score, 23, mid, 0))),
  });
  if (uiMode === 'education') q.set('view', 'hand');
  location.href = `./symbols.html?${q.toString()}`;
};

$('dl-smid').onclick = () => {
  const blob = new Blob([activeItem.smidBytes], { type: 'application/octet-stream' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${activeItem.id}.smid`;
  a.click();
  URL.revokeObjectURL(a.href);
};

$('dl-json').onclick = () => {
  const blob = new Blob([JSON.stringify(activeItem.score, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${activeItem.id}.smid.json`;
  a.click();
  URL.revokeObjectURL(a.href);
};

const seqInputEl = $('seq-input');
const seqFeedbackEl = $('seq-feedback');
const seqPresetsEl = $('seq-presets');

async function runCustomSequence(text) {
  if (!seqInputEl || !seqFeedbackEl) return;
  try {
    const compiled = compileSequenceText(text);
    seqInputEl.classList.remove('invalid');
    seqFeedbackEl.className = 'seq-feedback ok';
    seqFeedbackEl.textContent = uiMode === 'education'
      ? `Playing ${compiled.steps.length} ${compiled.steps.length === 1 ? 'sign' : 'signs'}: ${compiled.glossTitle}`
      : `Compiled ${compiled.steps.length} ${compiled.steps.length === 1 ? 'action' : 'actions'} (${compiled.glossTitle}) → ${compiled.byteLen} B .smid`;
    mode = 'custom';
    $('mode-words').classList.remove('active');
    $('mode-sentences').classList.remove('active');
    await selectExample(compiled);
  } catch (err) {
    seqInputEl.classList.add('invalid');
    seqFeedbackEl.className = 'seq-feedback err';
    seqFeedbackEl.textContent = err.message;
  }
}

if (seqPresetsEl) {
  for (const p of SEQUENCE_PRESETS) {
    const chip = document.createElement('button');
    chip.className = 'seq-chip' + (p.expertOnly ? ' expert-only' : '');
    chip.type = 'button';
    chip.textContent = p.label;
    chip.title = p.text;
    chip.onclick = () => {
      seqInputEl.value = p.text;
      runCustomSequence(p.text);
    };
    seqPresetsEl.appendChild(chip);
  }
}
if ($('seq-run')) {
  $('seq-run').onclick = () => runCustomSequence(seqInputEl.value);
}
if (seqInputEl) {
  seqInputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runCustomSequence(seqInputEl.value);
    }
  });
}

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
  avatar = await createAvatar($('stage'), 0xff9d4c, 'load', { showTrail: true });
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
  if (params.has('seq')) {
    seqInputEl.value = params.get('seq');
    await runCustomSequence(params.get('seq'));
  } else if (params.get('mode') === 'sentences') {
    mode = 'sentences';
    $('mode-sentences').classList.add('active');
    $('mode-words').classList.remove('active');
    const found = WORKED_SENTENCES.find((s) => s.id === params.get('id')) ?? WORKED_SENTENCES[0];
    await selectExample(found);
  } else {
    const found = WORKED_WORDS.find((w) => w.id === params.get('id') || w.gloss === params.get('gloss')) ?? WORKED_WORDS[0];
    await selectExample(found);
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const score = activeItem.score;

    if (playing && score) {
      currentTick += dt * score.ppqn * playbackRate;
      if (currentTick > totalTicks) {
        currentTick -= totalTicks;
        if (avatar?.studio?.trailLine) avatar.studio.updateTrail(true);
      }
    }

    const cc11 = sampleCC(score, 11, currentTick);
    const cc71 = nmfEnabled ? sampleCC(score, 71, currentTick, 64) : 64;
    const expression = nmfEnabled
      ? {
          browRaise: Math.max(0, (sampleCC(score, 20, currentTick) - 64) / 63),
          browFurrow: Math.max(0, (sampleCC(score, 21, currentTick) - 64) / 63),
          headYaw: ((sampleCC(score, 22, currentTick) - 64) / 63) * 0.40,
          mouthOpen: sampleCC(score, 23, currentTick, 0) / 127,
        }
      : { browRaise: 0, browFurrow: 0, headYaw: 0, mouthOpen: 0 };

    const activeSeg = phraseSegments.find((s) => currentTick >= s.startTick && currentTick <= s.endTick) ?? null;
    const strokeInfo = coreStrokeState(activeSeg, currentTick, (n, p) => warpedPhase(n, p));
    if (phraseClip) {
      avatar.setPose(phraseClip, currentTick / score.ppqn, expression, now / 1000, cc11, activeItem.id, null, strokeInfo, cc71);
    } else {
      avatar.setPose(null, 0, expression, now / 1000, cc11, null, null, { active: false }, cc71);
    }

    // Highlight active word in token strip & overlay
    const activeIdx = score.notes.findIndex((n) => currentTick >= n.tick_on && currentTick <= n.tick_on + n.duration);
    $('token-bar').querySelectorAll('.tok-btn').forEach((btn) => {
      btn.classList.toggle('signing', Number(btn.dataset.idx) === activeIdx);
    });

    if (mode === 'words') {
      $('ov-gloss').textContent = activeItem.gloss;
      $('ov-meaning').textContent = `${activeItem.english} · ${activeItem.subtitle}`;
    } else {
      const seg = phraseSegments[activeIdx >= 0 ? activeIdx : 0];
      $('ov-gloss').textContent = seg ? seg.gloss : '—';
      $('ov-meaning').textContent = `${activeItem.english} · ${activeItem.subtitle}`;
    }

    $('scrub').value = String(Math.round((currentTick / totalTicks) * 1000));
    $('clock').textContent = `${(currentTick / score.ppqn).toFixed(2)} / ${(totalTicks / score.ppqn).toFixed(2)} s`;
    renderMiniRoll();

    requestAnimationFrame(frame);
  }
  window.__signmidi_examples = { avatar, WORKED_WORDS, WORKED_SENTENCES, selectExample, runCustomSequence };
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  $('status').textContent = `Worked Examples failed to load: ${err.message}`;
});
