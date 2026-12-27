import { THREE, loader, AVATAR_URL, AVATAR_IS_MIXAMO, MOCAP, parseSMID, getClipForGloss, createAvatar } from './core.js';

const $ = (id) => document.getElementById(id);

let score = null;
let totalTicks = 1200;
let currentTick = 0;
let playing = true;
let playbackRate = 1;
let originalCC21 = null;
let questionMode = true;
let lastFrame = performance.now();
let warpTables = new Map();

function setScore(next, byteSize = null) {
  score = next;
  const maxNote = Math.max(480, ...score.notes.map((n) => n.tick_on + n.duration));
  const maxCC = Math.max(0, ...score.controls.map((c) => c.tick));
  totalTicks = Math.max(maxNote, maxCC) + 120;
  currentTick = 0;
  originalCC21 = score.controls.filter((c) => c.cc_number === 21).map((c) => c.value);
  questionMode = originalCC21.some((v) => v > 85);
  $('score-info').textContent = `${score.notes.length} notes · ${score.controls.length} CC events · ${score.ppqn} ppqn`;
  if (byteSize !== null) $('smid-size').textContent = `${byteSize} B`;
  buildWarpTables();
  renderRoll();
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
      const speed = 0.18 + Math.pow(sampleCC(11, t) / 127, 1.4) * 2.2;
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
// DAW piano roll
// ---------------------------------------------------------------------------
function renderRoll() {
  const canvas = $('roll');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || 900;
  const h = canvas.clientHeight || 210;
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
    { y: 124, h: 38, label: 'CC11' },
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
    const x = xOf(n.tick_on), nw = Math.max(3, xOf(n.duration));
    ctx.fillStyle = n.channel === 0 ? '#2f6ec4' : '#3f8f8a';
    ctx.beginPath(); ctx.roundRect(x, 30, nw - 2, 44, 5); ctx.fill();
    const entry = lex.get(n.lex_id);
    ctx.fillStyle = '#e6edf5';
    ctx.font = '600 11px sans-serif';
    if (nw > 46) ctx.fillText(entry?.gloss ?? `lex ${n.lex_id}`, x + 7, 48);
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
$('play').onclick = () => { playing = !playing; $('play').textContent = playing ? 'Pause' : 'Play'; };
$('restart').onclick = () => { currentTick = 0; };
$('rate').onchange = (e) => { playbackRate = parseFloat(e.target.value); };
$('scrub').oninput = (e) => { currentTick = (parseFloat(e.target.value) / 1000) * totalTicks; renderRoll(); };
$('toggle-grammar').onclick = () => {
  if (!score || !originalCC21.length) return;
  questionMode = !questionMode;
  const cc21 = score.controls.filter((c) => c.cc_number === 21);
  cc21.forEach((c, i) => { c.value = questionMode ? originalCC21[i] : 64; });
  buildWarpTables();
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

function activeNote(tick) {
  return score.notes.find((n) => n.tick_on <= tick && tick < n.tick_on + n.duration && n.channel === 0) ?? null;
}

async function boot() {
  const avatarGltf = await loader.loadAsync(AVATAR_URL);
  const [avatarA, avatarB] = await Promise.all([
    createAvatar($('stage-a'), 0x3fd0c9, 'load-a', avatarGltf),
    createAvatar($('stage-b'), 0xff9d4c, 'load-b', avatarGltf),
  ]);
  const candidates = [
    './examples/you_go_where.smid',
    './examples/you_go_where.smid.json',
    '../examples/you_go_where.smid',
    '../examples/you_go_where.smid.json',
  ];
  let lastErr = null;
  for (const url of candidates) {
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

  const params = new URLSearchParams(location.search);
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
      const entry = note ? score.lexicon.find((e) => e.lex_id === note.lex_id) : null;
      const gloss = entry?.gloss ?? '—';
      const linear = note ? Math.min(1, Math.max(0, (currentTick - note.tick_on) / note.duration)) : 0;
      const warped = note ? warpedPhase(note, linear) : 0;
      const cc11 = sampleCC(11, currentTick);
      const nowSec = now / 1000;
      const expression = {
        browRaise: Math.max(0, (sampleCC(20, currentTick) - 64) / 63),
        browFurrow: Math.max(0, (sampleCC(21, currentTick) - 64) / 63),
        headYaw: ((sampleCC(22, currentTick) - 64) / 63) * 0.40,
        mouthOpen: sampleCC(23, currentTick, 0) / 127,
      };
      if (note) {
        getClipForGloss(gloss).then(({ clip, source }) => {
          avatarA.setPose(clip, linear * clip.duration, null, nowSec, cc11, gloss);
          avatarB.setPose(clip, warped * clip.duration, expression, nowSec, cc11, gloss);
          $('gloss-a').textContent = gloss;
          $('gloss-b').textContent = gloss;
          $('src-a').textContent = source;
          $('src-b').textContent = source;
        });
      } else {
        avatarA.setPose(null, 0, null, nowSec);
        avatarB.setPose(null, 0, null, nowSec);
        $('gloss-a').textContent = '—';
        $('gloss-b').textContent = '—';
        $('src-a').textContent = 'idle';
        $('src-b').textContent = 'idle';
      }
      $('speed-b').textContent = Math.round(cc11);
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
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  $('status').textContent = `Avatar load failed: ${err.message}`;
});
