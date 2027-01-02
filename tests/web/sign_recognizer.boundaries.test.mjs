// Boundary / contract tests for the pure-JS sign stack (no browser required):
//   web/sign_recognizer.js  ~ normalization, descriptors, classifier, streaming, overlay
//   web/asl_to_english.js   ~ facial grammar resolution + English reconstruction
//   web/sample_sign_clips.js ~ the 6 bundled CC0/ASL-LEX library clips (fixtures)
//
// Run:  node --test tests/web/
// The numeric reference values below were captured from the current implementation and are
// pinned on purpose: they document the exact behaviour (including the known-weak live-video
// baseline in "video mode", which is expected to drift once the V2 live path improves).

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import {
  SIGN_PROTOTYPES,
  setClassifierModel,
  getClassifierStatus,
  loadClassifierModel,
  normalizeLandmarkFrame,
  extractHandFeatures,
  extractStrokeDescriptorV2,
  extractStrokeDescriptor,
  classifySignWindow,
  summarizeUtteranceFacialGrammar,
  analyzeLandmarkStream,
  SignStreamRecognizer,
  drawLandmarkOverlay,
} from '../../web/sign_recognizer.js';
import { reconstructEnglishFromASL, resolveFacialGrammar } from '../../web/asl_to_english.js';
import { SIGN_LIBRARY_CLIPS } from '../../web/sample_sign_clips.js';

const require = createRequire(import.meta.url);
const classifierJson = JSON.parse(readFileSync(require.resolve('../../web/sign_classifier_v2.json'), 'utf8'));

// Captured BEFORE the model is loaded so we can assert the pre-load state.
const statusBeforeLoad = getClassifierStatus();
setClassifierModel(null); // no-op on an empty cache
const model = await loadClassifierModel();

const c0 = SIGN_LIBRARY_CLIPS[0];
const c1 = SIGN_LIBRARY_CLIPS[1];

const round = (v, d = 3) => +v.toFixed(d);
const hasFiniteConfidence = (res) => {
  assert.equal(typeof res.confidence, 'number', 'confidence must be numeric');
  assert.ok(Number.isFinite(res.confidence), `confidence must be finite, got ${res.confidence}`);
  if ('rawTopProb' in res) assert.ok(Number.isFinite(res.rawTopProb), 'rawTopProb must be finite');
  if ('centroidCos' in res) assert.ok(Number.isFinite(res.centroidCos), 'centroidCos must be finite');
};

function runStream(frames, opts = {}) {
  const tokens = [];
  const unknowns = [];
  const metrics = [];
  const rec = new SignStreamRecognizer({
    ...opts,
    onToken: (tok) => tokens.push({ gloss: tok.gloss, confidence: tok.confidence, time: round(tok.time) }),
    onUnknown: (tok) => unknowns.push({ raw: tok.rawTopGloss, time: round(tok.time), confidence: tok.confidence }),
    onLiveMetrics: (m) => metrics.push(m),
  });
  for (const fr of frames) rec.pushFrame(fr);
  const fin = rec.flush();
  return { tokens, unknowns, metrics, fin, rec };
}

// =============================================================================
// 1. Classifier model loader
// =============================================================================
test('classifier status before load, invalid model objects, and loaded metadata', async () => {
  // Captured at module evaluation, before the top-level `loadClassifierModel()` call resolves.
  assert.deepEqual(statusBeforeLoad, { loaded: false, version: 'legacy-prototypes-76', classes: SIGN_PROTOTYPES.length });
  assert.equal(SIGN_PROTOTYPES.length, 76);

  // Invalid objects are ignored and must not flip the status.
  assert.equal(setClassifierModel(null), null);
  assert.equal(setClassifierModel({ classes: [] }), null);
  assert.equal(setClassifierModel('not-a-model'), null);
  // NOTE: the module-level model is already loaded by now, so the status stays 'loaded'.
  assert.equal(getClassifierStatus().loaded, true);

  assert.equal(model.version, 'v2-asl-citizen-50');
  assert.equal(model.dim, 170);
  assert.equal(model.classes.length, 50);
  assert.equal(model.zScale, 0);
  assert.deepEqual(model.oovThreshold, { minProb: 0.38, minCos: 0.27 });
  assert.deepEqual(getClassifierStatus(), {
    loaded: true,
    version: 'v2-asl-citizen-50',
    classes: 50,
    cvTop1: 0.875,
    cvTop3: 0.9668,
    oovAuroc: 0.8044,
  });

  // Second load returns the same cached instance (no refetch / reparse).
  assert.equal(await loadClassifierModel(), model);
  // Passing an object directly also returns a usable cached model.
  assert.equal(await loadClassifierModel(model), model);

  // On-disk JSON shape matches what the runtime expects.
  assert.equal(classifierJson.dim, 170);
  assert.equal(classifierJson.W.length, 8500);
  assert.equal(classifierJson.mean.length, 170);
  assert.equal(classifierJson.std.length, 170);
  assert.equal(classifierJson.b.length, 50);
  assert.equal(classifierJson.centroids.length, 50);
});

// =============================================================================
// 2. Descriptor / normalization defensive guards
// =============================================================================
test('descriptor dimensions and empty-input guards (170-dim V2, 56-dim legacy)', () => {
  const v2Empty = extractStrokeDescriptorV2([]);
  const v1Empty = extractStrokeDescriptor([]);
  assert.equal(v2Empty.vec.length, 170);
  assert.ok(v2Empty.vec.every((x) => x === 0));
  assert.equal(v1Empty.vec.length, 56);
  assert.ok(v1Empty.vec.every((x) => x === 0));
  assert.deepEqual(v2Empty.diagnostics, {
    twoHanded: false, leftDominant: false, zone: 'REST', curls: [0, 0, 0, 0, 0],
    path2d: 0, oscX: 0, circularity: 0, handsSeen: 0,
  });
  assert.deepEqual(v1Empty.diagnostics, v2Empty.diagnostics);

  // Non-array inputs behave like empty windows instead of throwing.
  for (const bad of [null, undefined, 'x', 42, {}]) {
    assert.equal(extractStrokeDescriptorV2(bad).vec.length, 170);
    assert.equal(extractStrokeDescriptor(bad).vec.length, 56);
  }

  // A frame object with nothing in it still produces finite descriptors of the right length.
  const degen = [{ t: 0 }];
  const d2 = extractStrokeDescriptorV2(degen);
  const d1 = extractStrokeDescriptor(degen);
  assert.equal(d2.vec.length, 170);
  assert.equal(d1.vec.length, 56);
  assert.equal(d2.diagnostics.handsSeen, 0);
  assert.equal(d1.diagnostics.handsSeen, 0);
  assert.ok(d2.vec.every(Number.isFinite));
  assert.ok(d1.vec.every(Number.isFinite));

  // Empty pose object still fine.
  const withHand = [{ t: 0, pose: {}, rightHand: c0.frames[20].rightHand }];
  assert.equal(extractStrokeDescriptorV2(withHand).vec.length, 170);
  assert.equal(extractStrokeDescriptorV2(withHand).diagnostics.handsSeen, 1);
});

