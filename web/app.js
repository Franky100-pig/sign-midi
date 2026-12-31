import { THREE, MOCAP, encodeSMID, parseSMID, getClipForNote, createAvatar, bakePhraseClip, coreStrokeState } from './core.js';
import { compileSequenceText, SEQUENCE_PRESETS } from './sequence_parser.js';
import { translateEnglishToASL } from './english_to_asl.js';

const $ = (id) => document.getElementById(id);

let score = null;
let totalTicks = 1200;
let currentTick = 0;
let playing = true;
let playbackRate = 0.75;
let userLockedSpeed = false;
let baseControls = [];
let hasIntrinsicQuestion = false;
let questionMode = true;
let lastFrame = performance.now();
let warpTables = new Map();
let phraseA = null;
let phraseB = null;
let phraseSegments = [];
let phraseInfo = new Map();
let bakeGeneration = 0;

function normalizeAndValidateScore(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.notes) || raw.notes.length === 0) {
    throw new Error('Invalid SignScore: must contain at least one SignNote in "notes".');
  }
  const ppqn = Math.max(24, Math.min(9600, Math.round(Number(raw.ppqn)) || 480));
  const lexicon = Array.isArray(raw.lexicon) ? raw.lexicon : [];
  const notes = raw.notes.map((n) => ({
    ...n,
    tick_on: Math.max(0, Math.round(Number(n.tick_on) || 0)),
    duration: Math.max(1, Math.round(Number(n.duration) || 240)),
    channel: (Number(n.channel) || 0) & 1,
    lex_id: Math.max(0, Math.round(Number(n.lex_id) || 0)),
    sign_type: Math.max(0, Math.min(4, Math.round(Number(n.sign_type) || 0))),
    selected_fingers: Math.max(0, Math.min(31, Math.round(Number(n.selected_fingers) ?? 2))),
    flexion: Math.max(0, Math.min(7, Math.round(Number(n.flexion) || 0))),
    major_location: Math.max(0, Math.min(5, Math.round(Number(n.major_location) ?? 4))),
    minor_location: Math.max(0, Math.min(31, Math.round(Number(n.minor_location) || 0))),
    movement_type: Math.max(0, Math.min(7, Math.round(Number(n.movement_type) ?? 1))),
    velocity: Math.max(1, Math.min(127, Math.round(Number(n.velocity) ?? 64))),
    attack_pct: Math.max(0, Math.min(100, Math.round(Number(n.attack_pct) ?? 30))),
    hold_pct: Math.max(0, Math.min(100, Math.round(Number(n.hold_pct) ?? 24))),
  }));
  const controls = (Array.isArray(raw.controls) ? raw.controls : []).map((c) => ({
    tick: Math.max(0, Math.round(Number(c.tick) || 0)),
    cc_number: Math.max(0, Math.min(127, Math.round(Number(c.cc_number) || 0))),
    value: Math.max(0, Math.min(127, Math.round(Number(c.value) ?? 64))),
  }));
  return { ...raw, format_version: 1, language: raw.language || 'ASL', ppqn, lexicon, notes, controls };
}

function setScore(next, byteSize = null) {
  score = normalizeAndValidateScore(next);
  const maxNote = Math.max(480, ...score.notes.map((n) => n.tick_on + n.duration));
  const maxCC = Math.max(0, ...score.controls.map((c) => c.tick));
  totalTicks = Math.max(maxNote, maxCC) + 200;
  currentTick = 0;
  baseControls = score.controls.map((c) => ({ ...c }));
  hasIntrinsicQuestion = baseControls.some((c) => (c.cc_number === 20 || c.cc_number === 21) && c.value >= 88);
  questionMode = hasIntrinsicQuestion;
  $('score-info').textContent = `${score.notes.length} notes · ${score.controls.length} CC events · ${score.ppqn} ppqn`;
  const computedSize = byteSize ?? encodeSMID(score).byteLength;
  $('smid-size').textContent = `${computedSize} B`;
  buildWarpTables();
  renderRoll();
  rebuildPhrase();
}

