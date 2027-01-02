// SignMIDI Live Bridge — Calm Two-Way English ↔ 3D ASL Workspace
// Left Panel (Direction A): Everyday English Text / Speech -> 3D Human Signer + Grammar Bridge
// Right Panel (Direction B): 3D Human Signer Clips / Local Video / Webcam -> 21-Pt Recognizer -> Plan A English

import {
  bakePhraseClip,
  coreStrokeState,
  createAvatar,
  encodeSMID,
  getClipForGloss,
  getClipForNote,
} from './core.js';
import {
  EVERYDAY_ENGLISH_SAMPLES,
  translateEnglishToASL,
} from './english_to_asl.js';
import {
  reconstructEnglishFromASL,
} from './asl_to_english.js';
import {
  SignStreamRecognizer,
  drawLandmarkOverlay,
  loadClassifierModel,
  loadMediaPipeTracker,
} from './sign_recognizer.js';
import {
  SIGN_LIBRARY_CLIPS,
  STUDIOGALT_CC0_VIDEOS,
} from './sample_sign_clips.js';

const $ = (id) => document.getElementById(id);

const SHORT_CLIP_LABELS = [
  'Where tomorrow?',
  "Don't understand",
  'Are you tired?',
  'Who called?',
  'Coffee or water?',
  'Hello · #A-M-Y',
];

const QUICK_APPEND_SIGNS = [
  'TOMORROW', 'YESTERDAY', 'YOU', 'ME', 'WHO', 'GO', 'CALL',
  'WANT', 'UNDERSTAND', 'TIRED', 'COFFEE', 'WHICH', 'WATER', 'WHERE', 'NOT',
];

let uiMode = 'education';

// Left Panel (Direction A) 3D Human Signer state
let avatarLeft = null;
let currentTranslation = null;
let score = null;
let totalTicks = 960;
let currentTick = 0;
let playing = true;
let enLooping = false;
let playbackRate = 0.75;
let phraseClip = null;
let phraseSegments = [];
let phraseInfo = new Map();
let warpTables = new Map();
let bakeGen = 0;
let speechRec = null;
let isListening = false;

// Right Panel (Direction B) 3D Human Signer + Video/Camera state
let avatarRight = null;
let slrMode = 'library'; // 'library' | 'video' | 'webcam'
let activeLibClip = SIGN_LIBRARY_CLIPS[0];
let slrPhraseClip = null;
let slrSegments = [];
let slrDurationSec = 3.2;
let slrElapsedSec = 0;
let slrBakeGen = 0;
let libFrameCursor = 0;
let slrPlaying = true;
let capturedTokens = [];
let detectedFacial = { cue: 'brow_furrow', cc20: 64, cc21: 118, headShake: 0 };
let streamRecognizer = null;
let webcamStream = null;
let lastVideoTime = -1;
let uploadedObjectUrl = null; // blob URL backing a user-uploaded local video (revoked when replaced/left)
let webcamBusy = false; // true while a camera start is waiting on getUserMedia / the vision tracker