test('normalizeLandmarkFrame(null) returns a neutral rest skeleton and clamps aspect / z', () => {
  const rest = normalizeLandmarkFrame(null);
  assert.equal(rest.rh, null);
  assert.equal(rest.lh, null);
  assert.equal(rest.rwPose, null);
  assert.equal(rest.lwPose, null);
  assert.equal(rest.sw, 0.28);
  assert.equal(rest.t, 0);
  assert.deepEqual(rest.mid, [0.5, 0.34, 0]);
  assert.ok(Math.abs(rest.nose[0]) < 1e-12);
  assert.ok(Math.abs(rest.nose[1] - 0.46428571428571436) < 1e-12);
  assert.ok(Math.abs(rest.nose[2] - 0.17857142857142858) < 1e-12);

  // Aspect gate: implausible / non-finite aspect ratios fall back to the 0.6 default width.
  const shoulders = { leftShoulder: [0.8, 0.3, 0], rightShoulder: [0.2, 0.3, 0], nose: [0.5, 0.1, 0] };
  const sw = (aspect) => normalizeLandmarkFrame({ aspect, pose: shoulders }).sw;
  for (const a of [0, -1, Number.NaN, Infinity, 0.2, 5, 100, 'wide', null, undefined]) {
    assert.ok(Math.abs(sw(a) - 0.6) < 1e-12, `aspect ${String(a)} should clamp to 0.6, got ${sw(a)}`);
  }
  assert.ok(Math.abs(sw(0.21) - 0.126) < 1e-12);
  assert.ok(Math.abs(sw(4.99) - 2.994) < 1e-12);
  assert.ok(Math.abs(sw(2) - 1.2) < 1e-12);

  // Hand z is clamped to the shoulder-relative range regardless of huge raw z.
  const clamped = normalizeLandmarkFrame({
    pose: { leftShoulder: [0.64, 0.34, 0], rightShoulder: [0.36, 0.34, 0] },
    rightHand: Array.from({ length: 21 }, () => [0.5, 0.5, 50]),
  }, 3.0);
  assert.equal(clamped.rh[0][2], -3.5);
});

// =============================================================================
// 3. Library mode: bundled clips classify exactly (these are the demo/QA fixtures)
// =============================================================================
const EXPECTED_LIBRARY = [
  {
    id: 'tomorrow_you_go_where',
    tokens: [['TOMORROW', 0.99, 0.95], ['YOU', 0.87, 1.75], ['GO', 0.99, 2.8], ['WHERE', 0.89, 3.55]],
    cue: 'brow_furrow',
  },
  {
    id: 'me_understand_not',
    tokens: [['ME', 0.95, 0.9], ['UNDERSTAND', 0.97, 1.85], ['NOT', 0.96, 2.75]],
    cue: 'head_shake',
  },
  {
    id: 'you_tired_question',
    tokens: [['YOU', 0.87, 0.85], ['TIRED', 0.99, 1.85]],
    cue: 'brow_raise',
  },
  {
    id: 'yesterday_who_call_you',
    tokens: [['YESTERDAY', 0.97, 0.95], ['WHO', 0.98, 1.85], ['CALL', 0.91, 2.75], ['YOU', 0.87, 3.55]],
    cue: 'brow_furrow',
  },
  {
    id: 'you_want_coffee_which_water',
    tokens: [['YOU', 0.87, 0.85], ['WANT', 0.97, 1.8], ['COFFEE', 0.96, 2.75], ['WHICH', 0.97, 3.65], ['WATER', 0.99, 4.55]],
    cue: 'brow_raise',
  },
  {
    id: 'hello_me_name_amy',
    tokens: [['HELLO', 0.78, 0.85], ['ME', 0.93, 1.8], ['NAME', 0.91, 2.7], ['#A', 0.93, 3.65], ['#M', 0.93, 4.55], ['#Y', 0.94, 5.45]],
    cue: 'neutral',
  },
];

test('library mode: all 6 bundled clips -> exact tokens, facial cue and English', () => {
  assert.equal(SIGN_LIBRARY_CLIPS.length, 6);
  for (let i = 0; i < SIGN_LIBRARY_CLIPS.length; i++) {
    const clip = SIGN_LIBRARY_CLIPS[i];
    const exp = EXPECTED_LIBRARY[i];
    assert.equal(clip.id, exp.id);
    const r = runStream(clip.frames, { mode: 'library', zScale: 1.0 });
    assert.deepEqual(r.tokens.map((t) => [t.gloss, t.confidence, t.time]), exp.tokens, `clip ${i} tokens`);
    assert.equal(r.unknowns.length, 0, `clip ${i} must not emit unknowns`);
    assert.equal(r.fin.facial.cue, exp.cue, `clip ${i} facial cue`);
    assert.deepEqual(r.fin.facial, { cue: exp.cue, cc20: r.fin.facial.cc20, cc21: r.fin.facial.cc21, headShake: r.fin.facial.headShake });

    const eng = reconstructEnglishFromASL(r.fin.tokens, {
      facialCue: r.fin.facial.cue,
      cc: { cc20: r.fin.facial.cc20, cc21: r.fin.facial.cc21 },
      headShake: r.fin.facial.headShake,
    });
    assert.equal(eng.english, clip.expectedEnglish, `clip ${i} English`);
  }
  // Facial channel values for the two eyebrow-only / shake clips.
  assert.deepEqual(summarizeUtteranceFacialGrammar(SIGN_LIBRARY_CLIPS[0].frames), { cue: 'brow_furrow', cc20: 64, cc21: 126, headShake: 0 });
  assert.deepEqual(summarizeUtteranceFacialGrammar(SIGN_LIBRARY_CLIPS[2].frames), { cue: 'brow_raise', cc20: 126, cc21: 64, headShake: 0 });
  assert.deepEqual(summarizeUtteranceFacialGrammar(SIGN_LIBRARY_CLIPS[4].frames), { cue: 'brow_raise', cc20: 126, cc21: 64, headShake: 0 });
});