// Preload every clip once and bake ONE continuous legato timeline per viewport.
// Interior words are trimmed ([0.22, 0.78]); outer notes skip the StudioGalt
// frame-0 calibration T-pose ([0.10, 0.90]). Inter-note gaps are SLERP bridged
// so the hands stay in signing space instead of dropping to the sides.
async function rebuildPhrase() {
  const gen = ++bakeGeneration;
  if (!score) return;
  phraseA = phraseB = null;
  const notes = score.notes.filter((n) => n.channel === 0).sort((a, b) => a.tick_on - b.tick_on);
  if (!notes.length) return;
  $('status').textContent = 'Compiling continuous phrase…';
  const lex = new Map(score.lexicon.map((e) => [e.lex_id, e]));
  const loaded = await Promise.all(notes.map((n) => getClipForNote(n, lex.get(n.lex_id)?.gloss)));
  if (gen !== bakeGeneration) return;
  const segments = notes.map((n, i) => {
    const gloss = lex.get(n.lex_id)?.gloss ?? 'CUSTOM';
    const res = loaded[i];
    const prev = notes[i - 1], next = notes[i + 1];
    const gapBefore = prev ? n.tick_on - (prev.tick_on + prev.duration) : Infinity;
    const gapAfter = next ? next.tick_on - (n.tick_on + n.duration) : Infinity;
    const isMocap = res?.source?.includes('mocap');
    return {
      clip: res?.clip ?? null,
      gloss,
      source: res?.source ?? 'idle',
      note: n,
      startTick: n.tick_on,
      endTick: n.tick_on + n.duration,
      uStart: gapBefore < 240 ? 0.22 : (isMocap ? 0.10 : 0.04),
      uEnd: gapAfter < 240 ? 0.78 : (isMocap ? 0.90 : 0.96),
    };
  });
  phraseSegments = segments;
  phraseInfo = new Map(segments.map((s) => [s.note, s]));
  renderPhraseMap();
  const opts = { durationSec: totalTicks / score.ppqn, ppqn: score.ppqn, sampleRate: 60 };
  phraseA = bakePhraseClip(segments, { ...opts, phaseFn: (_, p) => p, name: 'phrase-linear' });
  phraseB = bakePhraseClip(segments, {
    ...opts,
    phaseFn: (note, p) => warpedPhase(note, p),
    arcFn: (_, tick) => sampleCC(74, tick, 64),
    name: 'phrase-expressive',
  });
  $('status').textContent = '';
}

