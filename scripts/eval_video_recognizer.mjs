#!/usr/bin/env node
// Reproducible verification suite for SignMIDI web/sign_recognizer.js V2 upgrade.
// Usage:
//   node scripts/eval_video_recognizer.mjs                         # library + unit checks
//   node scripts/eval_video_recognizer.mjs /path/to/asl_50.jsonl   # full ASL Citizen benchmark

import fs from 'fs';
import {
  loadClassifierModel,
  getClassifierStatus,
  classifySignWindow,
  SignStreamRecognizer,
  normalizeLandmarkFrame,
} from '../web/sign_recognizer.js';
import { reconstructEnglishFromASL } from '../web/asl_to_english.js';
import { SIGN_LIBRARY_CLIPS } from '../web/sample_sign_clips.js';

await loadClassifierModel();
console.log('Loaded model:', getClassifierStatus());

// 1. Z-axis anchoring check
const zFrame = {
  pose: {
    leftShoulder: [0.64, 0.40, 0.0],
    rightShoulder: [0.36, 0.40, 0.0],
    nose: [0.50, 0.22, -0.05],
    rightWrist: [0.40, 0.45, -0.55],
  },
  rightHand: Array.from({ length: 21 }, (_, i) => [0.40, 0.45 - i * 0.002, i === 0 ? 0.0 : -0.02]),
  leftHand: null,
};
const zNorm = normalizeLandmarkFrame(zFrame, 1.0);
if (Math.abs(zNorm.rh[0][2] - 1.964) > 0.02) {
  throw new Error(`Z-anchoring check failed: got ${zNorm.rh[0][2]}`);
}
console.log(`Z-anchor check: PASS (wrist bz=${zNorm.rh[0][2].toFixed(3)})`);

// 2. [UNKNOWN] token handling in ASL -> English
const unk = reconstructEnglishFromASL([
  { gloss: 'ME', confidence: 0.9 },
  { gloss: '[UNKNOWN]', confidence: 0.2 },
  { gloss: 'TIRED', confidence: 0.85 },
]);
if (unk.english !== 'I am tired.') {
  throw new Error(`[UNKNOWN] filter failed: got "${unk.english}"`);
}
console.log(`[UNKNOWN] filter check: PASS ("${unk.english}")`);

// 3. Built-in 3D demo library (6/6)
let libOk = 0;
for (const clip of SIGN_LIBRARY_CLIPS) {
  const rec = new SignStreamRecognizer({ zScale: 1.0, mode: 'library' });
  for (const fr of clip.frames) rec.pushFrame(fr);
  const fin = rec.flush();
  const got = fin.tokens.map((t) => t.gloss).join(' ');
  const exp = clip.signs.join(' ');
  const ok = got === exp;
  if (ok) libOk++;
  console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${clip.id}: ${got}`);
}
console.log(`Library clips: ${libOk}/${SIGN_LIBRARY_CLIPS.length}`);
if (libOk !== SIGN_LIBRARY_CLIPS.length) process.exit(1);

// 4. Optional ASL Citizen JSONL evaluation
const jsonlPath = process.argv[2];
if (jsonlPath && fs.existsSync(jsonlPath)) {
  const clips = fs.readFileSync(jsonlPath, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const inVocab = clips.filter((c) => c.split === 'in_vocab');
  const oov = clips.filter((c) => c.split === 'oov');
  const toFr = (fr) => ({
    t: fr.t,
    pose: { leftShoulder: fr.p.ls, rightShoulder: fr.p.rs, nose: fr.p.n, leftWrist: fr.p.lw, rightWrist: fr.p.rw },
    rightHand: fr.rh,
    leftHand: fr.lh,
  });

  let v2t1 = 0, v2t3 = 0, oovRej = 0, legT1 = 0;
  for (const c of inVocab) {
    const frs = c.frames.map(toFr);
    const pr = classifySignWindow(frs, { rejectUnknown: false });
    if (pr.gloss === c.gloss) v2t1++;
    if (pr.topCandidates.some((x) => x.gloss === c.gloss)) v2t3++;
    const leg = classifySignWindow(frs, { useLegacy: true, zScale: 0.45 });
    if (leg.gloss === c.gloss) legT1++;
  }
  for (const c of oov) {
    if (classifySignWindow(c.frames.map(toFr), { rejectUnknown: true }).unknown) oovRej++;
  }
  console.log(`\nReal ASL Citizen (${inVocab.length} in-vocab, ${oov.length} OOV):`);
  console.log(`  Legacy prototypes Top-1: ${(100 * legT1 / inVocab.length).toFixed(2)}%`);
  console.log(`  V2 loaded model   Top-1: ${(100 * v2t1 / inVocab.length).toFixed(2)}% | Top-3: ${(100 * v2t3 / inVocab.length).toFixed(2)}%`);
  console.log(`  OOV [UNKNOWN] rejection: ${oovRej}/${oov.length} (${(100 * oovRej / oov.length).toFixed(1)}%)`);
}