// =============================================================================
// 4. Live "video mode" baseline (KNOWN WEAK — pinned so regressions/improvements are visible)
// =============================================================================
// Bundled clips replayed at 30 fps through the video recognizer (zScale 0.45, rejectUnknown)
// currently produce far fewer / wrong tokens. These raw-V2 predictions are the honest
// baseline of the live path; the library path above is unaffected.
const VIDEO_BASELINE = [
  { tokens: [], unk: ['DEAF@1.233', 'WHAT@2.433'] },
  { tokens: ['WHO@0.667', 'UNDERSTAND@1.3'], unk: ['HOME@1.9'] },
  { tokens: ['SLOW@1.3'], unk: ['CALL@0.633'] },
  { tokens: ['WHO@1.3'], unk: ['NOT@0.7', 'DEAF@2.433'] },
  { tokens: ['WATER@3.1'], unk: ['CALL@0.633', 'BOOK@1.267', 'HOW@1.9', 'HOW@2.5'] },
  { tokens: ['HELLO@0.633', 'WHO@1.267', 'NAME@1.867'], unk: ['NO@2.5', 'NO@3.1', 'DRINK@3.7'] },
];

test('video mode baseline on bundled clips (documents current weak live accuracy)', () => {
  for (let i = 0; i < SIGN_LIBRARY_CLIPS.length; i++) {
    const clip = SIGN_LIBRARY_CLIPS[i];
    const frames = clip.frames.map((f, k) => ({ ...f, t: k / 30 }));
    const r = runStream(frames, { mode: 'video', zScale: 0.45 });
    assert.deepEqual(r.tokens.map((t) => `${t.gloss}@${t.time}`), VIDEO_BASELINE[i].tokens, `video clip ${i} tokens`);
    assert.deepEqual(r.unknowns.map((u) => `${u.raw}@${u.time}`), VIDEO_BASELINE[i].unk, `video clip ${i} unknowns`);
    assert.equal(r.fin.facial.cue, EXPECTED_LIBRARY[i].cue, `video clip ${i} facial still correct`);
  }
});

// =============================================================================
// 5. Empty / NaN / no-hand inputs: never crash, never emit NaN confidence
// =============================================================================
test('empty windows: V2 and legacy return a well-formed [UNKNOWN] verdict', () => {
  for (const empty of [[], null, undefined]) {
    const v2 = classifySignWindow(empty);
    assert.deepEqual(v2, {
      gloss: '[UNKNOWN]', unknown: true, confidence: 0, rawTopGloss: null, rawTopProb: 0, centroidCos: 0,
      engine: 'v2-asl-citizen-50', topCandidates: [],
      diagnostics: {
        twoHanded: false, leftDominant: false, zone: 'REST', curls: [0, 0, 0, 0, 0],
        path2d: 0, oscX: 0, circularity: 0, handsSeen: 0, reason: 'empty-window',
      },
    });
    hasFiniteConfidence(v2);

    const legacy = classifySignWindow(empty, { useLegacy: true });
    assert.equal(legacy.gloss, '[UNKNOWN]');
    assert.equal(legacy.unknown, true);
    assert.equal(legacy.confidence, 0);
    assert.equal(legacy.engine, 'legacy-prototypes-76');
    assert.deepEqual(legacy.topCandidates, []);
    assert.equal(legacy.diagnostics.reason, 'empty-window');
    hasFiniteConfidence(legacy);
  }
});

test('analyzeLandmarkStream on missing/empty input returns an empty result', () => {
  const empty = { tokens: [], facial: { cue: 'neutral', cc20: 64, cc21: 64, headShake: 0 }, segments: [] };
  assert.deepEqual(analyzeLandmarkStream(undefined), empty);
  assert.deepEqual(analyzeLandmarkStream(null), empty);
  assert.deepEqual(analyzeLandmarkStream([]), empty);
});

test('NaN hand coordinates -> [UNKNOWN] with reason non-finite-features (both engines)', () => {
  const nanFrames = c0.frames.map((f) => ({ ...f, rightHand: f.rightHand.map((p) => [Number.NaN, p[1], p[2]]) }));

  const v2 = classifySignWindow(nanFrames, { zScale: 0.45, rejectUnknown: false });
  assert.equal(v2.gloss, '[UNKNOWN]');
  assert.equal(v2.unknown, true);
  assert.equal(v2.confidence, 0);
  assert.equal(v2.rawTopGloss, null);
  assert.equal(v2.rawTopProb, 0);
  assert.equal(v2.centroidCos, 0);
  assert.equal(v2.engine, 'v2-asl-citizen-50');
  assert.deepEqual(v2.topCandidates, []);
  assert.equal(v2.diagnostics.reason, 'non-finite-features');
  assert.equal(v2.diagnostics.handsSeen, 76);
  hasFiniteConfidence(v2);

  const legacy = classifySignWindow(nanFrames, { useLegacy: true, rejectUnknown: true });
  assert.equal(legacy.gloss, '[UNKNOWN]');
  assert.equal(legacy.unknown, true);
  assert.equal(legacy.confidence, 0);
  assert.equal(legacy.engine, 'legacy-prototypes-76');
  assert.equal(legacy.diagnostics.reason, 'non-finite-features');
  hasFiniteConfidence(legacy);

  // The streaming path keeps producing [UNKNOWN] tokens (confidence 0, finite) with includeUnknown.
  const r = new SignStreamRecognizer({ mode: 'video', zScale: 0.45, includeUnknown: true });
  const seen = [];
  r.onToken = (t) => seen.push([t.gloss, t.confidence, round(t.time)]);
  for (const f of nanFrames) r.pushFrame(f);
  const fin = r.flush();
  assert.deepEqual(seen, [['[UNKNOWN]', 0, 1.85], ['[UNKNOWN]', 0, 3.65]]);
  assert.deepEqual(fin.tokens.map((t) => [t.gloss, t.confidence]), [['[UNKNOWN]', 0], ['[UNKNOWN]', 0]]);
  assert.ok(fin.tokens.every((t) => Number.isFinite(t.confidence) && t.unknown === true));
});

const poseOnly = Array.from({ length: 20 }, (_, k) => ({
  t: k / 30, aspect: 1,
  pose: {
    leftShoulder: [0.62, 0.34, 0], rightShoulder: [0.38, 0.34, 0], nose: [0.5, 0.2, -0.05],
    leftWrist: [0.7, 0.6, 0.1], rightWrist: [0.3, 0.6, 0.1],
  },
  rightHand: null, leftHand: null, blendshapes: {},
}));