function sampleCC(ccNumber, tick, neutral = 64) {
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

function buildWarpTables() {
  warpTables = new Map();
  for (const note of score.notes) {
    const steps = 40;
    const cum = [0];
    for (let s = 1; s <= steps; s++) {
      const t = note.tick_on + (note.duration * s) / steps;
      const speed = 0.42 + Math.pow(sampleCC(11, t) / 127, 1.2) * 1.25;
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

// ---------------------------------------------------------------------------
// Symbol salience: map every SignNote to the exact motion parameters on screen
// ---------------------------------------------------------------------------
const SIGN_TYPE_SHORT = ['ONE_HANDED', 'SYMM_ALT', 'SYMM_SIM', 'ASYMM_SAME', 'ASYMM_DIFF'];
function symbolParams(seg) {
  if (!seg) return '—';
  const n = seg.note;
  const type = SIGN_TYPE_SHORT[n.sign_type] ?? `T${n.sign_type}`;
  return `${type} · mask=${n.selected_fingers} · flex=${n.flexion} · loc=${n.major_location} · move=${n.movement_type}`;
}
function renderPhraseMap() {
  const el = $('phrase-map');
  if (el) {
    el.innerHTML = phraseSegments.map((s, i) => {
      const mark = i === phraseSegments.length - 1 && sampleCC(21, (s.startTick + s.endTick) / 2) > 85 ? '?' : '';
      return `${i ? '<span>→</span>' : ''}<span class="tok" data-seg="${i}">${s.gloss}${mark}</span>`;
    }).join('');
  }
  const eduEl = $('edu-word-items');
  if (eduEl) {
    eduEl.innerHTML = '';
    phraseSegments.forEach((s, i) => {
      if (i > 0) {
        const arr = document.createElement('span');
        arr.className = 'edu-word-arrow';
        arr.textContent = '→';
        eduEl.appendChild(arr);
      }
      const mark = i === phraseSegments.length - 1 && sampleCC(21, (s.startTick + s.endTick) / 2) > 85 ? '?' : '';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'edu-word-btn';
      btn.dataset.seg = String(i);
      const cleanLabel = s.gloss === 'IX-2' ? 'YOU' : s.gloss;
      btn.textContent = `${cleanLabel}${mark}`;
      btn.onclick = () => {
        currentTick = s.startTick + 1;
        renderRoll();
      };
      eduEl.appendChild(btn);
    });
  }
}
function updateSymbolBadges(display) {
  const isEdu = document.body.dataset.ui === 'education';
  for (const id of ['badge-a', 'badge-b']) {
    const el = $(id);
    if (!el) continue;
    const rawGloss = display?.gloss ?? '—';
    el.firstElementChild.textContent = isEdu && rawGloss === 'IX-2' ? 'YOU' : rawGloss;
    el.lastElementChild.textContent = symbolParams(display);
  }
  const activeIdx = display ? phraseSegments.indexOf(display) : -1;
  $('phrase-map')?.querySelectorAll('.tok').forEach((tok) => {
    tok.classList.toggle('now', Number(tok.dataset.seg) === activeIdx);
  });
  $('edu-word-items')?.querySelectorAll('.edu-word-btn').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.seg) === activeIdx);
  });
}

