// Two-Way Sign & Speech Bridge — Phase 1 Interactive Workspace Scaffold.
// Tomorrow's Phase 2–4 modules (`english_to_asl.js`, MediaPipe Tasks Vision,
// and ONNX Runtime Web GISLR/ASLFR) plug directly into the slots wired below.

const $ = (id) => document.getElementById(id);

const EN_TO_ASL_SAMPLES = [
  {
    label: 'Where are you going?',
    english: 'Where are you going?',
    tokens: ['YOU', 'GO', 'WHERE?'],
    studioSeq: 'YOU -> GO -> WHERE?',
    face: 'Furrowed Brows (Wh-Question)',
    why: 'ASL drops the helper verb "are", converts "going" to its root sign GO, and moves the Wh-question word WHERE to the end with furrowed eyebrows.',
    trace: 'Rules: [drop AUX: are] -> [lemmatize: going => GO] -> [wh-final: WHERE] + CH3 CC21_BROW_FURROW=118',
  },
  {
    label: 'Nice to meet you!',
    english: 'Nice to meet you!',
    tokens: ['HELLO', 'NICE', 'MEET', 'YOU'],
    studioSeq: 'HELLO [warm] -> NICE -> MEET -> YOU',
    face: 'Warm Greeting Expression',
    why: 'ASL drops the infinitive marker "to" and signs NICE -> MEET -> YOU smoothly in natural Subject-Verb-Object order.',
    trace: 'Rules: [phrase-idiom / drop PART: to] -> [SVO preserved] + CH2 CC71_TENSION=52 (warm legato)',
  },
  {
    label: 'Please repeat slowly',
    english: 'Please say that again slowly.',
    tokens: ['PLEASE', 'AGAIN [slow]'],
    studioSeq: 'PLEASE [calm] -> AGAIN [slow]',
    face: 'Polite Calm Expression',
    why: 'Everyday ASL condenses "say that again" into AGAIN and expresses "slowly" directly through a calmer movement speed rather than a separate filler word.',
    trace: 'Rules: [idiom: say again => AGAIN] -> [manner-adverb: slowly => CC11=44, CC71=38]',
  },
  {
    label: 'Do you want help?',
    english: 'Do you want help?',
    tokens: ['YOU', 'WANT', 'HELP?'],
    studioSeq: 'YOU -> WANT -> HELP?',
    face: 'Raised Brows (Yes/No Question)',
    why: 'ASL drops "Do" and keeps Subject-Verb-Object order — raising the eyebrows is what turns the statement into a Yes/No question.',
    trace: 'Rules: [drop do-support: Do] -> [SVO preserved] + CH3 CC20_BROW_RAISE=114',
  },
  {
    label: "I don't know",
    english: "I don't know.",
    tokens: ['ME', 'KNOW', 'NO'],
    studioSeq: 'ME -> KNOW -> NO [shake]',
    face: 'Gentle Head Shake (Negation)',
    why: 'First-person "I" maps to pointing at yourself (ME), "do" is omitted, and negation is placed after the verb with a synchronized head shake.',
    trace: 'Rules: [expand contraction: do not] -> [drop AUX: do] -> [pronoun: I => ME] -> [negation-final: NO] + CH3 CC22_HEAD_YAW shake',
  },
];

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
    label: 'ME + KNOW + NO (Head Shake)',
    tokens: ['ME', 'KNOW', 'NO'],
    face: 'Head Shake (Negation)',
    english: '"I do not know."',
    note: 'Post-verbal negation sign combined with horizontal head yaw oscillation reconstructs negative English phrasing.',
    trace: 'GISLR-250: ME (0.96), KNOW (0.90), NO (0.94) + Head yaw oscillation detected (CC22_HEAD_YAW)',
  },
];

let uiMode = 'education';
let activeEnIdx = 0;
let activeSlrIdx = 0;

function showToast(msg) {
  const el = $('bridge-toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.remove('show'), 4200);
}

function renderTokens(container, tokens) {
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
    span.className = 'g-tok';
    span.textContent = tok;
    container.appendChild(span);
  });
}

