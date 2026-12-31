export class SignStreamRecognizer {
  constructor(options = {}) {
    this.zScale = options.zScale ?? 1.0;
    this.onToken = options.onToken || null;
    this.onLiveMetrics = options.onLiveMetrics || null;
    this.reset();
  }

  reset() {
    this.allFrames = [];
    this.activeBuffer = [];
    this.inactiveCount = 0;
    this.tokens = [];
    this.lastWrist = null;
    this.lastEmitTime = -10;
    this.holdFrames = 0;
  }

  pushFrame(frame) {
    this.allFrames.push(frame);
    if (this.allFrames.length > 450) this.allFrames.shift();

    const norm = normalizeLandmarkFrame(frame, this.zScale);
    const ry = norm.rh ? norm.rh[0][1] : -2.0;
    const ly = norm.lh ? norm.lh[0][1] : -2.0;
    const maxH = Math.max(ry, ly);
    const isActive = maxH > ACT_THRESH;

    let wristSpeed = 0;
    if (norm.rh && this.lastWrist && frame.t > this.lastWrist.t) {
      const dt = Math.max(0.016, frame.t - this.lastWrist.t);
      wristSpeed = dist2(norm.rh[0], this.lastWrist.pt) / dt;
    }
    if (norm.rh) this.lastWrist = { pt: norm.rh[0], t: frame.t };

    const handFeat = norm.rh ? extractHandFeatures(norm.rh) : (norm.lh ? extractHandFeatures(norm.lh) : null);
    const facialNow = summarizeUtteranceFacialGrammar(this.allFrames.slice(-36));

    if (this.onLiveMetrics) {
      this.onLiveMetrics({
        isActive,
        wristHeight: Number(maxH.toFixed(2)),
        wristSpeed: Number(wristSpeed.toFixed(2)),
        zone: norm.rh ? describeZone(ry) : 'REST',
        curls: handFeat ? handFeat.curls.map((v) => Number(v.toFixed(2))) : [0, 0, 0, 0, 0],
        facial: facialNow,
      });
    }

    if (isActive) {
      this.activeBuffer.push(frame);
      this.inactiveCount = 0;

      // For live webcam continuous signing where user pauses hand steadily (>=18 low-speed frames) without dropping to waist:
      if (this.mode === 'webcam' && wristSpeed < 0.35 && this.activeBuffer.length >= 16) {
        this.holdFrames++;
        if (this.holdFrames >= 12 && frame.t - this.lastEmitTime > 0.95) {
          this._commitBuffer(frame.t, true);
          this.holdFrames = 0;
        }
      } else {
        this.holdFrames = 0;
      }
    } else if (this.activeBuffer.length > 0) {
      this.inactiveCount++;
      if (this.inactiveCount >= 2) {
        if (this.activeBuffer.length >= 4) {
          this._commitBuffer(frame.t, false);
        }
        this.activeBuffer = [];
        this.inactiveCount = 0;
      }
    }
  }

  flush() {
    if (this.activeBuffer.length >= 4) {
      const lastT = this.activeBuffer[this.activeBuffer.length - 1].t;
      this._commitBuffer(lastT, false);
    }
    this.activeBuffer = [];
    return {
      tokens: this.tokens,
      facial: summarizeUtteranceFacialGrammar(this.allFrames),
    };
  }

  _commitBuffer(nowT, deduplicateHold) {
    const prevGloss = this.tokens.length ? this.tokens[this.tokens.length - 1].gloss : null;
    const pred = classifySignWindow(this.activeBuffer, { zScale: this.zScale, prevGloss });
    if (deduplicateHold && prevGloss === pred.gloss && nowT - this.lastEmitTime < 1.8) {
      this.activeBuffer = [];
      return;
    }
    this.lastEmitTime = nowT;
    const tok = { ...pred, time: nowT };
    this.tokens.push(tok);
    this.activeBuffer = [];
    if (this.onToken) {
      this.onToken(tok, this.tokens, summarizeUtteranceFacialGrammar(this.allFrames));
    }
  }
}

/**
 * Draw 21-point hand skeletons, shoulder/nose posture anchors, and signing zone HUD on a 2D canvas.
 */
