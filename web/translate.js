// SignMIDI Live Bridge — Direction A (Live English / Voice -> 3D ASL) + Direction B Preview
import {
  bakePhraseClip,
  coreStrokeState,
  createAvatar,
  encodeSMID,
  getClipForNote,
} from './core.js';
import {
  EVERYDAY_ENGLISH_SAMPLES,
  translateEnglishToASL,
} from './english_to_asl.js';

const $ = (id) => document.getElementById(id);

const SLR_SIMULATED_STREAMS = [
  {
    label: 'YOU + WANT + HELP (Brows Up)',
    tokens: ['YOU', 'WANT', 'HELP'],
    face: 'Raised Brows (Yes/No Question)',
    english: '"Do you want help?"',
    note: 'Raised eyebrows detected on the face rig automatically turn "YOU WANT HELP" into a polite Yes/No question.',
    trace: 'MediaPipe Holistic (64f) -> GISLR-250 top-1: YOU (0.94), WANT (0.91), HELP (0.96) + ARKit browInnerUp=0.78 (CC20=114)',
  },
  {
    label: 'PLEASE + AGAIN (Slow Stroke)',
    tokens: ['PLEASE', 'AGAIN'],
    face: 'Neutral Polite Face',
    english: '"Could you please repeat that?"',
    note: 'Gentle circular chest motion (PLEASE) followed by bent-hand palm contact (AGAIN) reconstructs a natural polite request.',
    trace: 'MediaPipe Holistic (64f) -> GISLR-250 top-1: PLEASE (0.95), AGAIN (0.92) + CC11_SPEED_ENV=48',
  },
  {
    label: 'ME + NAME + #F-R-A-N-K-Y',
    tokens: ['ME', 'NAME', '#FRANKY'],
    face: 'Neutral Statement Face',
    english: '"My name is Franky."',
    note: 'Isolated sign classifier handles ME and NAME, then hands off rapid finger transitions to the fingerspelling recognizer for proper names.',
    trace: 'GISLR-250: ME (0.97), NAME (0.93) -> ASLFR CTC Fingerspelling decode: "FRANKY" (conf=0.89)',
  },
  {
    label: 'ME + UNDERSTAND + NOT (Shake)',
    tokens: ['ME', 'UNDERSTAND', 'NOT'],
    face: 'Head Shake (Negation)',
    english: '"I do not understand."',
    note: 'Post-verbal NOT combined with horizontal head yaw oscillation reconstructs negative English phrasing.',
    trace: 'GISLR-250: ME (0.96), UNDERSTAND (0.91), NOT (0.94) + Head yaw oscillation detected (CC22_HEAD_YAW)',
  },
];

let uiMode = 'education';
let avatar = null;
let currentTranslation = null;
let score = null;
let totalTicks = 960;
let currentTick = 0;
let playing = true;
let playbackRate = 0.75;
let phraseClip = null;
let phraseSegments = [];
let phraseInfo = new Map();
let warpTables = new Map();
let bakeGen = 0;
let speechRec = null;
let isListening = false;

function showToast(msg) {
  const el = $('bridge-toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.remove('show'), 4200);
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
      sp.title = `"${clean}" is an English helper word omitted in ASL`;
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
      if (seg) {
        currentTick = seg.startTick + 1;
      }
    });
    container.appendChild(btn);
  });
}

async function rebuildAvatarPhrase(nextScore) {
  const gen = ++bakeGen;
  score = nextScore;
  const maxNote = Math.max(0, ...score.notes.map((n) => n.tick_on + n.duration));
  const maxCC = Math.max(0, ...score.controls.map((c) => c.tick));
  totalTicks = Math.max(480, maxNote, maxCC) + 60;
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

function renderStaticSlrTokens(container, tokens) {
  if (!container) return;
  container.innerHTML = '';
  tokens.forEach((tok, idx) => {
    if (idx > 0) {
      const arr = document.createElement('span');
      arr.className = 'g-arrow';
      arr.textContent = '→';
      container.appendChild(arr);
    }
    const span = document.createElement('span');
    span.className = 'g-tok-btn';
    span.style.cursor = 'default';
    span.textContent = tok;
    container.appendChild(span);
  });
}

function selectSlrSample(idx) {
  const item = SLR_SIMULATED_STREAMS[idx] || SLR_SIMULATED_STREAMS[0];
  document.querySelectorAll('#slr-samples .sample-chip').forEach((btn, i) => {
    btn.classList.toggle('active', i === idx);
  });
  renderStaticSlrTokens($('slr-tokens'), item.tokens);
  if ($('slr-face')) $('slr-face').textContent = item.face;
  if ($('slr-english')) $('slr-english').textContent = item.english;
  if ($('slr-note')) $('slr-note').textContent = item.note;
  if ($('slr-trace')) $('slr-trace').textContent = item.trace;
}

function applyUiMode(mode, persist = true) {
  uiMode = mode === 'expert' ? 'expert' : 'education';
  const isEdu = uiMode === 'education';
  document.body.dataset.ui = uiMode;
  $('ui-edu')?.classList.toggle('active', isEdu);
  $('ui-exp')?.classList.toggle('exp-active', !isEdu);

  if ($('hdr-title')) $('hdr-title').textContent = isEdu ? 'Live English ↔ ASL Bridge' : 'Bidirectional English ↔ SignMIDI Bridge';
  if ($('nav-studio')) $('nav-studio').textContent = isEdu ? 'Studio' : 'Studio (A/B + Piano Roll)';
  if ($('nav-examples')) $('nav-examples').textContent = isEdu ? 'Learn Examples' : 'Worked Examples';
  if ($('nav-symbols')) $('nav-symbols').textContent = isEdu ? 'Hand Explorer' : 'Symbol Lab';
  if ($('nav-bridge')) $('nav-bridge').textContent = isEdu ? 'Live Bridge' : 'Live Bridge';

  if (currentTranslation && $('btn-open-studio')) {
    $('btn-open-studio').href = `./index.html?ui=${encodeURIComponent(uiMode)}&seq=${encodeURIComponent(currentTranslation.sequenceText)}`;
  }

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
      showToast('Voice dictation requires Chrome, Edge, or Safari (Web Speech API). Typing works in every browser!');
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
    micBtn.textContent = 'Listening… (Tap to Stop)';
    showToast('Listening for English speech…');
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
      if (isFinal) {
        runTranslation(transcript.trim());
      }
    }
  };

  speechRec.onerror = (event) => {
    const code = event?.error || 'unknown';
    if (code !== 'aborted') {
      showToast(`Microphone status: ${code}. Check browser microphone permission or type directly.`);
    }
  };

  speechRec.onend = () => {
    isListening = false;
    micBtn.classList.remove('listening');
    micBtn.textContent = 'Speak English (Mic)';
  };

  micBtn.addEventListener('click', () => {
    if (isListening) {
      speechRec.stop();
    } else {
      try {
        speechRec.start();
      } catch {
        speechRec.stop();
      }
    }
  });
}