// ---------------------------------------------------------------------------
// DAW piano roll
// ---------------------------------------------------------------------------
function renderRoll() {
  if (document.body.dataset.ui === 'education') return;
  const canvas = $('roll');
  if (!canvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(240, canvas.clientWidth || 900);
  const h = Math.max(160, canvas.clientHeight || 250);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#131924';
  ctx.fillRect(0, 0, w, h);

  const xOf = (t) => (t / totalTicks) * w;
  const lanes = [
    { y: 22, h: 58, label: 'CH0' },
    { y: 82, h: 40, label: 'VEL' },
    { y: 124, h: 38, label: 'CH2 CC' },
    { y: 164, h: 38, label: 'CC20/21' },
    { y: 204, h: 38, label: 'CC23' },
  ];
  for (const l of lanes) {
    ctx.fillStyle = '#161d29';
    ctx.fillRect(0, l.y, w, l.h);
    ctx.fillStyle = '#5c6a80';
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillText(l.label, 6, l.y + 13);
    ctx.strokeStyle = '#263042';
    ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.moveTo(0, l.y); ctx.lineTo(w, l.y); ctx.stroke();
  }
  ctx.strokeStyle = '#202a39';
  for (let t = 0; t <= totalTicks; t += 120) {
    const x = xOf(t);
    ctx.beginPath(); ctx.moveTo(x, 22); ctx.lineTo(x, h); ctx.stroke();
    ctx.fillStyle = '#5c6a80';
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillText((t / score.ppqn).toFixed(1) + 's', x + 3, 14);
  }

  const lex = new Map(score.lexicon.map((e) => [e.lex_id, e]));
  for (const n of score.notes) {
    const x = xOf(n.tick_on), nw = Math.max(4, xOf(n.duration));
    const active = n.channel === 0 && n.tick_on <= currentTick && currentTick < n.tick_on + n.duration;
    ctx.fillStyle = n.channel === 0 ? (active ? '#3d84e6' : '#2f6ec4') : '#3f8f8a';
    ctx.beginPath(); ctx.roundRect(x, 30, nw - 2, 44, 5); ctx.fill();
    if (active) { ctx.strokeStyle = '#ff9d4c'; ctx.lineWidth = 1.5; ctx.stroke(); }
    const entry = lex.get(n.lex_id);
    ctx.fillStyle = '#e6edf5';
    ctx.font = '600 11px sans-serif';
    if (nw > 46 || active) ctx.fillText(entry?.gloss ?? `lex ${n.lex_id}`, x + 7, 48);
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillStyle = '#bcd4f5';
    if (nw > 66) ctx.fillText(entry?.asl_lex_code ?? '', x + 7, 64);
    ctx.fillStyle = '#ff9d4c';
    ctx.fillRect(x + 2, 120 - (n.velocity / 127) * 34, Math.max(2, nw - 6), (n.velocity / 127) * 34);
  }

  const drawCC = (cc, color, yBase, height) => {
    const pts = score.controls.filter((c) => c.cc_number === cc).sort((a, b) => a.tick - b.tick);
    if (!pts.length) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    pts.forEach((c, i) => {
      const x = xOf(c.tick), y = yBase - (c.value / 127) * height;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();
  };
  drawCC(11, '#3fd0c9', 160, 34);
  drawCC(71, '#ffd166', 160, 34);
  drawCC(74, '#7be495', 160, 34);
  drawCC(20, '#5ad1ff', 200, 32);
  drawCC(21, '#b088ff', 200, 32);
  drawCC(23, '#ff6fa5', 240, 32);

  const px = xOf(currentTick);
  ctx.strokeStyle = '#ff9d4c';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(px, 22); ctx.lineTo(px, h); ctx.stroke();
  ctx.fillStyle = '#ff9d4c';
  ctx.beginPath(); ctx.moveTo(px - 5, 22); ctx.lineTo(px + 5, 22); ctx.lineTo(px, 29); ctx.fill();
}

// ---------------------------------------------------------------------------
// UI & main loop
// ---------------------------------------------------------------------------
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
    userLockedSpeed = true;
    try { sessionStorage.setItem('signmidi_playback_rate', String(clamped)); } catch {}
  }
}

function stepBySeconds(deltaSec) {
  if (!score || totalTicks <= 0) return;
  playing = false;
  $('play').textContent = 'Play';
  const deltaTicks = deltaSec * score.ppqn;
  currentTick = ((currentTick + deltaTicks) % totalTicks + totalTicks) % totalTicks;
  renderRoll();
}

$('play').onclick = () => { playing = !playing; $('play').textContent = playing ? 'Pause' : 'Play'; };
$('restart').onclick = () => { currentTick = 0; renderRoll(); };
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
$('scrub').oninput = (e) => { currentTick = (parseFloat(e.target.value) / 1000) * totalTicks; renderRoll(); };
$('toggle-grammar').onclick = () => {
  if (!score) return;
  questionMode = !questionMode;
  if (hasIntrinsicQuestion) {
    score.controls = baseControls.map((c) => (
      !questionMode && (c.cc_number === 20 || c.cc_number === 21)
        ? { ...c, value: 64 }
        : { ...c }
    ));
  } else {
    const rest = baseControls.filter((c) => c.cc_number !== 20).map((c) => ({ ...c }));
    if (questionMode) {
      const last = score.notes[score.notes.length - 1];
      const t0 = Math.max(0, last.tick_on - 20);
      const tEnd = last.tick_on + last.duration;
      rest.push(
        { tick: 0, cc_number: 20, value: 68 },
        { tick: t0, cc_number: 20, value: 78 },
        { tick: last.tick_on + Math.round(last.duration * 0.4), cc_number: 20, value: 112 },
        { tick: tEnd, cc_number: 20, value: 102 }
      );
    } else {
      rest.push(...baseControls.filter((c) => c.cc_number === 20).map((c) => ({ ...c })));
    }
    score.controls = rest;
  }
  renderPhraseMap();
  renderRoll();
};

const rollCanvas = $('roll');
let dragging = false;
const scrubToEvent = (e) => {
  const rect = rollCanvas.getBoundingClientRect();
  currentTick = Math.max(0, Math.min(totalTicks, ((e.clientX - rect.left) / rect.width) * totalTicks));
  renderRoll();
};
rollCanvas.addEventListener('pointerdown', (e) => { dragging = true; scrubToEvent(e); });
window.addEventListener('pointermove', (e) => { if (dragging) scrubToEvent(e); });
window.addEventListener('pointerup', () => { dragging = false; });

$('file').onchange = async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const parsed = file.name.endsWith('.smid')
      ? await parseSMID(await file.arrayBuffer())
      : JSON.parse(await file.text());
    setScore(parsed, file.size);
    $('status').textContent = '';
    playing = true;
    $('play').textContent = 'Pause';
  } catch (err) {
    $('status').textContent = `Load failed: ${err.message}`;
  }
};