test('pose-only frames (no hands): rejected when rejectUnknown, otherwise reported as raw top-1', () => {
  const v2Reject = classifySignWindow(poseOnly, { zScale: 0.45, rejectUnknown: true });
  assert.equal(v2Reject.gloss, '[UNKNOWN]');
  assert.equal(v2Reject.unknown, true);
  assert.equal(v2Reject.confidence, 0.81);
  assert.equal(v2Reject.rawTopGloss, 'ME');
  assert.equal(v2Reject.rawTopProb, 0.81);
  assert.equal(v2Reject.centroidCos, 0.478);
  assert.equal(v2Reject.engine, 'v2-asl-citizen-50');
  assert.deepEqual(v2Reject.topCandidates, [
    { gloss: 'ME', confidence: 0.81 }, { gloss: 'NO', confidence: 0.06 }, { gloss: 'WHERE', confidence: 0.04 },
  ]);
  assert.equal(v2Reject.diagnostics.handsSeen, 0);
  hasFiniteConfidence(v2Reject);

  // Without rejectUnknown the model's confidence is still reported (consumers must check `unknown`).
  const v2Raw = classifySignWindow(poseOnly, { zScale: 0.45 });
  assert.equal(v2Raw.gloss, 'ME');
  assert.equal(v2Raw.unknown, false);
  assert.equal(v2Raw.confidence, 0.81);

  const legacyReject = classifySignWindow(poseOnly, { useLegacy: true, rejectUnknown: true });
  assert.equal(legacyReject.gloss, '[UNKNOWN]');
  assert.equal(legacyReject.unknown, true);
  assert.equal(legacyReject.confidence, 0);
  assert.equal(legacyReject.rawTopGloss, null);
  assert.equal(legacyReject.rawTopProb, 0);
  assert.equal(legacyReject.engine, 'legacy-prototypes-76');
  assert.equal(legacyReject.diagnostics.reason, 'no-hands');
  assert.equal(legacyReject.diagnostics.handsSeen, 0);
  hasFiniteConfidence(legacyReject);

  const legacyRaw = classifySignWindow(poseOnly, { useLegacy: true });
  assert.equal(legacyRaw.gloss, 'BATHROOM');
  assert.equal(legacyRaw.unknown, false);
  assert.equal(legacyRaw.confidence, 0.49);
  assert.deepEqual(legacyRaw.topCandidates.map((c) => c.gloss), ['BATHROOM', 'SORRY', 'YESTERDAY']);

  // A webcam stream of 30 pose-only frames never emits a token or a false "unknown".
  const webcamPose = Array.from({ length: 30 }, (_, k) => ({ ...poseOnly[k % poseOnly.length], t: k / 30 }));
  const r = runStream(webcamPose, { mode: 'webcam', zScale: 0.45, includeUnknown: true });
  assert.deepEqual(r.tokens, []);
  assert.deepEqual(r.unknowns, []);
  assert.equal(r.metrics.length, 30);
});

test('rest-only frames (no hands): inactive, REST zone, zero wrist speed, nothing emitted', () => {
  const noHands = Array.from({ length: 12 }, (_, k) => ({
    t: k / 30,
    pose: { leftShoulder: [0.62, 0.34, 0], rightShoulder: [0.38, 0.34, 0], nose: [0.5, 0.2, -0.05] },
    rightHand: null, leftHand: null, blendshapes: {},
  }));
  const r = runStream(noHands, { mode: 'webcam', zScale: 0.45 });
  assert.deepEqual(r.tokens, []);
  assert.deepEqual(r.unknowns, []);
  assert.equal(r.metrics.length, 12);
  assert.ok(r.metrics.every((m) => m.isActive === false && m.zone === 'REST' && m.wristSpeed === 0));
  assert.ok(r.metrics.every((m) => m.facial.cue === 'neutral'));
});

// =============================================================================
// 6. Short windows, single-hand, truncated hands, degenerate frames
// =============================================================================
test('windows with < 4 frames are rejected by V2 (low raw probability) and accepted by legacy', () => {
  for (const n of [1, 2, 3]) {
    const r = classifySignWindow(c0.frames.slice(0, n), { rejectUnknown: true, zScale: 0.45 });
    assert.equal(r.gloss, '[UNKNOWN]', `n=${n}`);
    assert.equal(r.unknown, true);
    assert.equal(r.confidence, 0.55);
    assert.equal(r.rawTopGloss, 'ME');
    assert.equal(r.rawTopProb, 0.548);
    assert.equal(r.centroidCos, 0.425);
    assert.equal(r.diagnostics.handsSeen, n);
    hasFiniteConfidence(r);
  }
  const legacy = classifySignWindow(c0.frames.slice(0, 1), { useLegacy: true });
  assert.equal(legacy.gloss, 'LIKE');
  assert.equal(legacy.unknown, false);
  assert.equal(legacy.confidence, 0.56);
  hasFiniteConfidence(legacy);
});

test('left-hand-only and truncated-hand windows: documented behaviour', () => {
  // Right hand missing but left hand present -> treated as a valid one-handed window (left dominant).
  const leftOnly = c0.frames.slice(20, 32).map((f) => ({ ...f, rightHand: null }));
  const lo = classifySignWindow(leftOnly, { zScale: 0.45 });
  assert.equal(lo.gloss, 'ME');
  assert.equal(lo.unknown, false);
  assert.equal(lo.confidence, 0.5);
  assert.equal(lo.rawTopProb, 0.503);
  assert.equal(lo.centroidCos, 0.388);
  assert.equal(lo.diagnostics.handsSeen, 12);
  assert.equal(lo.diagnostics.leftDominant, true);
  hasFiniteConfidence(lo);

  // A hand with fewer than 21 points is discarded by normalization; with no other hand left the
  // window is effectively hand-less: V2 rejects only when rejectUnknown is on.
  const shortHand = c0.frames.slice(20, 32).map((f) => ({ ...f, rightHand: f.rightHand.slice(0, 10), leftHand: null }));
  assert.equal(normalizeLandmarkFrame(shortHand[0], 0.45).rh, null);
  assert.equal(normalizeLandmarkFrame(shortHand[0], 0.45).lh, null);
  const shReject = classifySignWindow(shortHand, { zScale: 0.45, rejectUnknown: true });
  assert.equal(shReject.gloss, '[UNKNOWN]');
  assert.equal(shReject.unknown, true);
  assert.equal(shReject.confidence, 0.81);
  assert.equal(shReject.rawTopGloss, 'ME');
  assert.equal(shReject.rawTopProb, 0.806);
  assert.equal(shReject.centroidCos, 0.53);
  assert.equal(shReject.diagnostics.handsSeen, 0);
  hasFiniteConfidence(shReject);
  const shRaw = classifySignWindow(shortHand, { zScale: 0.45 });
  assert.equal(shRaw.gloss, 'ME');
  assert.equal(shRaw.unknown, false);
  assert.equal(shRaw.confidence, 0.81);

  // A completely empty frame object still classifies without throwing (raw top-1 ME, finite).
  const degen = classifySignWindow([{ t: 0 }], { zScale: 0.45 });
  assert.equal(degen.gloss, 'ME');
  assert.equal(degen.unknown, false);
  assert.equal(degen.confidence, 0.79);
  assert.equal(degen.rawTopProb, 0.788);
  assert.equal(degen.centroidCos, 0.529);
  assert.equal(degen.diagnostics.handsSeen, 0);
  hasFiniteConfidence(degen);
});

