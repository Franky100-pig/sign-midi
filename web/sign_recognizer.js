export function extractStrokeDescriptor(frames, zScale = 1.0) {
  const normedAll = frames.map((fr) => normalizeLandmarkFrame(fr, zScale));
  const core = resampleNucleus(normedAll, 10);
  const M = core.length;

  // If only the left hand is raised (left-handed signer), mirror it into dominant slot automatically!
  const rActiveCnt = core.filter((p) => p.rh && p.rh[0][1] > -0.85).length;
  const lActiveCnt = core.filter((p) => p.lh && p.lh[0][1] > -0.85).length;
  const useLeftAsDom = rActiveCnt === 0 && lActiveCnt > 0;

  const domHands = core.map((p) => {
    if (useLeftAsDom && p.lh) {
      return p.lh.map((pt) => [-pt[0], pt[1], pt[2]]);
    }
    return p.rh || [[0.4, -1.2, 0], ...Array(20).fill([0.4, -1.2, 0])];
  });
  const nonDomHands = core.map((p) => (useLeftAsDom ? null : p.lh));

  const rw = domHands.map((h) => h[0]);
  const lw = nonDomHands.map((h) => (h ? h[0] : [-0.5, -1.2, 0.0]));
  const twoH = lw.filter((w) => w[1] > -0.85).length / M;

  const midI = Math.floor(M / 2);
  const fStart = extractHandFeatures(domHands[0]);
  const fMid = extractHandFeatures(domHands[midI]);
  const fEnd = extractHandFeatures(domHands[M - 1]);
  const fLeft = extractHandFeatures(nonDomHands[midI]);

  const allCurls = domHands.map((h) => extractHandFeatures(h).curls);
  const curlRange = [0, 1, 2, 3, 4].map((f) => {
    const vals = allCurls.map((c) => c[f]);
    return Math.max(...vals) - Math.min(...vals);
  });

  let path3d = 0, path2d = 0, sumAbsDx = 0, sumAbsDy = 0;
  let numSync = 0, normRdy = 0, normLdy = 0;
  for (let i = 1; i < M; i++) {
    const dx = rw[i][0] - rw[i - 1][0];
    const dy = rw[i][1] - rw[i - 1][1];
    const dz = rw[i][2] - rw[i - 1][2];
    const ldy = lw[i][1] - lw[i - 1][1];
    path2d += Math.hypot(dx, dy);
    path3d += Math.hypot(dx, dy, dz);
    sumAbsDx += Math.abs(dx);
    sumAbsDy += Math.abs(dy);
    numSync += dy * ldy;
    normRdy += dy * dy;
    normLdy += ldy * ldy;
  }

  const oscX = sumAbsDx - Math.abs(rw[M - 1][0] - rw[0][0]);
  const oscY = sumAbsDy - Math.abs(rw[M - 1][1] - rw[0][1]);
  const biSync = twoH > 0.3 ? numSync / (Math.sqrt(normRdy * normLdy) + 1e-5) : 0.0;
  const palmRot = dist3(fEnd.pnorm, fStart.pnorm);

  const meanX = rw.reduce((s, p) => s + p[0], 0) / M;
  const meanY = rw.reduce((s, p) => s + p[1], 0) / M;
  let shoelace = 0;
  for (let i = 0; i < M - 1; i++) {
    shoelace += (rw[i][0] - meanX) * (rw[i + 1][1] - meanY) - (rw[i + 1][0] - meanX) * (rw[i][1] - meanY);
  }
  shoelace = Math.abs(shoelace);

  const interDist = twoH > 0.3 ? dist2(rw[midI], lw[midI]) : 1.5;

  const vec = [
    twoH * 4.5, biSync * 2.4, palmRot * 2.2,
    rw[0][0] * 1.8, rw[0][1] * 1.8, rw[0][2] * 0.80,
    rw[midI][0] * 2.4, rw[midI][1] * 2.4, rw[midI][2] * 0.95,
    rw[M - 1][0] * 1.8, rw[M - 1][1] * 1.8, rw[M - 1][2] * 0.80,
    (rw[M - 1][0] - rw[0][0]) * 2.8, (rw[M - 1][1] - rw[0][1]) * 2.8, (rw[M - 1][2] - rw[0][2]) * 1.10,
    lw[midI][0] * (twoH > 0.3 ? 1.8 : 0.05), lw[midI][1] * (twoH > 0.3 ? 1.8 : 0.05),
    interDist * 1.5, path2d * 2.6, path3d * 1.2, oscX * 2.8, oscY * 2.8, Math.sqrt(shoelace) * 3.4,
    ...fMid.curls.map((c) => c * 3.6),
    ...fEnd.curls.map((c, idx) => (c - fStart.curls[idx]) * 2.6),
    ...curlRange.map((c) => c * 2.6),
    ...fMid.thumbRel.map((t) => t * 2.2),
    ...fLeft.curls.map((c) => c * (twoH > 0.3 ? 1.6 : 0.05)),
    fMid.fdir[0] * 2.2, fMid.fdir[1] * 2.2, fMid.fdir[2] * 1.0,
    fMid.pnorm[0] * 1.8, fMid.pnorm[1] * 1.8, fMid.pnorm[2] * 0.85,
    Math.min(fMid.pinch, 2.0) * 1.8, Math.min(fMid.spread, 1.5) * 1.8, fMid.inward2d * 2.0,
  ];

  return {
    vec,
    diagnostics: {
      twoHanded: twoH > 0.35,
      zone: describeZone(rw[midI][1]),
      curls: fMid.curls.map((v) => Number(v.toFixed(2))),
      path2d: Number(path2d.toFixed(2)),
      oscX: Number(oscX.toFixed(2)),
      circularity: Number(Math.sqrt(shoelace).toFixed(2)),
    },
  };
}