export function drawLandmarkOverlay(ctx, width, height, frame, opts = {}) {
  ctx.clearRect(0, 0, width, height);
  if (!opts.transparentBg) {
    const grad = ctx.createRadialGradient(width * 0.5, height * 0.38, 20, width * 0.5, height * 0.5, width * 0.65);
    grad.addColorStop(0, '#182233');
    grad.addColorStop(1, '#0d121b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle signing space zone lines
    ctx.strokeStyle = 'rgba(76, 154, 255, 0.13)';
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(20, height * 0.25); ctx.lineTo(width - 20, height * 0.25);
    ctx.moveTo(20, height * 0.52); ctx.lineTo(width - 20, height * 0.52);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (!frame) return;
  const mirror = Boolean(opts.mirror);
  const px = (pt) => [(mirror ? 1 - pt[0] : pt[0]) * width, pt[1] * height];

  // Draw shoulders + head anchor
  if (frame.pose?.leftShoulder && frame.pose?.rightShoulder) {
    const [lx, ly] = px(frame.pose.leftShoulder);
    const [rx, ry] = px(frame.pose.rightShoulder);
    ctx.strokeStyle = 'rgba(139, 152, 172, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(rx, ry);
    ctx.stroke();

    if (frame.pose.nose) {
      const [nx, ny] = px(frame.pose.nose);
      const mx = (lx + rx) * 0.5, my = (ly + ry) * 0.5;
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.lineTo(nx, ny);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(139, 152, 172, 0.45)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(nx, ny, Math.max(14, Math.hypot(lx - rx, ly - ry) * 0.22), 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  const drawHand = (pts, strokeCol, jointCol) => {
    if (!pts || pts.length < 21) return;
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 2.0;
    for (const [a, b] of HAND_CONNECTIONS) {
      const [ax, ay] = px(pts[a]);
      const [bx, by] = px(pts[b]);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
    for (let i = 0; i < 21; i++) {
      const [jx, jy] = px(pts[i]);
      const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
      ctx.fillStyle = isTip ? '#e6edf5' : jointCol;
      ctx.beginPath();
      ctx.arc(jx, jy, isTip ? 3.2 : 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  drawHand(frame.leftHand, 'rgba(139, 152, 172, 0.72)', '#8b98ac');
  drawHand(frame.rightHand, 'rgba(76, 154, 255, 0.82)', '#4c9aff');
}

/**
 * Lazy-loaded browser MediaPipe Tasks Vision tracker for live webcam & uploaded/CC0 videos.
 */
let mpCache = null;

export async function loadMediaPipeTracker(onStatus) {
  if (mpCache) return mpCache;
  if (onStatus) onStatus('Loading on-device MediaPipe Vision WASM…');

  const mp = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18');
  const vision = await mp.FilesetResolver.forVisionTasks(
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm'
  );

  if (onStatus) onStatus('Initializing Hand, Pose & Face landmarkers…');
  const [handLandmarker, poseLandmarker, faceLandmarker] = await Promise.all([
    mp.HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task',
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numHands: 2,
    }),
    mp.PoseLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task',
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numPoses: 1,
    }).catch(() => null),
    mp.FaceLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task',
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: true,
    }).catch(() => null),
  ]);

  mpCache = {
    detectVideoFrame(videoEl, tsMs) {
      const hRes = handLandmarker.detectForVideo(videoEl, tsMs);
      const pRes = poseLandmarker ? poseLandmarker.detectForVideo(videoEl, tsMs) : null;
      const fRes = faceLandmarker ? faceLandmarker.detectForVideo(videoEl, tsMs) : null;

      const pLm = pRes?.landmarks?.[0] || null;
      const ls = pLm?.[11] ? [pLm[11].x, pLm[11].y, pLm[11].z] : [0.64, 0.42, 0];
      const rs = pLm?.[12] ? [pLm[12].x, pLm[12].y, pLm[12].z] : [0.36, 0.42, 0];
      const nose = pLm?.[0] ? [pLm[0].x, pLm[0].y, pLm[0].z] : [0.50, 0.24, -0.05];
      const lWristPose = pLm?.[15] ? [pLm[15].x, pLm[15].y] : null;
      const rWristPose = pLm?.[16] ? [pLm[16].x, pLm[16].y] : null;

      let rightHand = null;
      let leftHand = null;
      const hands = hRes?.landmarks || [];
      for (let i = 0; i < hands.length; i++) {
        const pts = hands[i].map((p) => [p.x, p.y, p.z]);
        const w = pts[0];
        let isRight = false;
        if (lWristPose && rWristPose) {
          isRight = dist2(w, rWristPose) <= dist2(w, lWristPose);
        } else {
          isRight = dist2(w, rs) <= dist2(w, ls);
        }
        if (isRight && !rightHand) rightHand = pts;
        else if (!isRight && !leftHand) leftHand = pts;
        else if (!rightHand) rightHand = pts;
        else if (!leftHand) leftHand = pts;
      }

      const blendshapes = {};
      const cats = fRes?.faceBlendshapes?.[0]?.categories || [];
      for (const c of cats) {
        blendshapes[c.categoryName] = c.score;
      }

      // Estimate head yaw from nose horizontal offset between ears/shoulders
      const midShoulderX = (ls[0] + rs[0]) * 0.5;
      const sw = Math.hypot(ls[0] - rs[0], ls[1] - rs[1]) || 0.28;
      const headYaw = Math.max(-0.8, Math.min(0.8, (nose[0] - midShoulderX) / (sw * 0.45)));

      return {
        t: tsMs / 1000,
        pose: { leftShoulder: ls, rightShoulder: rs, nose },
        rightHand,
        leftHand,
        blendshapes,
        headYaw,
      };
    },
  };
  return mpCache;
}