// =============================================================================
// 7. Facial grammar summariser (blendshapes + head-yaw shake detector)
// =============================================================================
const brow = (bs) => summarizeUtteranceFacialGrammar(Array.from({ length: 5 }, () => ({ blendshapes: bs })));
const yawSeq = (ys) => ys.map((y, k) => ({ t: k / 30, blendshapes: {}, headYaw: y }));
const alt = (n, a) => Array.from({ length: n }, (_, k) => a * (k % 2 ? 1 : -1));
const sine = (n, amp, period) => Array.from({ length: n }, (_, k) => amp * Math.sin((k * 2 * Math.PI) / period));

test('facial summary: empty and malformed inputs are neutral, NaN yaw ignored', () => {
  const neutral = { cue: 'neutral', cc20: 64, cc21: 64, headShake: 0 };
  assert.deepEqual(summarizeUtteranceFacialGrammar([]), neutral);
  assert.deepEqual(summarizeUtteranceFacialGrammar([null, undefined]), neutral);
  assert.deepEqual(summarizeUtteranceFacialGrammar(Array.from({ length: 12 }, () => ({ t: 0 }))), neutral);
  assert.deepEqual(summarizeUtteranceFacialGrammar(Array.from({ length: 15 }, () => ({ blendshapes: {}, headYaw: Number.NaN }))), neutral);
});

test('facial summary: head-yaw shake thresholds', () => {
  assert.deepEqual(summarizeUtteranceFacialGrammar(yawSeq(alt(7, 0.4))), { cue: 'neutral', cc20: 64, cc21: 64, headShake: 0 });
  assert.deepEqual(summarizeUtteranceFacialGrammar(yawSeq(alt(8, 0.4))), { cue: 'neutral', cc20: 64, cc21: 64, headShake: 0 });
  assert.deepEqual(summarizeUtteranceFacialGrammar(yawSeq(alt(12, 0.4))), { cue: 'neutral', cc20: 64, cc21: 64, headShake: 0 });
  assert.deepEqual(summarizeUtteranceFacialGrammar(yawSeq(alt(20, 0.4))), { cue: 'neutral', cc20: 64, cc21: 64, headShake: 0 });
  assert.deepEqual(summarizeUtteranceFacialGrammar(yawSeq(alt(20, 0.8))), { cue: 'head_shake', cc20: 64, cc21: 64, headShake: 1 });
  // 3-frame smoothing still sees a shake at period 6/8 frames and amplitude 0.45+.
  assert.deepEqual(summarizeUtteranceFacialGrammar(yawSeq(sine(24, 0.6, 6))), { cue: 'head_shake', cc20: 64, cc21: 64, headShake: 1 });
  assert.deepEqual(summarizeUtteranceFacialGrammar(yawSeq(sine(24, 0.6, 8))), { cue: 'head_shake', cc20: 64, cc21: 64, headShake: 1 });
  assert.deepEqual(summarizeUtteranceFacialGrammar(yawSeq(sine(24, 0.45, 8))), { cue: 'head_shake', cc20: 64, cc21: 64, headShake: 1 });

  // Single spike, monotonic drift and tiny jitter are NOT shakes.
  const spike = [{ blendshapes: {}, headYaw: 0 }, ...Array.from({ length: 15 }, () => ({ blendshapes: {}, headYaw: 0.7 })), { blendshapes: {}, headYaw: 0 }];
  assert.equal(summarizeUtteranceFacialGrammar(spike).cue, 'neutral');
  const drift = Array.from({ length: 20 }, (_, k) => ({ blendshapes: {}, headYaw: Math.min(0.8, k * 0.04) }));
  assert.equal(summarizeUtteranceFacialGrammar(drift).cue, 'neutral');
  assert.equal(summarizeUtteranceFacialGrammar(yawSeq(alt(20, 0.1))).cue, 'neutral');

  // Clip 1 starts with 12 frames of zero yaw; the shake lives later in the clip.
  assert.deepEqual(c1.frames.slice(0, 12).map((f) => f.headYaw), new Array(12).fill(0));
  assert.deepEqual(summarizeUtteranceFacialGrammar(c1.frames), { cue: 'head_shake', cc20: 64, cc21: 64, headShake: 1 });
});

test('facial summary: eyebrow (CC20/CC21) thresholds and tie-break', () => {
  assert.deepEqual(brow({ browInnerUp: 0.6 }), { cue: 'neutral', cc20: 86, cc21: 64, headShake: 0 });
  assert.deepEqual(brow({ browInnerUp: 0.65 }), { cue: 'brow_raise', cc20: 88, cc21: 64, headShake: 0 });
  assert.deepEqual(brow({ browInnerUp: 0.8 }), { cue: 'brow_raise', cc20: 93, cc21: 64, headShake: 0 });
  // Outer brow alone also raises CC20.
  assert.deepEqual(brow({ browOuterUpLeft: 0.8, browOuterUpRight: 0.8 }), { cue: 'brow_raise', cc20: 93, cc21: 64, headShake: 0 });

  assert.deepEqual(brow({ browDownLeft: 0.3, browDownRight: 0.3 }), { cue: 'neutral', cc20: 64, cc21: 86, headShake: 0 });
  assert.deepEqual(brow({ browDownLeft: 0.32, browDownRight: 0.32 }), { cue: 'neutral', cc20: 64, cc21: 87, headShake: 0 });
  assert.deepEqual(brow({ browDownLeft: 0.331, browDownRight: 0.331 }), { cue: 'brow_furrow', cc20: 64, cc21: 88, headShake: 0 });
  assert.deepEqual(brow({ browDownLeft: 0.36, browDownRight: 0.36 }), { cue: 'brow_furrow', cc20: 64, cc21: 90, headShake: 0 });
  assert.deepEqual(brow({ browDownLeft: 0.5, browDownRight: 0.5 }), { cue: 'brow_furrow', cc20: 64, cc21: 100, headShake: 0 });

  // Equal CC20 and CC21: furrow wins the tie.
  assert.deepEqual(brow({ browInnerUp: 0.5, browDownLeft: 0.5, browDownRight: 0.5 }), { cue: 'brow_furrow', cc20: 82, cc21: 100, headShake: 0 });
});