export function classifySignWindow(frames, options = {}) {
  const prevGloss = options.prevGloss || null;
  const zScale = options.zScale ?? 1.0;
  const { vec, diagnostics } = extractStrokeDescriptor(frames, zScale);

  const expectSpell = prevGloss === 'NAME' || (prevGloss && prevGloss.startsWith('#')) || options.fingerspellBias;
  const ranked = SIGN_PROTOTYPES.map((p) => {
    let sumSq = 0;
    for (let i = 0; i < vec.length; i++) {
      const d = vec[i] - p.vec[i];
      sumSq += d * d;
    }
    const rawDist = Math.sqrt(sumSq);
    const isLetter = p.gloss.startsWith('#');
    const prior = expectSpell ? (isLetter ? 0.78 : 1.0) : (isLetter ? 1.12 : 1.0);
    const adjDist = rawDist * prior;
    const confidence = Math.max(0.35, Math.min(0.99, Math.exp(-adjDist / 9.5)));
    return { gloss: p.gloss, dist: adjDist, confidence: Number(confidence.toFixed(2)), source: p.source };
  }).sort((a, b) => a.dist - b.dist);

  const best = ranked[0];
  return {
    gloss: best.gloss,
    confidence: best.confidence,
    topCandidates: ranked.slice(0, 3).map((r) => ({ gloss: r.gloss, confidence: r.confidence })),
    diagnostics,
  };
}

/**
 * Extract overall non-manual facial grammar (brow_raise, brow_furrow, head_shake, neutral)
 * across an utterance's frames using ARKit blendshapes and horizontal head-yaw zero-crossings.
 */
export function summarizeUtteranceFacialGrammar(frames) {
  if (!frames || !frames.length) {
    return { cue: 'neutral', cc20: 64, cc21: 64, headShake: 0 };
  }
  let maxRaise = 0;
  let maxFurrow = 0;
  const yaws = [];

  for (const fr of frames) {
    const bs = fr.blendshapes || {};
    const r = 0.5 * (bs.browInnerUp || 0) + 0.25 * ((bs.browOuterUpLeft || 0) + (bs.browOuterUpRight || 0));
    const f = 0.5 * ((bs.browDownLeft || 0) + (bs.browDownRight || 0));
    if (r > maxRaise) maxRaise = r;
    if (f > maxFurrow) maxFurrow = f;
    if (Number.isFinite(fr.headYaw)) yaws.push(fr.headYaw);
  }

  let yawTravel = 0;
  let yawMin = 0, yawMax = 0;
  for (let i = 0; i < yaws.length; i++) {
    if (yaws[i] < yawMin) yawMin = yaws[i];
    if (yaws[i] > yawMax) yawMax = yaws[i];
    if (i > 0) yawTravel += Math.abs(yaws[i] - yaws[i - 1]);
  }
  const yawSpan = yawMax - yawMin;
  const headShake = yawSpan > 0.16 && yawTravel > yawSpan * 1.8 ? Math.min(1, yawTravel / 1.2) : 0;

  const cc20 = Math.round(64 + 63 * Math.min(1, maxRaise * 1.15));
  const cc21 = Math.round(64 + 63 * Math.min(1, maxFurrow * 1.15));

  let cue = 'neutral';
  if (cc21 >= 88 && cc21 >= cc20) cue = 'brow_furrow';
  else if (cc20 >= 88) cue = 'brow_raise';
  else if (headShake >= 0.35) cue = 'head_shake';

  return { cue, cc20, cc21, headShake: Number(headShake.toFixed(2)) };
}

/**
 * Segment a complete landmark clip into individual sign strokes and classify each in order.
 */
export function analyzeLandmarkStream(frames, options = {}) {
  const normed = frames.map((fr) => normalizeLandmarkFrame(fr, options.zScale ?? 1.0));
  const segments = [];
  let start = null;

  for (let i = 0; i < normed.length; i++) {
    const ry = normed[i].rh ? normed[i].rh[0][1] : -2.0;
    const ly = normed[i].lh ? normed[i].lh[0][1] : -2.0;
    const isAct = Math.max(ry, ly) > ACT_THRESH;
    if (isAct && start === null) {
      start = i;
    } else if (!isAct && start !== null) {
      if (i - start >= 4) segments.push([start, i]);
      start = null;
    }
  }
  if (start !== null && normed.length - start >= 4) {
    segments.push([start, normed.length]);
  }

  const tokens = [];
  for (const [s0, s1] of segments) {
    const prevGloss = tokens.length ? tokens[tokens.length - 1].gloss : null;
    const pred = classifySignWindow(frames.slice(s0, s1), { ...options, prevGloss });
    tokens.push({
      ...pred,
      startFrame: s0,
      endFrame: s1,
      startTime: frames[s0].t,
      endTime: frames[s1 - 1].t,
    });
  }

  const facial = summarizeUtteranceFacialGrammar(frames);
  return { tokens, facial, segments };
}

/**
 * Incremental frame-by-frame recognizer for live webcam, video playback, and library clip replay.
 */