async function boot() {
  // Sample English chips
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

  // Simulated SLR preview chips (Right panel)
  const slrContainer = $('slr-samples');
  SLR_SIMULATED_STREAMS.forEach((s, idx) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sample-chip' + (idx === 0 ? ' active' : '');
    b.textContent = s.label;
    b.addEventListener('click', () => selectSlrSample(idx));
    slrContainer?.appendChild(b);
  });
  selectSlrSample(0);

  // Direction focus tabs
  document.querySelectorAll('.dir-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const dir = tab.dataset.dir || 'en2asl';
      document.querySelectorAll('.dir-tab').forEach((t) => t.classList.toggle('active', t === tab));
      if ($('bridge-grid')) $('bridge-grid').dataset.focus = dir;
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    });
  });

  // Translate triggers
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

  // Download .smid in Expert mode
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

  // Transport controls
  $('en-play')?.addEventListener('click', () => {
    playing = !playing;
    $('en-play').textContent = playing ? 'Pause' : 'Play';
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

  // Right-panel stubs & TTS preview
  $('btn-cam-stub')?.addEventListener('click', () => {
    showToast('On-device MediaPipe webcam landmark tracking wires into this right-hand stage in the next phase!');
  });
  $('btn-vid-stub')?.addEventListener('click', () => {
    showToast('Local sign video upload & ONNX GISLR-250 recognition wire into this right-hand stage next!');
  });
  $('btn-tts-preview')?.addEventListener('click', () => {
    const raw = ($('slr-english')?.textContent || '').replace(/^"+|"+$/g, '').trim();
    if (!raw) return;
    if ('speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined') {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(raw);
      u.lang = 'en-US';
      u.rate = 0.95;
      window.speechSynthesis.speak(u);
      showToast(`Speaking aloud: "${raw}"`);
    } else {
      showToast(`Speech preview: "${raw}"`);
    }
  });

  // UI Mode persistence
  $('ui-edu')?.addEventListener('click', () => applyUiMode('education'));
  $('ui-exp')?.addEventListener('click', () => applyUiMode('expert'));
  $('banner-to-edu')?.addEventListener('click', () => applyUiMode('education'));

  const params = new URLSearchParams(location.search);
  let initialMode = 'education';
  const qUi = params.get('ui');
  if (qUi === 'expert' || qUi === 'education') {
    initialMode = qUi;
  } else {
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

  // Boot 3D Studio-Clay Signer inside #en-stage
  avatar = await createAvatar($('en-stage'), 0xff9d4c, 'en-load');
  await runTranslation($('en-input')?.value || EVERYDAY_ENGLISH_SAMPLES[0].text);

  let lastFrame = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;

    if (playing && score && totalTicks > 0) {
      currentTick += dt * score.ppqn * playbackRate;
      if (currentTick > totalTicks) currentTick -= totalTicks;
    }

    if (score && avatar) {
      const note = activeNote(currentTick);
      const cc11 = sampleCC(11, currentTick);
      const cc71 = sampleCC(71, currentTick, 64);
      const nowSec = now / 1000;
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
        avatar.setPose(phraseClip, tSec, expression, nowSec, cc11, 'bridge-expressive', null, strokeInfo, cc71);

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
          $('en-now-meta').textContent = `${display.source} · mask=${n.selected_fingers} · loc=${n.major_location}`;
        }

        document.querySelectorAll('#gb-tokens .g-tok-btn').forEach((btn) => {
          btn.classList.toggle('active', Number(btn.dataset.seg) === activeIdx);
        });
      } else {
        avatar.setPose(null, 0, expression, nowSec, cc11, null, null, null, cc71);
      }

      if ($('en-scrub')) $('en-scrub').value = String(Math.round((currentTick / totalTicks) * 1000));
      if ($('en-clock')) {
        $('en-clock').textContent = `${(currentTick / score.ppqn).toFixed(2)} / ${(totalTicks / score.ppqn).toFixed(2)}s`;
      }
    }

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

boot();