// =============================================================================
// 8. Streaming recogniser: state across repeated clips / segments, dedupe, flush, metrics
// =============================================================================
test('streaming clip twice continues timestamps and re-emits the same 4 tokens', () => {
  const shifted = [...c0.frames, ...c0.frames.map((f) => ({ ...f, t: f.t + 3.85 }))];
  const r = runStream(shifted, { mode: 'library', zScale: 1.0 });
  assert.deepEqual(r.tokens, [
    { gloss: 'TOMORROW', confidence: 0.99, time: 0.95 },
    { gloss: 'YOU', confidence: 0.87, time: 1.75 },
    { gloss: 'GO', confidence: 0.99, time: 2.8 },
    { gloss: 'WHERE', confidence: 0.89, time: 3.55 },
    { gloss: 'TOMORROW', confidence: 0.99, time: 4.8 },
    { gloss: 'YOU', confidence: 0.87, time: 5.6 },
    { gloss: 'GO', confidence: 0.99, time: 6.65 },
    { gloss: 'WHERE', confidence: 0.89, time: 7.4 },
  ]);
  assert.equal(r.fin.tokens.length, 8);
  assert.deepEqual(r.fin.facial, { cue: 'brow_furrow', cc20: 64, cc21: 126, headShake: 0 });
});

test('streaming: repeated identical segment is deduplicated by hold time, then re-emitted', () => {
  const seg = c0.frames.slice(25, 56);
  const rep = [
    ...seg,
    ...seg.map((f) => ({ ...f, t: f.t + 1.5 })),
    ...seg.map((f) => ({ ...f, t: f.t + 3.0 })),
  ];
  const r = runStream(rep, { mode: 'library', zScale: 1.0 });
  assert.deepEqual(r.tokens, [
    { gloss: 'YOU', confidence: 0.87, time: 1.75 },
    { gloss: 'SCHOOL', confidence: 0.42, time: 3.25 },
    { gloss: 'SCHOOL', confidence: 0.42, time: 4.75 },
    { gloss: 'GO', confidence: 0.99, time: 5.7 },
  ]);
});

test('flush() is idempotent, returns the live token array, and does not emit twice', () => {
  const rec = new SignStreamRecognizer({ mode: 'library' });
  for (const f of c0.frames) rec.pushFrame(f);
  const f1 = rec.flush();
  const f2 = rec.flush();
  assert.equal(f1.tokens, f2.tokens);
  assert.equal(f1.tokens.length, 4);
  assert.equal(f1.facial.cue, 'brow_furrow');
  assert.deepEqual(f2.tokens.map((t) => t.gloss), ['TOMORROW', 'YOU', 'GO', 'WHERE']);
});

test('onLiveMetrics fires once per pushed frame with zone/curls/facial snapshot', () => {
  const r = runStream(c0.frames, { mode: 'library', zScale: 1.0 });
  assert.equal(r.metrics.length, c0.frames.length);
  assert.equal(r.metrics.length, 76);
  assert.deepEqual(r.metrics[10], {
    isActive: true, wristHeight: -0.01, wristSpeed: 2.37, zone: '@CHEST/SPACE',
    curls: [0, 0.6, 0.62, 0.61, 0.62],
    facial: { cue: 'neutral', cc20: 64, cc21: 64, headShake: 0 },
  });
});

test('webcam stream: trailing inactive frames flush the buffer once, short bursts are dropped', () => {
  const active = c0.frames.slice(5, 19); // 14 active frames
  const restFrames = (base, startT, n) => Array.from({ length: n }, (_, k) => ({
    ...base[k % base.length],
    t: startT + k / 30,
    rightHand: base[k % base.length].rightHand.map((p) => [p[0], p[1] + 0.9, p[2]]),
    leftHand: base[k % base.length].leftHand.map((p) => [p[0], p[1] + 0.9, p[2]]),
  }));

  // 14 active frames then 8 frames with hands dropped -> commit on inactiveDrop(4), then nothing.
  const long = runStream([...active, ...restFrames(active, active[active.length - 1].t + 1 / 30, 8)], { mode: 'webcam', zScale: 0.45 });
  assert.deepEqual(long.tokens, []);
  assert.equal(long.unknowns.length, 1);
  assert.equal(long.unknowns[0].raw, 'APPLE');
  assert.equal(long.unknowns[0].time, 1);
  assert.equal(long.metrics.length, 22);
  assert.equal(long.metrics.map((m) => (m.isActive ? '1' : '0')).join(''), '1'.repeat(13) + '0'.repeat(9));
  assert.deepEqual([...new Set(long.metrics.map((m) => m.zone))], ['@LOW/WAIST', '@CHEST/SPACE', '@CHIN/FACE']);

  // Only 4 active frames then rest -> below the 5-frame commit minimum, silently dropped.
  const short = active.slice(0, 4);
  const rShort = runStream([...short, ...restFrames(active, short[3].t + 1 / 30, 8)], { mode: 'webcam', zScale: 0.45 });
  assert.deepEqual(rShort.tokens, []);
  assert.deepEqual(rShort.unknowns, []);
  assert.equal(rShort.metrics.length, 12);
});

test('pushFrame ignores null / undefined; summarizeUtteranceFacialGrammar ignores junk frames', () => {
  const rec = new SignStreamRecognizer({ mode: 'webcam' });
  rec.pushFrame(null);
  rec.pushFrame(undefined);
  rec.pushFrame({ t: 0 });
  assert.equal(rec.allFrames.length, 1);
  rec.pushFrame('not-a-frame');
  assert.equal(rec.allFrames.length, 1);

  assert.deepEqual(summarizeUtteranceFacialGrammar([null, undefined]), { cue: 'neutral', cc20: 64, cc21: 64, headShake: 0 });
  assert.deepEqual(rec.flush().facial, { cue: 'neutral', cc20: 64, cc21: 64, headShake: 0 });
});