let uiMode = 'education';
let compareRoboticInEdu = false;

function applyUiMode(mode, persist = true) {
  uiMode = mode === 'expert' ? 'expert' : 'education';
  const isEdu = uiMode === 'education';
  document.body.dataset.ui = uiMode;
  $('ui-edu')?.classList.toggle('active', isEdu);
  $('ui-exp')?.classList.toggle('exp-active', !isEdu);
  if ($('hdr-title')) $('hdr-title').textContent = isEdu ? 'Sign Studio' : 'Symbol-to-Avatar Studio';
  if ($('nav-studio')) $('nav-studio').textContent = isEdu ? 'Studio' : 'Studio (A/B + Piano Roll)';
  if ($('nav-examples')) $('nav-examples').textContent = isEdu ? 'Learn Examples' : 'Worked Examples';
  if ($('nav-symbols')) $('nav-symbols').textContent = isEdu ? 'Hand Explorer' : 'Symbol Lab';
  if ($('nav-bridge')) $('nav-bridge').textContent = isEdu ? 'Live Bridge' : 'Live Bridge (Preview)';
  if ($('toggle-grammar')) $('toggle-grammar').textContent = isEdu ? 'Statement ↔ Question Face' : 'Toggle statement ↔ question';
  if ($('seq-lbl-text')) $('seq-lbl-text').textContent = isEdu ? 'Type Signs to Play:' : 'Sequence Input:';
  if ($('seq-run')) $('seq-run').textContent = isEdu ? 'Play Sequence' : 'Compile & Play';
  if ($('seq-input')) {
    $('seq-input').placeholder = isEdu
      ? 'e.g. HELLO -> NICE -> MEET -> YOU   or   PLEASE -> AGAIN'
      : 'Type signs or {phoneme} blocks, e.g. YOU -> GO -> WHERE?   or   {1H imrp:flat @TRUNK >circle}';
  }
  if ($('vp-b-title')) {
    $('vp-b-title').textContent = isEdu ? '3D ASL Signer (Natural Rhythm & Expression)' : 'SignMIDI expressive';
  }
  if (persist) {
    try { sessionStorage.setItem('signmidi_ui_mode', uiMode); } catch {}
  }
  requestAnimationFrame(() => {
    window.dispatchEvent(new Event('resize'));
    if (score) renderRoll();
  });
}

if ($('ui-edu')) $('ui-edu').onclick = () => applyUiMode('education', true);
if ($('ui-exp')) $('ui-exp').onclick = () => applyUiMode('expert', true);
if ($('banner-to-edu')) $('banner-to-edu').onclick = () => applyUiMode('education', true);
if ($('compare-robot')) {
  $('compare-robot').onclick = () => {
    compareRoboticInEdu = !compareRoboticInEdu;
    $('viewports')?.classList.toggle('split-compare', compareRoboticInEdu);
    $('compare-robot').classList.toggle('compare-on', compareRoboticInEdu);
    $('compare-robot').textContent = compareRoboticInEdu ? 'Hide Robotic Side-by-Side' : 'Compare vs. Robotic';
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  };
}

// Live Sequence Input bar
const seqInputEl = $('seq-input');
const seqFeedbackEl = $('seq-feedback');
const seqPresetsEl = $('seq-presets');