function showToast(msg) {
  const el = $('bridge-toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.remove('show'), 4000);
}

function formatSpeed(v) {
  return `${v.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')}×`;
}

function setPlaybackRate(next, persist = true) {
  const clamped = Math.max(0.20, Math.min(1.50, Math.round(Number(next) * 20) / 20 || 0.75));
  playbackRate = clamped;
  if ($('en-rate')) $('en-rate').value = String(clamped);
  if ($('en-rate-val')) $('en-rate-val').textContent = formatSpeed(clamped);
  document.querySelectorAll('.speed-pill[data-speed]').forEach((btn) => {
    btn.classList.toggle('active', Math.abs(Number(btn.dataset.speed) - clamped) < 0.026);
  });
  if (persist) {
    try { sessionStorage.setItem('signmidi_playback_rate', String(clamped)); } catch {}
  }
}

function sampleCC(ccNumber, tick, neutral = 64) {
  if (!score?.controls) return neutral;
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
  if (!score?.notes) return;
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

function activeNote(tick) {
  if (!score?.notes) return null;
  return score.notes.find((n) => n.tick_on <= tick && tick < n.tick_on + n.duration && n.channel === 0) ?? null;
}

function stepBySeconds(deltaSec) {
  if (!score || totalTicks <= 0) return;
  playing = false;
  if ($('en-play')) $('en-play').textContent = 'Play';
  const deltaTicks = deltaSec * score.ppqn;
  currentTick = ((currentTick + deltaTicks) % totalTicks + totalTicks) % totalTicks;
}

function renderSourceWordsLine(english, droppedWords) {
  const container = $('gb-source-words');
  if (!container) return;
  container.innerHTML = '';
  const lbl = document.createElement('span');
  lbl.textContent = 'English:';
  lbl.style.fontWeight = '600';
  container.appendChild(lbl);

  const dropPool = droppedWords.map((w) => w.toLowerCase());
  const words = english.match(/[A-Za-z0-9']+[.!?]?/g) || [english];
  for (const w of words) {
    const clean = w.replace(/[.!?]+$/, '').toLowerCase();
    const dropIdx = dropPool.indexOf(clean);
    const sp = document.createElement('span');
    sp.className = 'sw';
    if (dropIdx !== -1) {
      sp.classList.add('omitted');
      sp.title = `"${clean}" is omitted in ASL`;
      dropPool.splice(dropIdx, 1);
    }
    sp.textContent = w;
    container.appendChild(sp);
  }
}

function renderInteractiveGlossTokens(tokens) {
  const container = $('gb-tokens');
  if (!container) return;
  container.innerHTML = '';
  tokens.forEach((tok, idx) => {
    if (idx > 0) {
      const arr = document.createElement('span');
      arr.className = 'g-arrow';
      arr.textContent = '→';
      container.appendChild(arr);
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'g-tok-btn';
    btn.dataset.seg = String(idx);
    btn.textContent = tok.display;
    if (tok.sourceType === 'fingerspell') {
      const tag = document.createElement('span');
      tag.className = 'sp-tag';
      tag.textContent = '(spell)';
      btn.appendChild(tag);
    }
    btn.title = `Jump to sign ${idx + 1}: ${tok.display}`;
    btn.addEventListener('click', () => {
      const seg = phraseSegments[idx];
      if (seg) currentTick = seg.startTick + 1;
    });
    container.appendChild(btn);
  });
}

async function rebuildAvatarPhrase(nextScore) {
  const gen = ++bakeGen;
  score = nextScore;
  const maxNote = Math.max(0, ...score.notes.map((n) => n.tick_on + n.duration));
  const maxCC = Math.max(0, ...score.controls.map((c) => c.tick));
  totalTicks = Math.max(480, maxNote, maxCC) + 180;
  currentTick = 0;
  buildWarpTables();

  const notes = score.notes.filter((n) => n.channel === 0).sort((a, b) => a.tick_on - b.tick_on);
  const lex = new Map(score.lexicon.map((e) => [e.lex_id, e]));
  const loaded = await Promise.all(notes.map((n) => getClipForNote(n, lex.get(n.lex_id)?.gloss)));
  if (gen !== bakeGen) return;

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
  phraseClip = bakePhraseClip(segments, {
    durationSec: totalTicks / score.ppqn,
    ppqn: score.ppqn,
    sampleRate: 60,
    phaseFn: (note, p) => warpedPhase(note, p),
    arcFn: (_, tick) => sampleCC(74, tick, 64),
    name: 'bridge-expressive',
  });
  playing = true;
  if ($('en-play')) $('en-play').textContent = 'Pause';
}

async function runTranslation(rawText) {
  const errEl = $('en-error');
  const boxEl = $('en-input');
  try {
    const res = translateEnglishToASL(rawText);
    currentTranslation = res;
    boxEl?.classList.remove('invalid');
    errEl?.classList.remove('show');

    renderSourceWordsLine(res.english, res.droppedWords);
    renderInteractiveGlossTokens(res.tokens);
    if ($('gb-face')) $('gb-face').textContent = res.facialCue;

    const whyList = $('gb-why-list');
    if (whyList) {
      whyList.innerHTML = '';
      for (const note of res.eduNotes) {
        const li = document.createElement('li');
        li.textContent = note;
        whyList.appendChild(li);
      }
      if (res.spelledCount > 0) {
        const li = document.createElement('li');
        li.textContent = `${res.spelledCount === 1 ? '1 word' : `${res.spelledCount} words`} (${res.tokens.filter((t) => t.sourceType === 'fingerspell').map((t) => t.display).join(', ')}) ${res.spelledCount === 1 ? 'is' : 'are'} fingerspelled letter-by-letter.`;
        whyList.appendChild(li);
      }
    }

    if ($('gb-trace')) $('gb-trace').textContent = res.ruleTrace;
    if ($('en-smid-bytes')) $('en-smid-bytes').textContent = `${res.compiled.byteLen} B .smid`;
    if ($('btn-open-studio')) {
      $('btn-open-studio').href = `./index.html?ui=${encodeURIComponent(uiMode)}&seq=${encodeURIComponent(res.sequenceText)}`;
    }

    await rebuildAvatarPhrase(res.compiled.score);
  } catch (err) {
    boxEl?.classList.add('invalid');
    if (errEl) {
      errEl.textContent = err.message || 'Could not translate that input.';
      errEl.classList.add('show');
    }
  }
}

// ===========================================================================
// Direction B (Right Panel): 3D Human Signer + Video/Webcam -> Plan A English
// ===========================================================================
function updateSlrReconstruction() {
  const override = $('slr-face-override')?.value || 'auto';
  const faceArg = override === 'auto'
    ? {
        facialCue: detectedFacial.cue,
        cc: { cc20: detectedFacial.cc20, cc21: detectedFacial.cc21 },
        headShake: detectedFacial.headShake,
      }
    : { facialCue: override };

  const res = reconstructEnglishFromASL(capturedTokens, faceArg);

  const tokWrap = $('slr-tokens');
  if (tokWrap) {
    tokWrap.innerHTML = '';
    if (!capturedTokens.length) {
      const empty = document.createElement('span');
      empty.className = 'sub';
      empty.textContent = 'Watch the signs…';
      tokWrap.appendChild(empty);
    } else {
      capturedTokens.forEach((tok, idx) => {
        if (idx > 0) {
          const arr = document.createElement('span');
          arr.className = 'g-arrow';
          arr.textContent = '→';
          tokWrap.appendChild(arr);
        }
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'g-tok-btn';
        const confPct = Math.round((tok.confidence ?? 0.95) * 100);
        btn.textContent = uiMode === 'expert' ? `${tok.gloss} (${confPct}%)` : tok.gloss;
        btn.title = 'Click to remove this sign';
        btn.addEventListener('click', () => {
          capturedTokens.splice(idx, 1);
          updateSlrReconstruction();
        });
        tokWrap.appendChild(btn);
      });
    }
  }

  if ($('slr-face')) $('slr-face').textContent = res.facialCue;
  if ($('slr-english')) {
    $('slr-english').textContent = res.english ? `"${res.english}"` : 'Watching…';
  }

  const whyList = $('slr-why-list');
  if (whyList) {
    whyList.innerHTML = '';
    for (const note of res.eduNotes) {
      const li = document.createElement('li');
      li.textContent = note;
      whyList.appendChild(li);
    }
  }
  if ($('slr-trace')) $('slr-trace').textContent = res.ruleTrace;
}

function revokeUploadedObjectUrl() {
  if (!uploadedObjectUrl) return;
  URL.revokeObjectURL(uploadedObjectUrl);
  uploadedObjectUrl = null;
}

function stopWebcamAndVideo() {
  if (webcamStream) {
    webcamStream.getTracks().forEach((t) => t.stop());
    webcamStream = null;
  }
  const vid = $('slr-video');
  if (vid) {
    vid.pause();
    vid.srcObject = null;
    vid.removeAttribute('src');
    vid.classList.remove('visible', 'mirrored');
  }
  const overlay = $('slr-overlay');
  if (overlay) {
    const ctx = overlay.getContext('2d');
    ctx?.clearRect(0, 0, overlay.width, overlay.height);
  }
  const camBtn = $('btn-cam-toggle');
  if (camBtn) {
    camBtn.classList.remove('cam-active');
    camBtn.textContent = 'Camera';
  }
}

function createBoundRecognizer(modeName, zScale = 1.0) {
  const rec = new SignStreamRecognizer({
    zScale,
    mode: modeName,
    rejectUnknown: modeName === 'webcam' || modeName === 'video',
    onToken: (tok, allToks, facial) => {
      capturedTokens = [...allToks];
      detectedFacial = facial;
      if ($('slr-now-gloss')) $('slr-now-gloss').textContent = tok.gloss;
      updateSlrReconstruction();
    },
    onUnknown: (tok) => {
      if ($('slr-now-gloss')) $('slr-now-gloss').textContent = `Unknown (${tok.rawTopGloss}?)`;
    },
    onLiveMetrics: (m) => {
      if ($('slr-live-zone')) $('slr-live-zone').textContent = `${m.zone} · v=${m.wristSpeed}`;
      if ($('slr-hud-curls')) $('slr-hud-curls').textContent = `Curls: ${m.curls.join(',')}`;
    },
  });
  rec.mode = modeName;
  return rec;
}

async function buildSlr3dPhrase(clipSpec) {
  const gen = ++slrBakeGen;
  const ppqn = 480;
  const loaded = await Promise.all(clipSpec.signs.map((g) => getClipForGloss(g)));
  if (gen !== slrBakeGen) return;

  let tickCursor = 70;
  const segments = clipSpec.signs.map((g, i) => {
    const res = loaded[i];
    const isSpell = g.startsWith('#');
    const durTicks = isSpell ? 230 : 380;
    const gapTicks = 70;
    const seg = {
      clip: res?.clip ?? null,
      gloss: g,
      source: res?.source ?? 'template',
      note: null,
      startTick: tickCursor,
      endTick: tickCursor + durTicks,
      uStart: i > 0 ? 0.16 : 0.06,
      uEnd: i < clipSpec.signs.length - 1 ? 0.84 : 0.94,
    };
    tickCursor += durTicks + gapTicks;
    return seg;
  });

  const totalSlrTicks = tickCursor + 90;
  slrDurationSec = totalSlrTicks / ppqn;
  slrSegments = segments.map((s) => ({
    ...s,
    startSec: s.startTick / ppqn,
    endSec: s.endTick / ppqn,
  }));
  slrPhraseClip = bakePhraseClip(segments, {
    durationSec: slrDurationSec,
    ppqn,
    sampleRate: 60,
    name: `slr-lib-${clipSpec.id}`,
  });
}

async function startLibraryClip(idx) {
  stopWebcamAndVideo();
  revokeUploadedObjectUrl();
  slrMode = 'library';
  activeLibClip = SIGN_LIBRARY_CLIPS[idx] || SIGN_LIBRARY_CLIPS[0];
  document.querySelectorAll('#slr-clip-chips .sample-chip').forEach((b, i) => {
    b.classList.toggle('active', i === idx);
  });
  if ($('slr-cc0-video-select')) $('slr-cc0-video-select').value = '';
  if ($('slr-face-override')) $('slr-face-override').value = 'auto';

  slrElapsedSec = 0;
  libFrameCursor = 0;
  slrPlaying = true;
  if ($('slr-play')) $('slr-play').textContent = 'Pause';
  if ($('slr-now-gloss')) $('slr-now-gloss').textContent = activeLibClip.signs[0] || '—';

  capturedTokens = [];
  detectedFacial = { cue: 'neutral', cc20: 64, cc21: 64, headShake: 0 };
  streamRecognizer = createBoundRecognizer('library', 1.0);
  updateSlrReconstruction();

  await buildSlr3dPhrase(activeLibClip);
}

function expressionForSlrTime(clipSpec, tSec) {
  const mode = clipSpec?.facialMode || 'neutral';
  if (mode === 'brow_raise') {
    return { browRaise: 0.85, browFurrow: 0, headYaw: 0, mouthOpen: 0.08 };
  }
  if (mode === 'brow_furrow') {
    const lateBoost = tSec > slrDurationSec * 0.45 ? 0.90 : 0.35;
    return { browRaise: 0, browFurrow: lateBoost, headYaw: 0, mouthOpen: 0.10 };
  }
  if (mode === 'head_shake') {
    const activeShake = tSec > slrDurationSec * 0.30 ? Math.sin(tSec * 11.0) * 0.28 : 0;
    return { browRaise: 0, browFurrow: 0.30, headYaw: activeShake, mouthOpen: 0.06 };
  }
  return { browRaise: 0, browFurrow: 0, headYaw: 0, mouthOpen: 0.05 };
}

async function startVideoFileOrUrl(srcUrl, displayLabel) {
  stopWebcamAndVideo();
  // Drop the blob URL of a previous local upload once it is no longer the source being shown.
  if (uploadedObjectUrl && uploadedObjectUrl !== srcUrl) revokeUploadedObjectUrl();
  slrMode = 'video';
  document.querySelectorAll('#slr-clip-chips .sample-chip').forEach((b) => b.classList.remove('active'));
  if ($('slr-now-gloss')) $('slr-now-gloss').textContent = 'Loading video…';

  try {
    await loadMediaPipeTracker((msg) => showToast(msg));
    const vid = $('slr-video');
    if (!vid) return;
    vid.src = srcUrl;
    vid.loop = false;
    vid.classList.add('visible');
    vid.classList.remove('mirrored');

    capturedTokens = [];
    detectedFacial = { cue: 'neutral', cc20: 64, cc21: 64, headShake: 0 };
    streamRecognizer = createBoundRecognizer('video', 0.45);
    lastVideoTime = -1;
    updateSlrReconstruction();

    vid.onended = () => {
      if (streamRecognizer) {
        const fin = streamRecognizer.flush();
        capturedTokens = [...fin.tokens];
        detectedFacial = fin.facial;
        updateSlrReconstruction();
      }
      slrPlaying = false;
      if ($('slr-play')) $('slr-play').textContent = 'Play';
    };

    await vid.play();
    slrPlaying = true;
    if ($('slr-play')) $('slr-play').textContent = 'Pause';
    if ($('slr-now-gloss')) $('slr-now-gloss').textContent = displayLabel;
  } catch (err) {
    if (uploadedObjectUrl === srcUrl) revokeUploadedObjectUrl();
    showToast(`Video note: ${err.message || 'Falling back to 3D library signer.'}`);
    startLibraryClip(0);
  }
}

async function toggleLiveWebcam() {
  if (webcamBusy) return; // a start is already waiting on camera permission / the tracker
  if (slrMode === 'webcam' && webcamStream) {
    stopWebcamAndVideo();
    startLibraryClip(0);
    return;
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    showToast('Camera unavailable in this browser. Using the 3D library signer.');
    return;
  }

  webcamBusy = true;
  try {
    stopWebcamAndVideo();
    revokeUploadedObjectUrl(); // leaving an uploaded video (or its ended preview) for the camera
    if ($('slr-now-gloss')) $('slr-now-gloss').textContent = 'Starting camera…';
    // allSettled so a camera track that resolves after the tracker fails is still seen and stopped.
    const [trackerRes, streamRes] = await Promise.allSettled([
      loadMediaPipeTracker((msg) => showToast(msg)),
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 640, height: 480 }, audio: false }),
    ]);
    if (streamRes.status === 'rejected') {
      throw streamRes.reason;
    }
    const stream = streamRes.value;
    if (trackerRes.status === 'rejected') {
      stream.getTracks().forEach((t) => t.stop());
      const msg = trackerRes.reason?.message || 'tracker load failed';
      showToast(`Camera note: the on-device vision tracker failed to load (${msg}).`);
      startLibraryClip(0);
      return;
    }
    webcamStream = stream;
    slrMode = 'webcam';
    document.querySelectorAll('#slr-clip-chips .sample-chip').forEach((b) => b.classList.remove('active'));

    const vid = $('slr-video');
    vid.srcObject = stream;
    vid.classList.add('visible', 'mirrored');
    await vid.play();

    const camBtn = $('btn-cam-toggle');
    if (camBtn) {
      camBtn.classList.add('cam-active');
      camBtn.textContent = 'Stop';
    }
    if ($('slr-now-gloss')) $('slr-now-gloss').textContent = 'Camera Active';
    if ($('slr-play')) $('slr-play').textContent = 'Pause'; // the library clip may have ended on 'Replay'
    if ($('slr-clock')) $('slr-clock').textContent = 'LIVE'; // don't keep the previous upload/clip clock

    capturedTokens = [];
    detectedFacial = { cue: 'neutral', cc20: 64, cc21: 64, headShake: 0 };
    streamRecognizer = createBoundRecognizer('webcam', 0.45);
    lastVideoTime = -1;
    slrPlaying = true;
    updateSlrReconstruction();
  } catch (err) {
    // If the track was handed to webcamStream before a later step failed, startLibraryClip stops it.
    showToast(`Camera permission declined or unavailable (${err.message || 'no camera'}).`);
    startLibraryClip(0);
  } finally {
    webcamBusy = false;
  }
}

function applyUiMode(mode, persist = true) {
  uiMode = mode === 'expert' ? 'expert' : 'education';
  const isEdu = uiMode === 'education';
  document.body.dataset.ui = uiMode;
  $('ui-edu')?.classList.toggle('active', isEdu);
  $('ui-exp')?.classList.toggle('exp-active', !isEdu);

  if ($('hdr-title')) $('hdr-title').textContent = isEdu ? 'Live Bridge' : 'Bidirectional ASL Bridge';
  if ($('nav-studio')) $('nav-studio').textContent = isEdu ? 'Studio' : 'Studio (A/B + Piano Roll)';
  if ($('nav-examples')) $('nav-examples').textContent = isEdu ? 'Learn Examples' : 'Worked Examples';
  if ($('nav-symbols')) $('nav-symbols').textContent = isEdu ? 'Hand Explorer' : 'Symbol Lab';
  if ($('nav-bridge')) $('nav-bridge').textContent = 'Live Bridge';

  if (currentTranslation && $('btn-open-studio')) {
    $('btn-open-studio').href = `./index.html?ui=${encodeURIComponent(uiMode)}&seq=${encodeURIComponent(currentTranslation.sequenceText)}`;
  }
  document.querySelectorAll('details[data-edu-fold]').forEach((d) => { d.open = !isEdu; });
  updateSlrReconstruction();

  if (persist) {
    try { sessionStorage.setItem('signmidi_ui_mode', uiMode); } catch {}
  }
  requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
}

function setupSpeechRecognition() {
  const SpeechCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
  const micBtn = $('btn-mic');
  if (!micBtn) return;

  if (!SpeechCtor) {
    micBtn.addEventListener('click', () => {
      showToast('Voice dictation requires Chrome, Edge, or Safari.');
    });
    return;
  }

  speechRec = new SpeechCtor();
  speechRec.lang = 'en-US';
  speechRec.continuous = false;
  speechRec.interimResults = true;

  speechRec.onstart = () => {
    isListening = true;
    micBtn.classList.add('listening');
    micBtn.textContent = 'Stop';
  };

  speechRec.onresult = (event) => {
    let transcript = '';
    let isFinal = false;
    for (let i = event.resultIndex; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
      if (event.results[i].isFinal) isFinal = true;
    }
    if ($('en-input') && transcript.trim()) {
      $('en-input').value = transcript.trim();
      document.querySelectorAll('#en-samples .sample-chip').forEach((b) => b.classList.remove('active'));
      if (isFinal) runTranslation(transcript.trim());
    }
  };

  speechRec.onerror = (event) => {
    const code = event?.error || 'unknown';
    if (code !== 'aborted') showToast(`Microphone status: ${code}`);
  };

  speechRec.onend = () => {
    isListening = false;
    micBtn.classList.remove('listening');
    micBtn.textContent = 'Speak';
  };

  micBtn.addEventListener('click', () => {
    if (isListening) speechRec.stop();
    else {
      try { speechRec.start(); } catch { speechRec.stop(); }
    }
  });
}

async function boot() {
  loadClassifierModel().catch(() => {});
  const enContainer = $('en-samples');
  EVERYDAY_ENGLISH_SAMPLES.forEach((s, idx) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sample-chip' + (idx === 0 ? ' active' : '');
    b.textContent = s.label;
    b.addEventListener('click', () => {
      document.querySelectorAll('#en-samples .sample-chip').forEach((c, j) => c.classList.toggle('active', j === idx));
      if ($('en-input')) $('en-input').value = s.text;
      runTranslation(s.text);
    });
    enContainer?.appendChild(b);
  });

  const clipContainer = $('slr-clip-chips');
  SIGN_LIBRARY_CLIPS.forEach((clip, idx) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sample-chip' + (idx === 0 ? ' active' : '');
    b.textContent = SHORT_CLIP_LABELS[idx] || clip.label;
    b.title = `${clip.signs.join(' -> ')} => "${clip.expectedEnglish}"`;
    b.addEventListener('click', () => startLibraryClip(idx));
    clipContainer?.appendChild(b);
  });

  const vidSel = $('slr-cc0-video-select');
  STUDIOGALT_CC0_VIDEOS.forEach((v) => {
    const opt = document.createElement('option');
    opt.value = v.url;
    opt.textContent = v.label;
    vidSel?.appendChild(opt);
  });
  vidSel?.addEventListener('change', (e) => {
    const url = e.target.value;
    if (!url) return;
    const item = STUDIOGALT_CC0_VIDEOS.find((v) => v.url === url);
    startVideoFileOrUrl(url, item ? item.glossHint : 'Reference Video');
  });

  const quickRow = $('slr-quick-append');
  QUICK_APPEND_SIGNS.forEach((g) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mini-add-btn';
    b.textContent = `+ ${g}`;
    b.addEventListener('click', () => {
      slrPlaying = false;
      if ($('slr-play')) $('slr-play').textContent = 'Play';
      capturedTokens.push({ gloss: g, confidence: 0.99 });
      updateSlrReconstruction();
    });
    quickRow?.appendChild(b);
  });

  document.querySelectorAll('.dir-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const dir = tab.dataset.dir || 'both';
      document.querySelectorAll('.dir-tab').forEach((t) => t.classList.toggle('active', t === tab));
      if ($('bridge-grid')) $('bridge-grid').dataset.focus = dir;
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    });
  });

  $('btn-translate-sign')?.addEventListener('click', () => {
    document.querySelectorAll('#en-samples .sample-chip').forEach((b) => b.classList.remove('active'));
    runTranslation($('en-input')?.value || '');
  });
  $('en-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      $('btn-translate-sign')?.click();
    }
  });
  $('btn-dl-smid')?.addEventListener('click', () => {
    if (!score) return;
    const bytes = encodeSMID(score);
    const blob = new Blob([bytes], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'translated_phrase.smid';
    a.click();
    URL.revokeObjectURL(url);
  });

  $('en-play')?.addEventListener('click', () => {
    if (!playing && currentTick >= totalTicks - 2) {
      currentTick = 0;
      playing = true;
      $('en-play').textContent = 'Pause';
      return;
    }
    playing = !playing;
    $('en-play').textContent = playing ? 'Pause' : 'Play';
  });
  $('en-loop')?.addEventListener('click', () => {
    enLooping = !enLooping;
    const btn = $('en-loop');
    if (btn) {
      btn.textContent = enLooping ? 'Loop: On' : 'Loop: Off';
      btn.classList.toggle('primary', enLooping);
    }
    if (enLooping && !playing) {
      if (currentTick >= totalTicks - 2) currentTick = 0;
      playing = true;
      if ($('en-play')) $('en-play').textContent = 'Pause';
    }
  });
  $('en-prev-step')?.addEventListener('click', () => stepBySeconds(-0.08));
  $('en-next-step')?.addEventListener('click', () => stepBySeconds(0.08));
  document.querySelectorAll('.speed-pill[data-speed]').forEach((btn) => {
    btn.addEventListener('click', () => setPlaybackRate(parseFloat(btn.dataset.speed), true));
  });
  $('en-rate')?.addEventListener('input', (e) => setPlaybackRate(parseFloat(e.target.value), true));
  $('en-scrub')?.addEventListener('input', (e) => {
    playing = false;
    if ($('en-play')) $('en-play').textContent = 'Play';
    currentTick = (parseFloat(e.target.value) / 1000) * totalTicks;
  });

  $('btn-replay-clip')?.addEventListener('click', () => {
    const idx = Math.max(0, SIGN_LIBRARY_CLIPS.indexOf(activeLibClip));
    startLibraryClip(idx);
  });
  $('btn-cam-toggle')?.addEventListener('click', () => toggleLiveWebcam());
  $('btn-upload-vid')?.addEventListener('click', () => $('slr-file-input')?.click());
  $('slr-file-input')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file to restart it
    if (!file) return;
    revokeUploadedObjectUrl(); // release the blob URL of the previous upload
    const objUrl = URL.createObjectURL(file);
    uploadedObjectUrl = objUrl;
    startVideoFileOrUrl(objUrl, file.name);
  });

  $('slr-play')?.addEventListener('click', () => {
    if (slrMode === 'library' && slrElapsedSec >= slrDurationSec - 0.02) {
      const idx = Math.max(0, SIGN_LIBRARY_CLIPS.indexOf(activeLibClip));
      startLibraryClip(idx);
      return;
    }
    slrPlaying = !slrPlaying;
    if ($('slr-play')) $('slr-play').textContent = slrPlaying ? 'Pause' : 'Play';
    const vid = $('slr-video');
    if ((slrMode === 'video' || slrMode === 'webcam') && vid) {
      if (slrPlaying) vid.play().catch(() => {});
      else vid.pause();
    }
  });

  $('slr-clear')?.addEventListener('click', () => {
    capturedTokens = [];
    if (streamRecognizer) streamRecognizer.reset();
    updateSlrReconstruction();
  });

  $('slr-scrub')?.addEventListener('input', (e) => {
    if (slrMode !== 'library' || !activeLibClip) return;
    slrPlaying = false;
    if ($('slr-play')) $('slr-play').textContent = 'Play';
    const frac = parseFloat(e.target.value) / 1000;
    slrElapsedSec = frac * slrDurationSec;
    const targetIdx = Math.min(
      activeLibClip.frames.length - 1,
      Math.floor(frac * activeLibClip.frames.length)
    );
    capturedTokens = [];
    streamRecognizer = createBoundRecognizer('library', 1.0);
    for (let k = 0; k <= targetIdx; k++) {
      streamRecognizer.pushFrame(activeLibClip.frames[k]);
    }
    libFrameCursor = targetIdx + 1;
    updateSlrReconstruction();
  });

  $('slr-face-override')?.addEventListener('change', () => updateSlrReconstruction());

  $('btn-tts-speak')?.addEventListener('click', () => {
    const raw = ($('slr-english')?.textContent || '').replace(/^"+|"+$/g, '').trim();
    if (!raw || raw.startsWith('Recognizing')) return;
    if ('speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined') {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(raw);
      u.lang = 'en-US';
      u.rate = 0.96;
      window.speechSynthesis.speak(u);
      showToast(`Speaking: "${raw}"`);
    }
  });

  $('btn-send-left')?.addEventListener('click', () => {
    const raw = ($('slr-english')?.textContent || '').replace(/^"+|"+$/g, '').trim();
    if (!raw || raw.startsWith('Recognizing')) return;
    if ($('en-input')) $('en-input').value = raw;
    runTranslation(raw);
  });

  window.addEventListener('keydown', (e) => {
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    if (e.code === 'Space') {
      e.preventDefault();
      $('en-play')?.click();
    } else if (e.key === '[') {
      setPlaybackRate(playbackRate - 0.10, true);
    } else if (e.key === ']') {
      setPlaybackRate(playbackRate + 0.10, true);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepBySeconds(-0.08);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepBySeconds(0.08);
    }
  });

  $('ui-edu')?.addEventListener('click', () => applyUiMode('education'));
  $('ui-exp')?.addEventListener('click', () => applyUiMode('expert'));
  $('banner-to-edu')?.addEventListener('click', () => applyUiMode('education'));

  const params = new URLSearchParams(location.search);
  let initialMode = 'education';
  const qUi = params.get('ui');
  if (qUi === 'expert' || qUi === 'education') initialMode = qUi;
  else {
    try {
      const saved = sessionStorage.getItem('signmidi_ui_mode');
      if (saved === 'expert' || saved === 'education') initialMode = saved;
    } catch {}
  }

  try {
    const savedSpeed = parseFloat(sessionStorage.getItem('signmidi_playback_rate'));
    if (Number.isFinite(savedSpeed)) setPlaybackRate(savedSpeed, false);
    else setPlaybackRate(0.75, false);
  } catch {
    setPlaybackRate(0.75, false);
  }

  setupSpeechRecognition();
  applyUiMode(initialMode, false);

  if (params.has('text') && params.get('text').trim()) {
    if ($('en-input')) $('en-input').value = params.get('text').trim();
    document.querySelectorAll('#en-samples .sample-chip').forEach((b) => b.classList.remove('active'));
  }

  // Boot BOTH 3D Studio-Clay Human Figures (matching Homepage index.html!)
  const [leftInst, rightInst] = await Promise.all([
    createAvatar($('en-stage'), 0x4c9aff, 'en-load', { showTrail: false }),
    createAvatar($('slr-stage'), 0x3fd0c9, 'slr-load', { showTrail: false }),
  ]);
  avatarLeft = leftInst;
  avatarRight = rightInst;

  await Promise.all([
    runTranslation($('en-input')?.value || EVERYDAY_ENGLISH_SAMPLES[0].text),
    startLibraryClip(0),
  ]);

  const overlayCanvas = $('slr-overlay');
  const overlayCtx = overlayCanvas ? overlayCanvas.getContext('2d') : null;
  let mpTrackerInstance = null;

  let lastFrame = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    const nowSec = now / 1000;

    // 1. Left Panel 3D Human Signer
    if (playing && score && totalTicks > 0) {
      currentTick += dt * score.ppqn * playbackRate;
      if (currentTick >= totalTicks) {
        if (enLooping) {
          currentTick -= totalTicks;
        } else {
          currentTick = totalTicks;
          playing = false;
          if ($('en-play')) $('en-play').textContent = 'Replay';
        }
      }
    }

    if (score && avatarLeft) {
      const note = activeNote(currentTick);
      const cc11 = sampleCC(11, currentTick);
      const cc71 = sampleCC(71, currentTick, 64);
      const expression = {
        browRaise: Math.max(0, (sampleCC(20, currentTick) - 64) / 63),
        browFurrow: Math.max(0, (sampleCC(21, currentTick) - 64) / 63),
        headYaw: ((sampleCC(22, currentTick) - 64) / 63) * 0.40,
        mouthOpen: sampleCC(23, currentTick, 0) / 127,
      };

      if (phraseClip) {
        const tSec = currentTick / score.ppqn;
        const activeSeg = note ? phraseInfo.get(note) : null;
        const strokeInfo = coreStrokeState(activeSeg, currentTick, (n, p) => warpedPhase(n, p));
        avatarLeft.setPose(phraseClip, tSec, expression, nowSec, cc11, 'bridge-left', null, strokeInfo, cc71);

        let display = activeSeg;
        if (!display) {
          for (const s of phraseSegments) {
            if (s.startTick <= currentTick) display = s;
          }
        }
        display ??= phraseSegments[0] ?? null;
        const activeIdx = display ? phraseSegments.indexOf(display) : -1;

        if ($('en-now-gloss')) {
          const cleanG = display?.gloss === 'IX-2' ? 'YOU' : (display?.gloss ?? '—');
          $('en-now-gloss').textContent = cleanG;
        }
        if ($('en-now-meta') && display?.note) {
          const n = display.note;
          $('en-now-meta').textContent = `${display.source} · loc=${n.major_location}`;
        }

        document.querySelectorAll('#gb-tokens .g-tok-btn').forEach((btn) => {
          btn.classList.toggle('active', Number(btn.dataset.seg) === activeIdx);
        });
      } else {
        avatarLeft.setPose(null, 0, expression, nowSec, cc11, null, null, null, cc71);
      }

      if ($('en-scrub')) $('en-scrub').value = String(Math.round((currentTick / totalTicks) * 1000));
      if ($('en-clock')) {
        $('en-clock').textContent = `${(currentTick / score.ppqn).toFixed(2)} / ${(totalTicks / score.ppqn).toFixed(2)}s`;
      }
    }

    // 2. Right Panel 3D Human Signer (Library Mode) or Video/Camera
    if (slrMode === 'library' && activeLibClip && avatarRight) {
      if (slrPlaying && slrElapsedSec < slrDurationSec) {
        slrElapsedSec = Math.min(slrDurationSec, slrElapsedSec + dt * playbackRate);
      }

      const frac = slrDurationSec > 0 ? Math.min(1, slrElapsedSec / slrDurationSec) : 0;
      const frames = activeLibClip.frames;
      const targetIdx = Math.min(frames.length - 1, Math.floor(frac * frames.length));
      while (libFrameCursor <= targetIdx && libFrameCursor < frames.length) {
        streamRecognizer?.pushFrame(frames[libFrameCursor]);
        libFrameCursor++;
      }

      if (slrElapsedSec >= slrDurationSec && slrPlaying) {
        const fin = streamRecognizer?.flush();
        if (fin) {
          capturedTokens = [...fin.tokens];
          detectedFacial = fin.facial;
          updateSlrReconstruction();
        }
        slrPlaying = false;
        if ($('slr-play')) $('slr-play').textContent = 'Replay';
      }

      const slrExpr = expressionForSlrTime(activeLibClip, slrElapsedSec);
      if (slrPhraseClip) {
        avatarRight.setPose(slrPhraseClip, slrElapsedSec, slrExpr, nowSec, 64, `slr-${activeLibClip.id}`, null, null, 64);
        const curSeg = slrSegments.find((s) => slrElapsedSec >= s.startSec && slrElapsedSec <= s.endSec);
        if (curSeg && $('slr-now-gloss')) {
          $('slr-now-gloss').textContent = curSeg.gloss;
        }
      } else {
        avatarRight.setPose(null, 0, slrExpr, nowSec, 64, null, null, null, 64);
      }

      if ($('slr-scrub')) $('slr-scrub').value = String(Math.round(frac * 1000));
      if ($('slr-clock')) $('slr-clock').textContent = `${slrElapsedSec.toFixed(2)} / ${slrDurationSec.toFixed(2)}s`;
    } else if ((slrMode === 'video' || slrMode === 'webcam') && slrPlaying) {
      const vid = $('slr-video');
      if (vid && vid.readyState >= 2 && vid.currentTime !== lastVideoTime) {
        lastVideoTime = vid.currentTime;
        loadMediaPipeTracker().then((trk) => {
          mpTrackerInstance = trk;
        }).catch(() => {});
        if (mpTrackerInstance) {
          const lmFrame = mpTrackerInstance.detectVideoFrame(vid, performance.now());
          streamRecognizer?.pushFrame(lmFrame);
          if (overlayCtx && uiMode === 'expert') {
            drawLandmarkOverlay(overlayCtx, overlayCanvas.width, overlayCanvas.height, lmFrame, {
              transparentBg: true,
              mirror: slrMode === 'webcam',
            });
          }
        }
        if (slrMode === 'video' && Number.isFinite(vid.duration) && vid.duration > 0) {
          if ($('slr-scrub')) $('slr-scrub').value = String(Math.round((vid.currentTime / vid.duration) * 1000));
          if ($('slr-clock')) $('slr-clock').textContent = `${vid.currentTime.toFixed(2)} / ${vid.duration.toFixed(2)}s`;
        } else if ($('slr-clock')) {
          $('slr-clock').textContent = 'LIVE';
        }
      }
    }

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

boot();