// =============================================================================
// 9. analyzeLandmarkStream (whole-clip segmentation pass)
// =============================================================================
test('analyzeLandmarkStream: segment boundaries and (V2, zScale 1.0) tokens per clip', () => {
  const expected = [
    { seg: [[5, 18], [25, 34], [43, 55], [61, 70]], glosses: ['APPLE', 'CALL', 'CALL', 'YOU'] },
    { seg: [[5, 17], [23, 36], [41, 54]], glosses: ['WHO', 'UNDERSTAND', 'HOME'] },
    { seg: [[7, 16], [23, 36]], glosses: ['CALL', 'SLOW'] },
    { seg: [[5, 18], [23, 36], [41, 54], [61, 70]], glosses: ['YESTERDAY', 'WHO', 'DRINK', 'CALL'] },
    { seg: [[7, 16], [23, 35], [41, 54], [59, 72], [77, 90]], glosses: ['CALL', 'BOOK', 'HOW', 'HOW', 'WATER'] },
    { seg: [[6, 16], [24, 35], [41, 53], [58, 72], [76, 90], [94, 108]], glosses: ['HELLO', 'WHO', 'NAME', 'NO', 'NO', 'DRINK'] },
  ];
  for (let i = 0; i < SIGN_LIBRARY_CLIPS.length; i++) {
    const r = analyzeLandmarkStream(SIGN_LIBRARY_CLIPS[i].frames);
    assert.deepEqual(r.segments, expected[i].seg, `clip ${i} segments`);
    assert.deepEqual(r.tokens.map((t) => t.gloss), expected[i].glosses, `clip ${i} tokens`);
    assert.deepEqual(r.tokens.map((t) => [t.startFrame, t.endFrame]), expected[i].seg, `clip ${i} token spans match segments`);
  }
  // The facial summary of the stream is the same as the streaming path.
  const r1 = analyzeLandmarkStream(c1.frames);
  assert.deepEqual(r1.facial, { cue: 'head_shake', cc20: 64, cc21: 64, headShake: 1 });
  // Empty guarded above; a non-empty clip with all-zero frames doesn't throw either.
  assert.deepEqual(analyzeLandmarkStream([{ t: 0 }]).segments, []);
});

// =============================================================================
// 10. drawLandmarkOverlay with a recording 2D-context proxy
// =============================================================================
function makeRecordingCtx() {
  const calls = [];
  const ctx = new Proxy({}, {
    get(_t, k) {
      if (k === 'then') return undefined;
      return (...args) => {
        calls.push([k, ...args.map((a) => (typeof a === 'number' ? round(a, 2) : a))]);
        if (k === 'createRadialGradient') return { addColorStop() {} };
      };
    },
    set(_t, k, v) {
      calls.push(['set:' + k, typeof v === 'string' ? v : (typeof v === 'number' ? round(v, 2) : v)]);
      return true;
    },
  });
  return { ctx, calls };
}
const countOf = (calls, name) => calls.filter((c) => c[0] === name).length;

test('drawLandmarkOverlay: empty frame only clears (transparent) or paints the backdrop (opaque)', () => {
  const { ctx, calls } = makeRecordingCtx();
  drawLandmarkOverlay(ctx, 640, 360, null, { transparentBg: true });
  assert.deepEqual(calls, [['clearRect', 0, 0, 640, 360]]);

  calls.length = 0;
  drawLandmarkOverlay(ctx, 640, 360, null, {});
  assert.deepEqual(calls.map((c) => c[0]), [
    'clearRect', 'createRadialGradient', 'set:fillStyle', 'fillRect', 'set:strokeStyle',
    'setLineDash', 'beginPath', 'moveTo', 'lineTo', 'moveTo', 'lineTo', 'stroke', 'setLineDash',
  ]);
});

test('drawLandmarkOverlay: full frame draws 43 arcs / 48 connections; mirror flips x; short hand skipped', () => {
  const { ctx, calls } = makeRecordingCtx();
  drawLandmarkOverlay(ctx, 640, 360, c0.frames[10], { transparentBg: true });
  const counts = {
    clear: countOf(calls, 'clearRect'),
    arc: countOf(calls, 'arc'),
    moveTo: countOf(calls, 'moveTo'),
    lineTo: countOf(calls, 'lineTo'),
    fillRect: countOf(calls, 'fillRect'),
    stroke: countOf(calls, 'stroke'),
    fill: countOf(calls, 'fill'),
  };
  // 43 arcs = 21 right-hand joints + 21 left-hand joints + 1 nose ring; 48 lines = 21+21 bones + shoulder + nose.
  assert.deepEqual(counts, { clear: 1, arc: 43, moveTo: 48, lineTo: 48, fillRect: 0, stroke: 49, fill: 42 });
  assert.deepEqual(calls.find((c) => c[0] === 'arc'), ['arc', 320.64, 69.12, 39.14, 0, 6.28]);
  assert.deepEqual(calls.find((c) => c[0] === 'moveTo'), ['moveTo', 409.6, 114.84]);

  calls.length = 0;
  drawLandmarkOverlay(ctx, 640, 360, c0.frames[10], { transparentBg: true, mirror: true });
  const mx = (x) => round(640 - x, 2);
  assert.deepEqual(calls.find((c) => c[0] === 'moveTo'), ['moveTo', mx(409.6), 114.84]);
  assert.deepEqual(calls.find((c) => c[0] === 'arc'), ['arc', mx(320.64), 69.12, 39.14, 0, 6.28]);

  // Right hand truncated to 3 points and no left hand -> only the nose ring is drawn.
  calls.length = 0;
  drawLandmarkOverlay(ctx, 640, 360, { ...c0.frames[10], rightHand: c0.frames[10].rightHand.slice(0, 3), leftHand: null }, { transparentBg: true });
  assert.equal(countOf(calls, 'arc'), 1);
  assert.equal(countOf(calls, 'moveTo'), 2); // shoulder line + nose line; hand bones are skipped

  // A completely empty frame with transparent background draws nothing beyond the clear.
  calls.length = 0;
  drawLandmarkOverlay(ctx, 640, 360, { t: 0 }, { transparentBg: true });
  assert.deepEqual(calls, [['clearRect', 0, 0, 640, 360]]);
});

// =============================================================================
// 11. asl_to_english: facial grammar resolution and empty / unknown inputs
// =============================================================================
test('reconstructEnglishFromASL: empty / unknown-only inputs return the empty plan-A result', () => {
  for (const inp of [undefined, null, [], '', [{}], ['[UNKNOWN]'], ['UNKNOWN']]) {
    const r = reconstructEnglishFromASL(inp);
    assert.equal(r.english, '', `input ${JSON.stringify(inp)}`);
    assert.equal(r.facialCue, 'Neutral Statement Face');
    assert.equal(r.facialKey, 'neutral');
    assert.equal(r.tokens.length, 0);
    assert.ok(r.ruleTrace.startsWith('Plan A: awaiting sign tokens'), `trace for ${JSON.stringify(inp)}: ${r.ruleTrace}`);
    assert.ok(Array.isArray(r.eduNotes) && r.eduNotes.length > 0);
  }
});