function previewSimpleHeuristic(rawText) {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return EN_TO_ASL_SAMPLES[0];

  const exact = EN_TO_ASL_SAMPLES.find(
    (s) => s.english.toLowerCase() === trimmed.toLowerCase()
  );
  if (exact) return exact;

  // Lightweight preview fallback before tomorrow's full compromise + ZurichNLP engine plugs in:
  const isQuestion = trimmed.endsWith('?');
  const cleaned = trimmed
    .replace(/[^\w\s']/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const stop = new Set(['a', 'an', 'the', 'am', 'is', 'are', 'was', 'were', 'do', 'does', 'did', 'to']);
  const whSet = new Set(['where', 'what', 'who', 'when', 'why', 'how']);
  const timeSet = new Set(['today', 'tomorrow', 'yesterday', 'now', 'tonight', 'morning', 'night']);
  const mapWord = {
    i: 'ME', my: 'ME', me: 'ME',
    going: 'GO', goes: 'GO', went: 'GO',
    wants: 'WANT', wanted: 'WANT',
    helping: 'HELP', helps: 'HELP',
    learning: 'LEARN', learned: 'LEARN',
    working: 'WORK', works: 'WORK',
    meeting: 'MEET',
    thanks: 'THANK_YOU',
    repeat: 'AGAIN',
  };

  const timeFront = [];
  const whEnd = [];
  const core = [];

  for (const w of cleaned) {
    const low = w.toLowerCase();
    if (low === "don't" || low === "doesn't" || low === 'not') {
      core.push('NO');
      continue;
    }
    if (low === "i'm") {
      core.push('ME');
      continue;
    }
    if (stop.has(low)) continue;
    const norm = mapWord[low] || low.toUpperCase();
    if (timeSet.has(low)) {
      timeFront.push(norm);
    } else if (isQuestion && whSet.has(low)) {
      whEnd.push(norm);
    } else {
      core.push(norm);
    }
  }

  const ordered = [...timeFront, ...core, ...whEnd];
  if (ordered.length === 0) ordered.push('HELLO');
  if (isQuestion) {
    ordered[ordered.length - 1] = `${ordered[ordered.length - 1]}?`;
  }

  const hasWh = whEnd.length > 0;
  const hasNeg = ordered.includes('NO');
  const face = hasWh
    ? 'Furrowed Brows (Wh-Question)'
    : isQuestion
      ? 'Raised Brows (Yes/No Question)'
      : hasNeg
        ? 'Gentle Head Shake (Negation)'
        : 'Natural Statement Face';

  return {
    english: trimmed,
    tokens: ordered,
    studioSeq: ordered.join(' -> '),
    face,
    why: 'Preview reorder drops English articles/be-verbs, fronts time words, and places Wh-question words at the end. Full vocabulary & idiom rules plug in during Phase 2.',
    trace: `Scaffold preview -> [${ordered.join(' -> ')}] (Full compromise + ZurichNLP MIT rule engine wires up in Phase 2)`,
  };
}

function updateEnPreview(plan) {
  renderTokens($('gb-tokens'), plan.tokens);
  if ($('gb-face')) $('gb-face').textContent = plan.face;
  if ($('gb-why')) $('gb-why').textContent = plan.why;
  if ($('gb-trace')) $('gb-trace').textContent = plan.trace;
  if ($('btn-open-studio')) {
    $('btn-open-studio').href = `./index.html?ui=${encodeURIComponent(uiMode)}&seq=${encodeURIComponent(plan.studioSeq)}`;
  }
}

function selectEnSample(idx) {
  activeEnIdx = idx;
  const sample = EN_TO_ASL_SAMPLES[idx] || EN_TO_ASL_SAMPLES[0];
  if ($('en-input')) $('en-input').value = sample.english;
  document.querySelectorAll('#en-samples .sample-chip').forEach((btn, i) => {
    btn.classList.toggle('active', i === idx);
  });
  updateEnPreview(sample);
}

function selectSlrSample(idx) {
  activeSlrIdx = idx;
  const item = SLR_SIMULATED_STREAMS[idx] || SLR_SIMULATED_STREAMS[0];
  document.querySelectorAll('#slr-samples .sample-chip').forEach((btn, i) => {
    btn.classList.toggle('active', i === idx);
  });
  renderTokens($('slr-tokens'), item.tokens);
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

  if ($('hdr-title')) $('hdr-title').textContent = isEdu ? 'Live Two-Way Bridge' : 'Bidirectional English ↔ SignMIDI Bridge';
  if ($('nav-studio')) $('nav-studio').textContent = isEdu ? 'Studio' : 'Studio (A/B + Piano Roll)';
  if ($('nav-examples')) $('nav-examples').textContent = isEdu ? 'Learn Examples' : 'Worked Examples';
  if ($('nav-symbols')) $('nav-symbols').textContent = isEdu ? 'Hand Explorer' : 'Symbol Lab';
  if ($('nav-bridge')) $('nav-bridge').textContent = isEdu ? 'Live Bridge' : 'Live Bridge (Preview)';

  const currentPlan = previewSimpleHeuristic($('en-input')?.value || '');
  if ($('btn-open-studio')) {
    $('btn-open-studio').href = `./index.html?ui=${encodeURIComponent(uiMode)}&seq=${encodeURIComponent(currentPlan.studioSeq)}`;
  }

  if (persist) {
    try { sessionStorage.setItem('signmidi_ui_mode', uiMode); } catch {}
  }
}

function init() {
  const enContainer = $('en-samples');
  EN_TO_ASL_SAMPLES.forEach((s, idx) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sample-chip';
    b.textContent = s.label;
    b.addEventListener('click', () => selectEnSample(idx));
    enContainer?.appendChild(b);
  });

  const slrContainer = $('slr-samples');
  SLR_SIMULATED_STREAMS.forEach((s, idx) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sample-chip';
    b.textContent = s.label;
    b.addEventListener('click', () => selectSlrSample(idx));
    slrContainer?.appendChild(b);
  });

  $('btn-preview-gloss')?.addEventListener('click', () => {
    document.querySelectorAll('#en-samples .sample-chip').forEach((b) => b.classList.remove('active'));
    updateEnPreview(previewSimpleHeuristic($('en-input')?.value || ''));
  });

  $('en-input')?.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey || !e.shiftKey) && e.key === 'Enter') {
      e.preventDefault();
      $('btn-preview-gloss')?.click();
    }
  });

  $('btn-mic-stub')?.addEventListener('click', () => {
    showToast('Browser Web Speech microphone input is scheduled for Phase 2 wiring tomorrow.');
  });
  $('btn-cam-stub')?.addEventListener('click', () => {
    showToast('On-device MediaPipe webcam landmark tracking is scheduled for Phase 3 wiring (100% local, no video upload).');
  });
  $('btn-vid-stub')?.addEventListener('click', () => {
    showToast('Local video clip recognition (MediaPipe + ONNX GISLR-250) is scheduled for Phase 3–4 wiring.');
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
      showToast(`Speech preview: "${raw}" (Web Speech Synthesis unavailable in this browser).`);
    }
  });

  document.querySelectorAll('.dir-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const dir = tab.dataset.dir || 'both';
      document.querySelectorAll('.dir-tab').forEach((t) => t.classList.toggle('active', t === tab));
      if ($('bridge-grid')) $('bridge-grid').dataset.focus = dir;
    });
  });

  $('ui-edu')?.addEventListener('click', () => applyUiMode('education'));
  $('ui-exp')?.addEventListener('click', () => applyUiMode('expert'));
  $('banner-to-edu')?.addEventListener('click', () => applyUiMode('education'));

  const params = new URLSearchParams(location.search);
  const qUi = params.get('ui');
  let initialMode = 'education';
  if (qUi === 'expert' || qUi === 'education') {
    initialMode = qUi;
  } else {
    try {
      const saved = sessionStorage.getItem('signmidi_ui_mode');
      if (saved === 'expert' || saved === 'education') initialMode = saved;
    } catch {}
  }

  selectEnSample(0);
  selectSlrSample(0);
  applyUiMode(initialMode, false);
}

init();