function runStudioSequence(text) {
  if (!seqInputEl || !seqFeedbackEl) return;
  try {
    const compiled = compileSequenceText(text);
    seqInputEl.classList.remove('invalid');
    seqFeedbackEl.className = 'seq-msg ok';
    seqFeedbackEl.textContent = uiMode === 'education'
      ? `Playing ${compiled.steps.length} ${compiled.steps.length === 1 ? 'sign' : 'signs'}: ${compiled.glossTitle}`
      : `Compiled ${compiled.steps.length} ${compiled.steps.length === 1 ? 'action' : 'actions'} (${compiled.glossTitle}) → ${compiled.byteLen} B .smid`;
    if (!userLockedSpeed) setPlaybackRate(0.75, false);
    setScore(compiled.score, compiled.byteLen);
    playing = true;
    $('play').textContent = 'Pause';
    $('status').textContent = '';
  } catch (err) {
    seqInputEl.classList.add('invalid');
    seqFeedbackEl.className = 'seq-msg err';
    seqFeedbackEl.textContent = err.message;
    if (text && !text.includes('->') && !text.includes('{') && /\s/.test(text.trim())) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.style.marginLeft = '10px';
      btn.style.padding = '3px 9px';
      btn.style.fontSize = '12px';
      btn.textContent = 'Translate English → ASL';
      btn.onclick = () => {
        try {
          const res = translateEnglishToASL(text);
          seqInputEl.value = res.sequenceText;
          runStudioSequence(res.sequenceText);
        } catch {}
      };
      seqFeedbackEl.appendChild(btn);
    }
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
      runStudioSequence(p.text);
    };
    seqPresetsEl.appendChild(chip);
  }
}
if ($('seq-run')) {
  $('seq-run').onclick = () => runStudioSequence(seqInputEl.value);
}
if (seqInputEl) {
  seqInputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runStudioSequence(seqInputEl.value);
    }
  });
}