test('reconstructEnglishFromASL: negation, wh, yes/no and fingerspelling boundaries', () => {
  const show = (inp, opt) => reconstructEnglishFromASL(inp, opt);

  // Negation: head-shake cue is inferred automatically from post-verbal NOT.
  const neg = show(['ME', 'UNDERSTAND', 'NOT']);
  assert.equal(neg.english, "I don't understand.");
  assert.equal(neg.facialCue, 'Head Shake (Negation · CC22)');
  assert.equal(neg.facialKey, 'head_shake');
  assert.equal(show(['ME', 'UNDERSTAND', 'NOT'], { facialCue: 'head_shake' }).english, "I don't understand.");
  assert.equal(show(['NOT', 'UNDERSTAND', 'ME']).english, 'Do not understand me.');

  // Unknown tokens are dropped before reconstruction.
  const unk = show(['HELLO', '[UNKNOWN]', 'YOU']);
  assert.equal(unk.english, 'Hello! You are.');
  assert.equal(unk.facialKey, 'neutral');
  assert.equal(unk.tokens.length, 2);

  // Fingerspelling #A #M #Y coalesces into #AMY and becomes "Amy".
  const amy = show(['HELLO', 'ME', 'NAME', '#A', '#M', '#Y']);
  assert.equal(amy.english, 'Hello! My name is Amy.');
  assert.deepEqual(amy.tokens.map((t) => t.gloss), ['HELLO', 'ME', 'NAME', '#AMY']);
  assert.ok(amy.ruleTrace.includes('#AMY'));
  assert.equal(amy.facialKey, 'neutral');

  // CC20/CC21 driven question type.
  const wh = show(['TOMORROW', 'YOU', 'GO', 'WHERE'], { cc: { cc20: 64, cc21: 126 } });
  assert.equal(wh.english, 'Where are you going tomorrow?');
  assert.equal(wh.facialCue, 'Furrowed Brows (Wh-Question · CC21)');
  assert.equal(wh.facialKey, 'brow_furrow');
  const yn = show(['YOU', 'WANT', 'COFFEE', 'WHICH', 'WATER'], { cc: { cc20: 126, cc21: 64 } });
  assert.equal(yn.english, 'Do you want coffee or water?');
  assert.equal(yn.facialCue, 'Raised Brows (Yes/No Question · CC20)');
  assert.equal(yn.facialKey, 'brow_raise');
  const tired = show(['YOU', 'TIRED'], { cc: { cc20: 126, cc21: 64 } });
  assert.equal(tired.english, 'Are you tired?');
  assert.equal(tired.facialKey, 'brow_raise');
});

test('resolveFacialGrammar: ties, thresholds, WC/yes-no auto-detection and manual cues', () => {
  // Equal CC20/CC21 (86 each) -> furrow wins, wh-question.
  const tie = resolveFacialGrammar({ cc: { cc20: 86, cc21: 86 } }, null, [{ gloss: 'YOU' }]);
  assert.equal(tie.cue, 'brow_furrow');
  assert.equal(tie.label, 'Furrowed Brows (Wh-Question · CC21)');
  assert.equal(tie.isWhQuestion, true);
  assert.equal(tie.isYesNoQuestion, false);
  assert.equal(tie.isNegative, false);

  // CC21 at 85 stays neutral (threshold is >= 86).
  const below = resolveFacialGrammar({ cc: { cc20: 64, cc21: 85 } }, null, [{ gloss: 'YOU' }]);
  assert.deepEqual(below, {
    cue: 'neutral', label: 'Neutral Statement Face',
    isWhQuestion: false, isYesNoQuestion: false, isNegative: false,
  });

  // headShake at exactly 0.45 activates negation.
  const shake = resolveFacialGrammar({ headShake: 0.45 }, null, [{ gloss: 'YOU' }]);
  assert.equal(shake.cue, 'head_shake');
  assert.equal(shake.label, 'Head Shake (Negation · CC22)');
  assert.equal(shake.isNegative, true);

  // Lexical auto-detection without explicit cc values.
  const whAuto = resolveFacialGrammar({}, null, [{ gloss: 'WHO' }, { gloss: 'CALL' }]);
  assert.equal(whAuto.cue, 'brow_furrow');
  assert.equal(whAuto.isWhQuestion, true);
  const choice = resolveFacialGrammar({}, null, [{ gloss: 'COFFEE' }, { gloss: 'WHICH' }, { gloss: 'WATER' }]);
  assert.equal(choice.cue, 'neutral');
  assert.equal(choice.isYesNoQuestion, true);
  const manualNot = resolveFacialGrammar({}, null, [{ gloss: 'ME' }, { gloss: 'NOT' }, { gloss: 'UNDERSTAND' }]);
  assert.equal(manualNot.cue, 'head_shake');
  assert.equal(manualNot.isNegative, true);
});

// =============================================================================
// 12. Fuzz-ish invariant: no classification entry point ever yields NaN confidence
// =============================================================================
test('every classifier output carries finite numbers across degenerate inputs', () => {
  const inputs = [
    [], [{ t: 0 }], poseOnly, c0.frames.slice(0, 1), c0.frames.slice(0, 3),
    c0.frames.slice(20, 32).map((f) => ({ ...f, rightHand: null })),
    c0.frames.slice(20, 32).map((f) => ({ ...f, rightHand: f.rightHand.slice(0, 10), leftHand: null })),
    c0.frames.map((f) => ({ ...f, rightHand: f.rightHand.map((p) => [Number.NaN, p[1], p[2]]) })),
  ];
  for (const frames of inputs) {
    for (const opts of [{}, { zScale: 0.45, rejectUnknown: true }, { useLegacy: true }, { useLegacy: true, rejectUnknown: true }]) {
      const r = classifySignWindow(frames, opts);
      assert.ok(Number.isFinite(r.confidence), `confidence finite for ${JSON.stringify(opts)}`);
      assert.ok(r.unknown === true || r.gloss !== '[UNKNOWN]');
      // Guard rejections (empty / NaN / no-hands) report confidence 0; V2 OOV rejections keep the raw probability.
      if (r.unknown && r.engine === 'v2-asl-citizen-50' && r.rawTopGloss === null) assert.equal(r.confidence, 0);
      assert.ok(Array.isArray(r.topCandidates));
    }
  }
  // extractHandFeatures on an empty/short hand never throws.
  for (const bad of [null, undefined, [], [[0, 0, 0]]]) {
    const feat = extractHandFeatures(bad);
    assert.equal(typeof feat, 'object');
  }
});