function activeNote(tick) {
  return score.notes.find((n) => n.tick_on <= tick && tick < n.tick_on + n.duration && n.channel === 0) ?? null;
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
  const [avatarA, avatarB] = await Promise.all([
    createAvatar($('stage-a'), 0x3fd0c9, 'load-a'),
    createAvatar($('stage-b'), 0xff9d4c, 'load-b'),
  ]);
  if (params.has('speed')) {
    setPlaybackRate(parseFloat(params.get('speed')), true);
  } else {
    try {
      const savedSpeed = parseFloat(sessionStorage.getItem('signmidi_playback_rate'));
      if (Number.isFinite(savedSpeed)) {
        userLockedSpeed = true;
        setPlaybackRate(savedSpeed, false);
      } else {
        setPlaybackRate(0.65, false);
      }
    } catch {
      setPlaybackRate(0.65, false);
    }
  }
  let loadedFromTransfer = false;
  if (params.has('seq') && params.get('seq').trim()) {
    const qSeq = params.get('seq').trim();
    if (seqInputEl) seqInputEl.value = qSeq;
    runStudioSequence(qSeq);
    if (score) {
      await rebuildPhrase();
      loadedFromTransfer = true;
    }
  } else if (params.get('from') === 'examples') {
    try {
      const rawTransfer = sessionStorage.getItem('signmidi_transfer_score');
      if (rawTransfer) {
        const parsedTransfer = JSON.parse(rawTransfer);
        if (parsedTransfer?.score) {
          if (!userLockedSpeed) setPlaybackRate(0.75, false);
          setScore(parsedTransfer.score, parsedTransfer.byteLen ?? null);
          await rebuildPhrase();
          loadedFromTransfer = true;
        }
      }
    } catch {}
  }
  const candidates = [
    './examples/you_go_where.smid',
    './examples/you_go_where.smid.json',
    '../examples/you_go_where.smid',
    '../examples/you_go_where.smid.json',
  ];
  let lastErr = null;
  if (!loadedFromTransfer) for (const url of candidates) {
    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      if (url.endsWith('.smid')) {
        const buf = await resp.arrayBuffer();
        setScore(await parseSMID(buf), buf.byteLength);
      } else {
        setScore(await resp.json());
      }
      break;
    } catch (err) { lastErr = err; }
  }
  if (!score) $('status').textContent = `Cannot load example: ${lastErr?.message ?? 'unknown'}`;
  else await rebuildPhrase();

  if (params.has('tick')) {
    currentTick = Math.max(0, Math.min(totalTicks, parseFloat(params.get('tick')) || 0));
    playing = false;
    $('play').textContent = 'Play';
  }

  function frame(now) {
    const dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    if (playing && score) {
      currentTick += dt * score.ppqn * playbackRate;
      if (currentTick > totalTicks) currentTick -= totalTicks;
    }
    if (score) {
      const note = activeNote(currentTick);
      const cc11 = sampleCC(11, currentTick);
      const cc71 = sampleCC(71, currentTick, 64);
      const cc74 = sampleCC(74, currentTick, 64);
      const nowSec = now / 1000;
      const expression = {
        browRaise: Math.max(0, (sampleCC(20, currentTick) - 64) / 63),
        browFurrow: Math.max(0, (sampleCC(21, currentTick) - 64) / 63),
        headYaw: ((sampleCC(22, currentTick) - 64) / 63) * 0.40,
        mouthOpen: sampleCC(23, currentTick, 0) / 127,
      };
      if (phraseA && phraseB) {
        const tSec = currentTick / score.ppqn;
        const activeSeg = note ? phraseInfo.get(note) : null;
        const strokeInfo = coreStrokeState(activeSeg, currentTick, (n, p) => warpedPhase(n, p));
        avatarA.setPose(phraseA, tSec, null, nowSec, 64, 'phrase-linear', null, null, 64);
        avatarB.setPose(phraseB, tSec, expression, nowSec, cc11, 'phrase-expressive', null, strokeInfo, cc71);
        let display = note ? phraseInfo.get(note) : null;
        if (!display) for (const s of phraseSegments) if (s.startTick <= currentTick) display = s;
        display ??= phraseSegments[0] ?? null;
        $('gloss-a').textContent = display?.gloss ?? '—';
        $('gloss-b').textContent = display?.gloss ?? '—';
        $('src-a').textContent = display?.source ?? 'idle';
        $('src-b').textContent = display?.source ?? 'idle';
        updateSymbolBadges(display);
      } else {
        avatarA.setPose(null, 0, null, nowSec, 64, null, null, null, 64);
        avatarB.setPose(null, 0, expression, nowSec, cc11, null, null, null, cc71);
        $('gloss-a').textContent = '—';
        $('gloss-b').textContent = '—';
        $('src-a').textContent = 'idle';
        $('src-b').textContent = 'idle';
        updateSymbolBadges(null);
      }
      $('speed-b').textContent = Math.round(cc11);
      if ($('cc71-b')) $('cc71-b').textContent = Math.round(cc71);
      if ($('cc74-b')) $('cc74-b').textContent = Math.round(cc74);
      $('cc20-b').textContent = Math.round(sampleCC(20, currentTick));
      $('brow-a').textContent = '64';
      $('brow-b').textContent = Math.round(sampleCC(21, currentTick));
      $('cc23-b').textContent = Math.round(sampleCC(23, currentTick, 0));
      $('scrub').value = Math.round((currentTick / totalTicks) * 1000);
      $('clock').textContent = `${(currentTick / score.ppqn).toFixed(2)} / ${(totalTicks / score.ppqn).toFixed(2)} s`;
      renderRoll();
    }
    requestAnimationFrame(frame);
  }
  window.__signmidi = {
    get score() { return score; },
    get phraseA() { return phraseA; },
    get phraseB() { return phraseB; },
    avatarA, avatarB,
    seek(tick) { currentTick = tick; playing = false; $('play').textContent = 'Play'; },
  };
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  $('status').textContent = `Avatar load failed: ${err.message}`;
});
