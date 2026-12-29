// Seamless Procedural Studio-Clay ASL Interpreter for Three.js
// Zero external .glb download: builds a watertight Surface-Nets + LBS SkinnedMesh
// upper-body sweater, seamless LBS hands/fingers, and expressive 3D brow/gaze head
// directly on the canonical Mixamo signing skeleton from sign-language.js.

import * as THREE from 'three';
import { SIGNING_BONES, parentOf, restLocal, restPos } from './vendor/sign-language.js';

const ALL_BONE_SHORT_NAMES = ['Hips', ...SIGNING_BONES];

function smin(a, b, k) {
  if (k <= 1e-6) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0.0) / k;
  return Math.min(a, b) - h * h * h * k * (1.0 / 6.0);
}

function sdTaperedCapsule(px, py, pz, ax, ay, az, bx, by, bz, ra, rb) {
  const bax = bx - ax, bay = by - ay, baz = bz - az;
  const pax = px - ax, pay = py - ay, paz = pz - az;
  const h2 = bax * bax + bay * bay + baz * baz;
  if (h2 < 1e-10) return Math.hypot(pax, pay, paz) - ra;
  const t = Math.max(0.0, Math.min(1.0, (pax * bax + pay * bay + paz * baz) / h2));
  const dx = pax - bax * t, dy = pay - bay * t, dz = paz - baz * t;
  return Math.hypot(dx, dy, dz) - (ra + (rb - ra) * t);
}

function pointSegDistSq(px, py, pz, ax, ay, az, bx, by, bz) {
  const bax = bx - ax, bay = by - ay, baz = bz - az;
  const pax = px - ax, pay = py - ay, paz = pz - az;
  const h2 = bax * bax + bay * bay + baz * baz;
  const t = h2 > 1e-10 ? Math.max(0.0, Math.min(1.0, (pax * bax + pay * bay + paz * baz) / h2)) : 0.0;
  const dx = pax - bax * t, dy = pay - bay * t, dz = paz - baz * t;
  return dx * dx + dy * dy + dz * dz;
}

// ---------------------------------------------------------------------------
// Naive Surface Nets + 1 Analytic SDF Newton Projection + Analytic Normals
// (Zero lookup tables, manifold triangles, smooth C1 clay isosurface)
// ---------------------------------------------------------------------------
function extractSurfaceNets(sdfFn, bounds, step) {
  const [x0, y0, z0, x1, y1, z1] = bounds;
  const nx = Math.ceil((x1 - x0) / step) + 1;
  const ny = Math.ceil((y1 - y0) / step) + 1;
  const nz = Math.ceil((z1 - z0) / step) + 1;
  const nxy = nx * ny;
  const grid = new Float32Array(nx * ny * nz);

  for (let k = 0; k < nz; k++) {
    const z = z0 + k * step;
    for (let j = 0; j < ny; j++) {
      const y = y0 + j * step;
      const base = k * nxy + j * nx;
      for (let i = 0; i < nx; i++) {
        grid[base + i] = sdfFn(x0 + i * step, y, z);
      }
    }
  }

  const cellVert = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cxy = (nx - 1) * (ny - 1);
  const cIdx = (i, j, k) => k * cxy + j * (nx - 1) + i;
  const gIdx = (i, j, k) => k * nxy + j * nx + i;

  const EDGE_CORNERS = [
    [0,0,0, 1,0,0], [0,1,0, 1,1,0], [0,0,1, 1,0,1], [0,1,1, 1,1,1],
    [0,0,0, 0,1,0], [1,0,0, 1,1,0], [0,0,1, 0,1,1], [1,0,1, 1,1,1],
    [0,0,0, 0,0,1], [1,0,0, 1,0,1], [0,1,0, 0,1,1], [1,1,0, 1,1,1],
  ];

  const verts = [];
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        let mask = 0;
        let bit = 1;
        for (let dz = 0; dz < 2; dz++) {
          for (let dy = 0; dy < 2; dy++) {
            for (let dx = 0; dx < 2; dx++) {
              if (grid[gIdx(i + dx, j + dy, k + dz)] < 0) mask |= bit;
              bit <<= 1;
            }
          }
        }
        if (mask === 0 || mask === 255) continue;

        let sx = 0, sy = 0, sz = 0, count = 0;
        for (const [ax, ay, az, bx, by, bz] of EDGE_CORNERS) {
          const va = grid[gIdx(i + ax, j + ay, k + az)];
          const vb = grid[gIdx(i + bx, j + by, k + bz)];
          if ((va < 0) !== (vb < 0)) {
            const t = va / (va - vb);
            sx += x0 + (i + ax + (bx - ax) * t) * step;
            sy += y0 + (j + ay + (by - ay) * t) * step;
            sz += z0 + (k + az + (bz - az) * t) * step;
            count++;
          }
        }
        cellVert[cIdx(i, j, k)] = verts.length / 3;
        verts.push(sx / count, sy / count, sz / count);
      }
    }
  }

  const indices = [];
  const emitQuad = (v0, v1, v2, v3, flip) => {
    if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) return;
    if (flip) {
      indices.push(v0, v2, v1, v0, v3, v2);
    } else {
      indices.push(v0, v1, v2, v0, v2, v3);
    }
  };

  // X-edges: shared by cells (i, j-1, k-1), (i, j, k-1), (i, j, k), (i, j-1, k)
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const va = grid[gIdx(i, j, k)], vb = grid[gIdx(i + 1, j, k)];
        if ((va < 0) !== (vb < 0)) {
          emitQuad(
            cellVert[cIdx(i, j - 1, k - 1)],
            cellVert[cIdx(i, j, k - 1)],
            cellVert[cIdx(i, j, k)],
            cellVert[cIdx(i, j - 1, k)],
            va >= 0
          );
        }
      }
    }
  }
  // Y-edges
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const va = grid[gIdx(i, j, k)], vb = grid[gIdx(i, j + 1, k)];
        if ((va < 0) !== (vb < 0)) {
          emitQuad(
            cellVert[cIdx(i - 1, j, k - 1)],
            cellVert[cIdx(i - 1, j, k)],
            cellVert[cIdx(i, j, k)],
            cellVert[cIdx(i, j, k - 1)],
            va >= 0
          );
        }
      }
    }
  }
  // Z-edges
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const va = grid[gIdx(i, j, k)], vb = grid[gIdx(i, j, k + 1)];
        if ((va < 0) !== (vb < 0)) {
          emitQuad(
            cellVert[cIdx(i - 1, j - 1, k)],
            cellVert[cIdx(i, j - 1, k)],
            cellVert[cIdx(i, j, k)],
            cellVert[cIdx(i - 1, j, k)],
            va >= 0
          );
        }
      }
    }
  }

  // Light tangential Laplacian pass + analytic Newton projection onto f=0 + analytic normals
  const nV = verts.length / 3;
  const pos = new Float32Array(verts);
  const adjSum = new Float32Array(verts.length);
  const adjCnt = new Uint16Array(nV);
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t], b = indices[t + 1], c = indices[t + 2];
    const pairs = [[a, b], [b, c], [c, a]];
    for (const [u, v] of pairs) {
      adjSum[u * 3] += pos[v * 3]; adjSum[u * 3 + 1] += pos[v * 3 + 1]; adjSum[u * 3 + 2] += pos[v * 3 + 2]; adjCnt[u]++;
      adjSum[v * 3] += pos[u * 3]; adjSum[v * 3 + 1] += pos[u * 3 + 1]; adjSum[v * 3 + 2] += pos[u * 3 + 2]; adjCnt[v]++;
    }
  }
  const normals = new Float32Array(verts.length);
  const eps = step * 0.25;
  for (let i = 0; i < nV; i++) {
    let px = pos[i * 3], py = pos[i * 3 + 1], pz = pos[i * 3 + 2];
    if (adjCnt[i] > 0) {
      px = 0.55 * px + 0.45 * (adjSum[i * 3] / adjCnt[i]);
      py = 0.55 * py + 0.45 * (adjSum[i * 3 + 1] / adjCnt[i]);
      pz = 0.55 * pz + 0.45 * (adjSum[i * 3 + 2] / adjCnt[i]);
    }
    for (let iter = 0; iter < 2; iter++) {
      const f0 = sdfFn(px, py, pz);
      const gx = (sdfFn(px + eps, py, pz) - sdfFn(px - eps, py, pz)) / (2 * eps);
      const gy = (sdfFn(px, py + eps, pz) - sdfFn(px, py - eps, pz)) / (2 * eps);
      const gz = (sdfFn(px, py, pz + eps) - sdfFn(px, py, pz - eps)) / (2 * eps);
      const g2 = gx * gx + gy * gy + gz * gz;
      if (g2 > 1e-10) {
        const scale = Math.max(-step * 0.6, Math.min(step * 0.6, f0 / Math.sqrt(g2)));
        const invG = 1.0 / Math.sqrt(g2);
        px -= scale * gx * invG;
        py -= scale * gy * invG;
        pz -= scale * gz * invG;
        if (iter === 1) {
          normals[i * 3] = gx * invG;
          normals[i * 3 + 1] = gy * invG;
          normals[i * 3 + 2] = gz * invG;
        }
      }
    }
    pos[i * 3] = px; pos[i * 3 + 1] = py; pos[i * 3 + 2] = pz;
  }

  return { positions: pos, normals, indices: new Uint32Array(indices) };
}

function smoothSkinWeights(indices, skinIndex, skinWeight, nBones, passes = 2) {
  const nV = skinIndex.length / 4;
  const neighbors = Array.from({ length: nV }, () => []);
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t], b = indices[t + 1], c = indices[t + 2];
    neighbors[a].push(b, c);
    neighbors[b].push(a, c);
    neighbors[c].push(a, b);
  }
  let dense = new Float32Array(nV * nBones);
  for (let i = 0; i < nV; i++) {
    for (let k = 0; k < 4; k++) {
      dense[i * nBones + skinIndex[i * 4 + k]] += skinWeight[i * 4 + k];
    }
  }
  const next = new Float32Array(nV * nBones);
  for (let p = 0; p < passes; p++) {
    next.set(dense);
    for (let i = 0; i < nV; i++) {
      const nb = neighbors[i];
      if (!nb.length) continue;
      const base = i * nBones;
      for (let b = 0; b < nBones; b++) {
        let sum = 0;
        for (let m = 0; m < nb.length; m++) sum += dense[nb[m] * nBones + b];
        next[base + b] = 0.5 * dense[base + b] + 0.5 * (sum / nb.length);
      }
    }
    dense.set(next);
  }
  for (let i = 0; i < nV; i++) {
    const base = i * nBones;
    const topIdx = [0, 0, 0, 0];
    const topVal = [0, 0, 0, 0];
    for (let b = 0; b < nBones; b++) {
      const w = dense[base + b];
      if (w <= topVal[3]) continue;
      let pos = 3;
      while (pos > 0 && w > topVal[pos - 1]) {
        topVal[pos] = topVal[pos - 1];
        topIdx[pos] = topIdx[pos - 1];
        pos--;
      }
      topVal[pos] = w;
      topIdx[pos] = b;
    }
    const sum = topVal[0] + topVal[1] + topVal[2] + topVal[3] || 1;
    for (let k = 0; k < 4; k++) {
      skinIndex[i * 4 + k] = topIdx[k];
      skinWeight[i * 4 + k] = topVal[k] / sum;
    }
  }
}

// ---------------------------------------------------------------------------
// Cached Canonical Rest Geometries (built once in ~55 ms, cloned per viewport)
// ---------------------------------------------------------------------------
let _cachedTemplate = null;

function buildRestTemplate() {
  if (_cachedTemplate) return _cachedTemplate;

  const boneIdxByName = new Map(ALL_BONE_SHORT_NAMES.map((n, i) => [n, i]));
  const P = Object.fromEntries(ALL_BONE_SHORT_NAMES.map((n) => [n, restPos(n)]));

  // 1. Watertight Seamless Sweater SDF (Torso + Collar + Trapezius + Shoulders + Arms + Elbows + Cuffs)
  const lSh = P.LeftShoulder, lArm = P.LeftArm, lFore = P.LeftForeArm, lHand = P.LeftHand;
  const cuffL = [
    lFore[0] + 0.87 * (lHand[0] - lFore[0]),
    lFore[1] + 0.87 * (lHand[1] - lFore[1]),
    lFore[2] + 0.87 * (lHand[2] - lFore[2]),
  ];

  const sweaterSDF = (x, y, z) => {
    const ax = Math.abs(x); // Exact bilateral symmetry in T-pose

    // Continuous anatomical torso spine-to-yoke profile (y = 1.00 .. 1.515)
    let dTorso = 1e6;
    if (y >= 0.94 && y <= 1.58) {
      const yc = Math.max(1.01, Math.min(1.512, y));
      // Smooth anatomical width rx(y), depth rz(y), center zc(y)
      let rx, rz, zc;
      if (yc < 1.18) {
        const u = (yc - 1.01) / 0.17;
        rx = 0.136 + 0.012 * u;
        rz = 0.088 + 0.008 * u;
        zc = 0.005 - 0.004 * u;
      } else if (yc < 1.38) {
        const u = (yc - 1.18) / 0.20;
        rx = 0.148 + 0.032 * u;
        rz = 0.096 + 0.012 * u;
        zc = 0.001 - 0.022 * u;
      } else if (yc < 1.475) {
        // Broad upper pectoral / latissimus / shoulder yoke right at arm height!
        const u = (yc - 1.38) / 0.095;
        rx = 0.180 + 0.010 * Math.sin(u * Math.PI * 0.7);
        rz = 0.108 - 0.010 * u;
        zc = -0.021 - 0.014 * u;
      } else {
        // Neat crew-neck collar taper (1.475 .. 1.512)
        const u = (yc - 1.475) / 0.037;
        const s = u * u * (3 - 2 * u);
        rx = 0.182 * (1 - s) + 0.072 * s;
        rz = 0.098 * (1 - s) + 0.066 * s;
        zc = -0.035 * (1 - s) + -0.048 * s;
      }
      const dz = z - zc;
      // Super-ellipsoidal torso cross-section + clean rounded top/bottom caps
      const rRad = Math.hypot(ax / rx, dz / rz);
      const dSide = (rRad - 1.0) * Math.min(rx, rz);
      const dBot = 1.01 - y;
      const dTop = y - 1.512;
      const dVert = Math.max(dBot, dTop);
      const ex = Math.max(dSide, 0), ey = Math.max(dVert, 0);
      dTorso = Math.min(Math.max(dSide, dVert), 0) + Math.hypot(ex, ey) - 0.008;
    }

    // Trapezius / Clavicle natural downward slope from collar base out to deltoid
    const dTrap = sdTaperedCapsule(
      ax, y, z,
      0.052, 1.502, -0.042,
      lArm[0], lArm[1] - 0.016, lArm[2],
      0.050, 0.057
    );

    // Pectoral / Latissimus armpit web bridge (chest -> proximal humerus)
    const dAxilla = sdTaperedCapsule(
      ax, y, z,
      0.135, 1.425, -0.024,
      lArm[0] + 0.035, lArm[1] - 0.016, lArm[2],
      0.056, 0.050
    );

    // Upper arm -> Elbow -> Forearm cuff
    const dUpper = sdTaperedCapsule(
      ax, y, z,
      lArm[0] - 0.008, lArm[1] - 0.006, lArm[2],
      lFore[0], lFore[1], lFore[2],
      0.057, 0.048
    );
    const dFore = sdTaperedCapsule(
      ax, y, z,
      lFore[0], lFore[1], lFore[2],
      cuffL[0], cuffL[1], cuffL[2],
      0.047, 0.037
    );

    let d = smin(dTorso, dTrap, 0.050);
    d = smin(d, dAxilla, 0.046);
    const dSleeve = smin(dUpper, dFore, 0.024);
    d = smin(d, dSleeve, 0.046);
    return d;
  };

  const swRaw = extractSurfaceNets(sweaterSDF, [-0.73, 0.97, -0.17, 0.73, 1.56, 0.14], 0.012);
  const swNV = swRaw.positions.length / 3;
  const swSkinIdx = new Uint16Array(swNV * 4);
  const swSkinWgt = new Float32Array(swNV * 4);

  const bHips = boneIdxByName.get('Hips');
  const bSpine = boneIdxByName.get('Spine');
  const bSpine1 = boneIdxByName.get('Spine1');
  const bSpine2 = boneIdxByName.get('Spine2');
  const bNeck = boneIdxByName.get('Neck');

  for (let i = 0; i < swNV; i++) {
    const vx = swRaw.positions[i * 3], vy = swRaw.positions[i * 3 + 1], vz = swRaw.positions[i * 3 + 2];
    const isLeft = vx >= 0;
    const sgn = isLeft ? 1 : -1;
    const bSh = boneIdxByName.get(isLeft ? 'LeftShoulder' : 'RightShoulder');
    const bArm = boneIdxByName.get(isLeft ? 'LeftArm' : 'RightArm');
    const bFore = boneIdxByName.get(isLeft ? 'LeftForeArm' : 'RightForeArm');

    const cands = [
      [bHips,   pointSegDistSq(vx, vy, vz, 0, 0.98, 0.005, 0, 1.07, 0.005), 0.075],
      [bSpine,  pointSegDistSq(vx, vy, vz, 0, 1.077, 0.005, 0, 1.185, 0.002), 0.080],
      [bSpine1, pointSegDistSq(vx, vy, vz, 0, 1.185, 0.002, 0, 1.331, -0.015), 0.090],
      [bSpine2, Math.min(
        pointSegDistSq(vx, vy, vz, 0, 1.331, -0.015, 0, 1.475, -0.035),
        pointSegDistSq(vx, vy, vz, -0.135, 1.41, -0.022, 0.135, 1.41, -0.022)
      ), 0.092],
      [bNeck,   pointSegDistSq(vx, vy, vz, 0, 1.495, -0.045, 0, 1.535, -0.055), 0.048],
      [bSh,     pointSegDistSq(vx, vy, vz, sgn * 0.060, 1.508, -0.035, sgn * 0.195, 1.508, -0.034), 0.072],
      [bArm,    pointSegDistSq(vx, vy, vz, sgn * 0.205, 1.508, -0.034, sgn * 0.452, 1.508, -0.045), 0.068],
      [bFore,   pointSegDistSq(vx, vy, vz, sgn * 0.458, 1.508, -0.045, sgn * cuffL[0], cuffL[1], cuffL[2]), 0.054],
    ];

    const weights = cands.map(([bi, d2, sig]) => [bi, Math.exp(-d2 / (sig * sig))])
      .sort((a, b) => b[1] - a[1]);
    const sum = weights[0][1] + weights[1][1] + weights[2][1] + weights[3][1] || 1;
    for (let k = 0; k < 4; k++) {
      swSkinIdx[i * 4 + k] = weights[k][0];
      swSkinWgt[i * 4 + k] = weights[k][1] / sum;
    }
  }
  smoothSkinWeights(swRaw.indices, swSkinIdx, swSkinWgt, ALL_BONE_SHORT_NAMES.length, 5);

  // 2. Seamless LBS Neck + Hands (Wrist + Surface-Nets Palm + 5 Smooth Skinned Fingers per side)
  const ivoryPos = [];
  const ivoryNorm = [];
  const ivoryIdx = [];
  const ivorySkinIdx = [];
  const ivorySkinWgt = [];

  const appendMesh = (posArr, normArr, idxArr, sIdxArr, sWgtArr) => {
    const baseV = ivoryPos.length / 3;
    for (let i = 0; i < posArr.length; i++) ivoryPos.push(posArr[i]);
    for (let i = 0; i < normArr.length; i++) ivoryNorm.push(normArr[i]);
    for (let i = 0; i < idxArr.length; i++) ivoryIdx.push(idxArr[i] + baseV);
    for (let i = 0; i < sIdxArr.length; i++) ivorySkinIdx.push(sIdxArr[i]);
    for (let i = 0; i < sWgtArr.length; i++) ivorySkinWgt.push(sWgtArr[i]);
  };

  // 2a. Skinned Neck Column (tucked 3.5 cm inside crew-neck collar -> inside cranium base)
  {
    const nSides = 24, nRings = 8;
    const p0 = [0, 1.472, -0.046];
    const p1 = [0, 1.662, -0.032];
    const np = [], nn = [], ni = [], nsi = [], nsw = [];
    const bH = boneIdxByName.get('Head');
    for (let r = 0; r < nRings; r++) {
      const u = r / (nRings - 1);
      const cx = p0[0] + (p1[0] - p0[0]) * u;
      const cy = p0[1] + (p1[1] - p0[1]) * u;
      const cz = p0[2] + (p1[2] - p0[2]) * u;
      const radX = 0.056 - 0.008 * u;
      const radZ = 0.052 - 0.006 * u;
      const wSp2 = Math.max(0, 1 - u * 3.0);
      const wHead = Math.max(0, (u - 0.55) / 0.45);
      const wNeck = Math.max(0.05, 1 - wSp2 - wHead);
      const wSum = wSp2 + wNeck + wHead;
      for (let j = 0; j < nSides; j++) {
        const phi = (2 * Math.PI * j) / nSides;
        const cs = Math.cos(phi), sn = -Math.sin(phi);
        np.push(cx + radX * cs, cy, cz + radZ * sn);
        const nxv = cs / radX, nzv = sn / radZ, nl = Math.hypot(nxv, nzv);
        nn.push(nxv / nl, 0, nzv / nl);
        nsi.push(bNeck, bH, bSpine2, 0);
        nsw.push(wNeck / wSum, wHead / wSum, wSp2 / wSum, 0);
      }
    }
    for (let r = 0; r < nRings - 1; r++) {
      for (let j = 0; j < nSides; j++) {
        const jn = (j + 1) % nSides;
        const a = r * nSides + j, d = r * nSides + jn;
        const b = (r + 1) * nSides + j, c = (r + 1) * nSides + jn;
        ni.push(a, d, b, b, d, c);
      }
    }
    appendMesh(np, nn, ni, nsi, nsw);
  }

  // 2b. Build Left Hand (Surface-Nets Wrist+Palm + 5 Continuous LBS Skinned Fingers), then mirror to Right!
  const th1 = P.LeftHandThumb1, idx1 = P.LeftHandIndex1, mid1 = P.LeftHandMiddle1, rng1 = P.LeftHandRing1, pnk1 = P.LeftHandPinky1;
  const wristStart = [
    lFore[0] + 0.80 * (lHand[0] - lFore[0]), // Tucked 2 cm inside sweater cuff!
    lFore[1] + 0.80 * (lHand[1] - lFore[1]),
    lFore[2] + 0.80 * (lHand[2] - lFore[2]),
  ];
  const palmSDF = (x, y, z) => {
    let d = sdTaperedCapsule(x, y, z, wristStart[0], wristStart[1], wristStart[2], lHand[0], lHand[1], lHand[2], 0.032, 0.027);
    const knuckles = [
      [idx1, 0.0135], [mid1, 0.0135], [rng1, 0.0128], [pnk1, 0.0118],
    ];
    for (const [kp, kr] of knuckles) {
      d = smin(d, sdTaperedCapsule(x, y, z, lHand[0], lHand[1], lHand[2], kp[0], kp[1], kp[2], 0.024, kr), 0.012);
    }
    for (let k = 0; k < knuckles.length - 1; k++) {
      const [ka, ra] = knuckles[k], [kb, rb] = knuckles[k + 1];
      d = smin(d, sdTaperedCapsule(x, y, z, ka[0], ka[1], ka[2], kb[0], kb[1], kb[2], ra, rb), 0.010);
    }
    // Fleshy thumb thenar eminence
    d = smin(d, sdTaperedCapsule(x, y, z, lHand[0] + 0.010, lHand[1] - 0.004, lHand[2] + 0.008, th1[0], th1[1], th1[2], 0.022, 0.0145), 0.014);
    d = smin(d, sdTaperedCapsule(x, y, z, th1[0], th1[1], th1[2], idx1[0] - 0.018, idx1[1] - 0.004, idx1[2], 0.013, 0.012), 0.012);
    return d;
  };
  const leftPalm = extractSurfaceNets(palmSDF, [0.64, 1.45, -0.12, 0.85, 1.55, 0.01], 0.0045);

  const buildSideHand = (side) => {
    const isLeft = side === 'Left';
    const sgn = isLeft ? 1 : -1;
    const bFore = boneIdxByName.get(`${side}ForeArm`);
    const bHand = boneIdxByName.get(`${side}Hand`);
    const bThumb1 = boneIdxByName.get(`${side}HandThumb1`);

    // Add Palm (mirrored if Right)
    const nPV = leftPalm.positions.length / 3;
    const pPos = new Float32Array(leftPalm.positions.length);
    const pNorm = new Float32Array(leftPalm.normals.length);
    const pIdx = new Uint32Array(leftPalm.indices.length);
    const pSIdx = new Uint16Array(nPV * 4);
    const pSWgt = new Float32Array(nPV * 4);

    for (let i = 0; i < nPV; i++) {
      const lx = leftPalm.positions[i * 3], ly = leftPalm.positions[i * 3 + 1], lz = leftPalm.positions[i * 3 + 2];
      pPos[i * 3] = sgn * lx; pPos[i * 3 + 1] = ly; pPos[i * 3 + 2] = lz;
      pNorm[i * 3] = sgn * leftPalm.normals[i * 3]; pNorm[i * 3 + 1] = leftPalm.normals[i * 3 + 1]; pNorm[i * 3 + 2] = leftPalm.normals[i * 3 + 2];

      const dFore2 = pointSegDistSq(lx, ly, lz, wristStart[0], wristStart[1], wristStart[2], lHand[0] - 0.01, lHand[1], lHand[2]);
      const dHand2 = pointSegDistSq(lx, ly, lz, lHand[0], lHand[1], lHand[2], mid1[0], mid1[1], mid1[2]);
      const dTh2 = pointSegDistSq(lx, ly, lz, th1[0] - 0.01, th1[1], th1[2], th1[0] + 0.01, th1[1], th1[2]);
      const wF = Math.exp(-dFore2 / (0.026 * 0.026));
      const wH = Math.exp(-dHand2 / (0.048 * 0.048));
      const wT = 0.45 * Math.exp(-dTh2 / (0.020 * 0.020));
      const wSum = wF + wH + wT || 1;
      pSIdx[i * 4] = bHand; pSIdx[i * 4 + 1] = bFore; pSIdx[i * 4 + 2] = bThumb1; pSIdx[i * 4 + 3] = 0;
      pSWgt[i * 4] = wH / wSum; pSWgt[i * 4 + 1] = wF / wSum; pSWgt[i * 4 + 2] = wT / wSum; pSWgt[i * 4 + 3] = 0;
    }
    for (let t = 0; t < leftPalm.indices.length; t += 3) {
      pIdx[t] = leftPalm.indices[t];
      pIdx[t + 1] = isLeft ? leftPalm.indices[t + 1] : leftPalm.indices[t + 2];
      pIdx[t + 2] = isLeft ? leftPalm.indices[t + 2] : leftPalm.indices[t + 1];
    }
    appendMesh(pPos, pNorm, pIdx, pSIdx, pSWgt);

    // 5 Continuous 14-Ring LBS-Skinned Fingers (anchored inside palm -> hemispherical tip)
    const fingerSpecs = [
      ['Thumb',  [0.0142, 0.0124, 0.0108, 0.0092]],
      ['Index',  [0.0122, 0.0105, 0.0090, 0.0076]],
      ['Middle', [0.0125, 0.0108, 0.0092, 0.0078]],
      ['Ring',   [0.0116, 0.0100, 0.0086, 0.0073]],
      ['Pinky',  [0.0104, 0.0090, 0.0078, 0.0066]],
    ];
    const pHandSide = P[`${side}Hand`];
    for (const [fg, rads] of fingerSpecs) {
      const b1 = boneIdxByName.get(`${side}Hand${fg}1`);
      const b2 = boneIdxByName.get(`${side}Hand${fg}2`);
      const b3 = boneIdxByName.get(`${side}Hand${fg}3`);
      const j1 = P[`${side}Hand${fg}1`];
      const j2 = P[`${side}Hand${fg}2`];
      const j3 = P[`${side}Hand${fg}3`];
      const rootP = [
        pHandSide[0] + 0.82 * (j1[0] - pHandSide[0]),
        pHandSide[1] + 0.82 * (j1[1] - pHandSide[1]),
        pHandSide[2] + 0.82 * (j1[2] - pHandSide[2]),
      ];
      const dx3 = j3[0] - j2[0], dy3 = j3[1] - j2[1], dz3 = j3[2] - j2[2];
      const len3 = Math.hypot(dx3, dy3, dz3) || 0.02;
      const tipP = [j3[0] + (dx3 / len3) * (len3 * 0.88), j3[1] + (dy3 / len3) * (len3 * 0.88), j3[2] + (dz3 / len3) * (len3 * 0.88)];

      // Piecewise path: [rootP (s=-0.25), j1 (s=0), j2 (s=1), j3 (s=2), tipP (s=3)]
      const sampleSamples = [
        [-0.25, rootP, rads[0] * 1.06, [bHand, b1, b2, b3], [0.65, 0.35, 0, 0]],
        [0.00,  j1,    rads[0],        [bHand, b1, b2, b3], [0.22, 0.78, 0, 0]],
        [0.50,  [0.5*(j1[0]+j2[0]), 0.5*(j1[1]+j2[1]), 0.5*(j1[2]+j2[2])], 0.5*(rads[0]+rads[1]), [b1, b2, bHand, b3], [0.85, 0.15, 0, 0]],
        [1.00,  j2,    rads[1],        [b1, b2, b3, bHand], [0.35, 0.65, 0, 0]],
        [1.50,  [0.5*(j2[0]+j3[0]), 0.5*(j2[1]+j3[1]), 0.5*(j2[2]+j3[2])], 0.5*(rads[1]+rads[2]), [b2, b1, b3, bHand], [0.80, 0.10, 0.10, 0]],
        [2.00,  j3,    rads[2],        [b2, b3, b1, bHand], [0.35, 0.65, 0, 0]],
        [2.65,  [j3[0]+0.65*(tipP[0]-j3[0]), j3[1]+0.65*(tipP[1]-j3[1]), j3[2]+0.65*(tipP[2]-j3[2])], rads[3], [b3, b2, b1, bHand], [0.92, 0.08, 0, 0]],
        [2.90,  [j3[0]+0.90*(tipP[0]-j3[0]), j3[1]+0.90*(tipP[1]-j3[1]), j3[2]+0.90*(tipP[2]-j3[2])], rads[3]*0.72, [b3, b2, b1, bHand], [1.0, 0, 0, 0]],
        [3.02,  tipP,  rads[3]*0.25,   [b3, b2, b1, bHand], [1.0, 0, 0, 0]],
      ];

      const ax = new THREE.Vector3(tipP[0] - rootP[0], tipP[1] - rootP[1], tipP[2] - rootP[2]).normalize();
      const upRef = new THREE.Vector3(0, 1, 0);
      const uVec = new THREE.Vector3().crossVectors(upRef, ax).normalize();
      const vVec = new THREE.Vector3().crossVectors(ax, uVec).normalize();

      const nSideF = 12;
      const fp = [], fn = [], fi = [], fsi = [], fsw = [];
      for (const [, cp, rk, bi4, bw4] of sampleSamples) {
        for (let j = 0; j < nSideF; j++) {
          const ang = (2 * Math.PI * j) / nSideF;
          const cs = Math.cos(ang), sn = Math.sin(ang);
          const rx = cs * uVec.x + sn * vVec.x;
          const ry = cs * uVec.y + sn * vVec.y;
          const rz = cs * uVec.z + sn * vVec.z;
          fp.push(cp[0] + rk * rx, cp[1] + rk * ry, cp[2] + rk * rz);
          fn.push(rx, ry, rz);
          fsi.push(bi4[0], bi4[1], bi4[2], bi4[3]);
          fsw.push(bw4[0], bw4[1], bw4[2], bw4[3]);
        }
      }
      const nRingsF = sampleSamples.length;
      for (let r = 0; r < nRingsF - 1; r++) {
        for (let j = 0; j < nSideF; j++) {
          const jn = (j + 1) % nSideF;
          const a = r * nSideF + j, d = r * nSideF + jn;
          const b = (r + 1) * nSideF + j, c = (r + 1) * nSideF + jn;
          fi.push(a, d, b, b, d, c);
        }
      }
      // Tip cap fan
      const tipCenterIdx = fp.length / 3;
      fp.push(tipP[0] + ax.x * rads[3] * 0.12, tipP[1] + ax.y * rads[3] * 0.12, tipP[2] + ax.z * rads[3] * 0.12);
      fn.push(ax.x, ax.y, ax.z);
      fsi.push(b3, 0, 0, 0);
      fsw.push(1, 0, 0, 0);
      const lastRing = (nRingsF - 1) * nSideF;
      for (let j = 0; j < nSideF; j++) {
        fi.push(lastRing + j, lastRing + ((j + 1) % nSideF), tipCenterIdx);
      }
      appendMesh(fp, fn, fi, fsi, fsw);
    }
  };
  buildSideHand('Left');
  buildSideHand('Right');

  const makeBufferGeom = (pos, norm, idx, sIdx, sWgt) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(norm), 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(sIdx), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(sWgt), 4));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    return g;
  };

  _cachedTemplate = {
    sweaterGeom: makeBufferGeom(swRaw.positions, swRaw.normals, swRaw.indices, swSkinIdx, swSkinWgt),
    ivorySkinnedGeom: makeBufferGeom(ivoryPos, ivoryNorm, ivoryIdx, ivorySkinIdx, ivorySkinWgt),
  };
  return _cachedTemplate;
}

// ---------------------------------------------------------------------------
// Build Complete Rig + SkinnedMeshes + Sculpted Expressive Head
// ---------------------------------------------------------------------------
export function buildStudioAvatarInstance(accentHex = 0xff9d4c, showTrail = false) {
  const { sweaterGeom, ivorySkinnedGeom } = buildRestTemplate();

  const root = new THREE.Group();
  root.name = 'StudioSignerRoot';

  const bonesByShort = new Map();
  const bonesOrdered = [];
  for (const short of ALL_BONE_SHORT_NAMES) {
    const b = new THREE.Bone();
    b.name = `mixamorig${short}`;
    b.quaternion.fromArray(restLocal(short));
    bonesByShort.set(short, b);
    bonesOrdered.push(b);
  }
  for (const short of ALL_BONE_SHORT_NAMES) {
    const pShort = parentOf(short);
    const b = bonesByShort.get(short);
    if (!pShort) root.add(b);
    else bonesByShort.get(pShort).add(b);
  }
  // Set exact local bone offsets from canonical world rest positions
  const visited = new Set();
  const initPos = (short) => {
    if (visited.has(short)) return;
    const pShort = parentOf(short);
    if (pShort) initPos(pShort);
    visited.add(short);
    const b = bonesByShort.get(short);
    const wp = new THREE.Vector3().fromArray(restPos(short));
    if (!pShort) {
      b.position.copy(wp);
    } else {
      const pb = bonesByShort.get(pShort);
      pb.updateMatrixWorld(true);
      b.position.copy(pb.worldToLocal(wp));
    }
    b.updateMatrixWorld(true);
  };
  for (const short of ALL_BONE_SHORT_NAMES) initPos(short);
  root.updateMatrixWorld(true);

  const skeleton = new THREE.Skeleton(bonesOrdered);

  const slateMat = new THREE.MeshStandardMaterial({
    color: '#36455a',
    roughness: 0.72,
    metalness: 0.04,
  });
  const ivoryMat = new THREE.MeshStandardMaterial({
    color: '#f2e6d8',
    roughness: 0.68,
    metalness: 0.03,
  });
  const browMat = new THREE.MeshStandardMaterial({
    color: '#221813',
    roughness: 0.58,
    metalness: 0.02,
  });
  const scleraMat = new THREE.MeshStandardMaterial({
    color: '#fafbfe',
    roughness: 0.28,
    metalness: 0.02,
  });
  const irisMat = new THREE.MeshStandardMaterial({
    color: '#1b2c42',
    roughness: 0.20,
    metalness: 0.05,
  });
  const lipMat = new THREE.MeshStandardMaterial({
    color: '#bf8375',
    roughness: 0.58,
    metalness: 0.02,
  });
  const oralMat = new THREE.MeshStandardMaterial({
    color: '#422222',
    roughness: 0.85,
    metalness: 0.0,
  });

  const sweaterMesh = new THREE.SkinnedMesh(sweaterGeom.clone(), slateMat);
  sweaterMesh.name = 'SweaterBody';
  sweaterMesh.frustumCulled = false;
  root.add(sweaterMesh);
  sweaterMesh.bind(skeleton, root.matrixWorld);

  const handsNeckMesh = new THREE.SkinnedMesh(ivorySkinnedGeom.clone(), ivoryMat);
  handsNeckMesh.name = 'HandsAndNeck';
  handsNeckMesh.frustumCulled = false;
  root.add(handsNeckMesh);
  handsNeckMesh.bind(skeleton, root.matrixWorld);

  // Sculpted Studio-Clay Head + High-Visibility 3D Eyebrows, Eyelids, Gaze & Articulated Mouth
  const headBone = bonesByShort.get('Head');
  const headRig = new THREE.Group();
  headRig.position.set(0, 0.082, 0.020);
  headBone.add(headRig);

  const craniumGeom = new THREE.SphereGeometry(1, 36, 28);
  const cPos = craniumGeom.attributes.position;
  for (let i = 0; i < cPos.count; i++) {
    let x = cPos.getX(i), y = cPos.getY(i), z = cPos.getZ(i);
    const jawTaper = y < 0 ? 1.0 + 0.24 * y : 1.0;
    const chinDepth = y < 0 ? 1.0 + 0.12 * y : 1.0;
    cPos.setXYZ(i, x * 0.094 * jawTaper, y * 0.120, z * 0.105 * chinDepth);
  }
  craniumGeom.computeVertexNormals();
  headRig.add(new THREE.Mesh(craniumGeom, ivoryMat));

  const earGeom = new THREE.SphereGeometry(1, 14, 12);
  earGeom.scale(0.012, 0.026, 0.016);
  for (const sgn of [-1, 1]) {
    const ear = new THREE.Mesh(earGeom, ivoryMat);
    ear.position.set(sgn * 0.092, -0.005, -0.004);
    headRig.add(ear);
  }

  const noseCurve = new THREE.LineCurve3(
    new THREE.Vector3(0, 0.014, 0.096),
    new THREE.Vector3(0, -0.022, 0.112)
  );
  const noseBridge = new THREE.Mesh(new THREE.TubeGeometry(noseCurve, 4, 0.0105, 12, false), ivoryMat);
  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.012, 14, 12), ivoryMat);
  noseTip.position.set(0, -0.022, 0.112);
  headRig.add(noseBridge, noseTip);

  // Expressive Eyes + Sculpted Upper Clay Eyelids
  const eyes = [];
  const lidGeom = new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
  for (const sgn of [-1, 1]) {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(sgn * 0.036, 0.010, 0.094);
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), scleraMat);
    sclera.scale.set(0.0170, 0.0140, 0.0098);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), irisMat);
    iris.scale.set(0.0092, 0.0092, 0.0050);
    iris.position.set(0, 0, 0.0074);
    const upperLid = new THREE.Mesh(lidGeom, ivoryMat);
    upperLid.scale.set(0.0182, 0.0152, 0.0110);
    upperLid.rotation.x = -0.32;
    eyeGroup.add(sclera, iris, upperLid);
    headRig.add(eyeGroup);
    eyes.push({ sclera, iris, upperLid });
  }

  // Bold Articulated 6-Node 3D Eyebrow Assemblies (unmistakable CC20 Raise & CC21 Furrow)
  const browNodes = [];
  const nodeSphereGeom = new THREE.SphereGeometry(1, 10, 8);
  const segCylGeom = new THREE.CylinderGeometry(1, 1, 1, 10, 1, false);
  for (const sgn of [-1, 1]) {
    const joints = [];
    const segs = [];
    for (let k = 0; k < 6; k++) {
      const r = 0.0085 - 0.0026 * (k / 5);
      const sp = new THREE.Mesh(nodeSphereGeom, browMat);
      sp.scale.setScalar(r);
      headRig.add(sp);
      joints.push({ mesh: sp, r });
      if (k < 5) {
        const cyl = new THREE.Mesh(segCylGeom, browMat);
        headRig.add(cyl);
        segs.push(cyl);
      }
    }
    browNodes.push({ sgn, joints, segs });
  }

  // Articulated 5-Node 3D Lip Curve (smile on raise/greeting, purse on Wh-furrow, part on CC23)
  const mouthJoints = [];
  const mouthSegs = [];
  for (let k = 0; k < 5; k++) {
    const r = 0.0046 - 0.0010 * Math.abs(k - 2) * 0.5;
    const sp = new THREE.Mesh(nodeSphereGeom, lipMat);
    sp.scale.setScalar(r);
    headRig.add(sp);
    mouthJoints.push({ mesh: sp, r });
    if (k < 4) {
      const cyl = new THREE.Mesh(segCylGeom, lipMat);
      headRig.add(cyl);
      mouthSegs.push(cyl);
    }
  }
  const oralCavity = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), oralMat);
  oralCavity.position.set(0, -0.051, 0.094);
  oralCavity.visible = false;
  headRig.add(oralCavity);

  const upY = new THREE.Vector3(0, 1, 0);
  const tmpDir = new THREE.Vector3();
  function updateFaceRig(expr, blink = 0, gazeX = 0, gazeY = 0) {
    const raise = Math.max(0, Math.min(1.25, (expr?.browRaise || 0) * 1.35));
    const furrow = Math.max(0, Math.min(1.25, (expr?.browFurrow || 0) * 1.35));
    const mouth = Math.max(0, Math.min(1, expr?.mouthOpen || 0));

    const openY = Math.max(0.0016, 0.0140 * (1 - 0.92 * blink - 0.34 * furrow + 0.28 * raise));
    const lidPitch = -0.34 + 0.95 * blink + 0.42 * furrow - 0.28 * raise;
    for (const { sclera, iris, upperLid } of eyes) {
      sclera.scale.set(0.0170, openY, 0.0098);
      iris.visible = blink < 0.78;
      iris.scale.set(0.0092, Math.min(0.0094, openY * 0.88), 0.0050);
      iris.position.set(gazeX * 0.013, gazeY * 0.012, 0.0074);
      upperLid.rotation.x = lidPitch;
    }

    for (const { sgn, joints, segs } of browNodes) {
      for (let k = 0; k < 6; k++) {
        const u = k / 5;
        // Inner corner pinches strongly inward & downward on CC21 furrow; lifts into high arch on CC20 raise
        const bx = sgn * (0.0135 + 0.046 * u - 0.0085 * furrow * Math.pow(1 - u, 1.2));
        const baseArch = Math.sin(u * Math.PI) * (0.0075 + 0.0065 * raise);
        const by =
          0.033
          + baseArch
          + 0.027 * raise * (1 - 0.18 * u)
          - 0.027 * furrow * Math.pow(1 - u, 1.15)
          + 0.009 * furrow * u;
        const bz = 0.101 - 0.015 * Math.pow(u, 1.6) + 0.006 * furrow * (1 - u) + 0.002 * raise;
        joints[k].mesh.position.set(bx, by, bz);
      }
      for (let k = 0; k < 5; k++) {
        const pA = joints[k].mesh.position, pB = joints[k + 1].mesh.position;
        tmpDir.subVectors(pB, pA);
        const len = tmpDir.length() || 1e-4;
        const cyl = segs[k];
        cyl.position.addVectors(pA, pB).multiplyScalar(0.5);
        cyl.quaternion.setFromUnitVectors(upY, tmpDir.divideScalar(len));
        const rMid = 0.5 * (joints[k].r + joints[k + 1].r);
        cyl.scale.set(rMid, len, rMid);
      }
    }

    // Expressive mouth curve: gentle smile on pleasant/raise, narrowed earnest purse on Wh-furrow, aperture on CC23
    const smile = Math.max(0, raise * 0.75 - furrow * 0.6);
    const purse = Math.min(1, furrow * 0.7);
    const halfW = 0.022 * (1 - 0.22 * purse - 0.12 * mouth);
    for (let k = 0; k < 5; k++) {
      const s = (k / 4) * 2 - 1; // -1 .. +1
      const s2 = s * s;
      const mx = s * halfW;
      const cornerLift = 0.0068 * smile * s2 - 0.0042 * purse * s2;
      const openDrop = -0.0045 * mouth * (1 - s2);
      const my = -0.050 + cornerLift + openDrop - 0.002 * furrow;
      const mz = 0.097 - 0.008 * s2 + 0.002 * purse;
      mouthJoints[k].mesh.position.set(mx, my, mz);
    }
    for (let k = 0; k < 4; k++) {
      const pA = mouthJoints[k].mesh.position, pB = mouthJoints[k + 1].mesh.position;
      tmpDir.subVectors(pB, pA);
      const len = tmpDir.length() || 1e-4;
      const cyl = mouthSegs[k];
      cyl.position.addVectors(pA, pB).multiplyScalar(0.5);
      cyl.quaternion.setFromUnitVectors(upY, tmpDir.divideScalar(len));
      const rMid = 0.5 * (mouthJoints[k].r + mouthJoints[k + 1].r);
      cyl.scale.set(rMid, len, rMid);
    }
    oralCavity.visible = mouth > 0.08;
    if (oralCavity.visible) {
      oralCavity.position.set(0, -0.050 - 0.002 * mouth, 0.093);
      oralCavity.scale.set(halfW * 0.78, 0.003 + 0.011 * mouth, 0.006);
    }
  }
  updateFaceRig(null, 0, 0, 0);

  // Clean Minimalist Core-Stroke 3D Trajectory Ribbon:
  // Avatar hands keep 100% of their natural micro-movements, while the drawn ribbon
  // ONLY traces the denoised, core meaning-carrying stroke of each sign and fades out cleanly!
  let trailLine = null;
  let trailMat = null;
  const rawStrokePts = [];
  const MAX_TRAIL = 28;
  const TRAIL_SIDES = 6;
  let smoothAnchor = null;
  let currentStrokeId = null;
  let trailOpacity = 0.0;

  if (showTrail) {
    const maxVerts = MAX_TRAIL * TRAIL_SIDES;
    const maxTris = (MAX_TRAIL - 1) * TRAIL_SIDES * 2;
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(maxVerts * 3), 3));
    geom.setAttribute('color', new THREE.BufferAttribute(new Float32Array(maxVerts * 3), 3));
    const idxBuf = new Uint16Array(maxTris * 3);
    let ptr = 0;
    for (let r = 0; r < MAX_TRAIL - 1; r++) {
      for (let j = 0; j < TRAIL_SIDES; j++) {
        const jn = (j + 1) % TRAIL_SIDES;
        const a = r * TRAIL_SIDES + j, d = r * TRAIL_SIDES + jn;
        const b = (r + 1) * TRAIL_SIDES + j, c = (r + 1) * TRAIL_SIDES + jn;
        idxBuf[ptr++] = a; idxBuf[ptr++] = d; idxBuf[ptr++] = b;
        idxBuf[ptr++] = b; idxBuf[ptr++] = d; idxBuf[ptr++] = c;
      }
    }
    geom.setIndex(new THREE.BufferAttribute(idxBuf, 1));
    geom.setDrawRange(0, 0);
    trailMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    trailLine = new THREE.Mesh(geom, trailMat);
    trailLine.frustumCulled = false;
  }

  const updateTrail = (opts = false) => {
    if (!trailLine || !trailMat) return;
    const isObj = typeof opts === 'object' && opts !== null;
    const reset = isObj ? Boolean(opts.reset) : Boolean(opts);
    const active = isObj ? (opts.active ?? true) : true;
    const strokeId = isObj ? (opts.strokeId ?? 'default') : 'default';
    const isCircle = isObj ? Boolean(opts.isCircle) : false;
    const tensionScale = isObj ? (opts.tensionScale ?? 1.0) : 1.0;
    const dt = isObj ? (opts.dt ?? 1 / 60) : 1 / 60;

    if (reset) {
      rawStrokePts.length = 0;
      smoothAnchor = null;
      currentStrokeId = null;
      trailOpacity = 0.0;
      trailMat.opacity = 0.0;
      trailLine.geometry.setDrawRange(0, 0);
      return;
    }

    if (!active) {
      // Outside the core meaning stroke: hold the clean brushstroke in space and gently fade it out!
      trailOpacity = Math.max(0, trailOpacity - dt * 2.4);
      trailMat.opacity = trailOpacity;
      if (trailOpacity <= 0.01) {
        rawStrokePts.length = 0;
        smoothAnchor = null;
        trailLine.geometry.setDrawRange(0, 0);
      }
      return;
    }

    // Starting a brand-new word's core meaning stroke -> clear previous word's stroke cleanly!
    if (strokeId !== currentStrokeId) {
      rawStrokePts.length = 0;
      smoothAnchor = null;
      currentStrokeId = strokeId;
      trailLine.geometry.setDrawRange(0, 0);
    }

    const handB = bonesByShort.get('RightHand');
    const idx1 = bonesByShort.get('RightHandIndex1');
    const idx2 = bonesByShort.get('RightHandIndex2');
    if (!handB || !idx1 || !idx2) return;
    root.updateMatrixWorld(true);

    // Track the stable semantic palm/knuckle center rather than twitchy distal fingertips!
    const pHand = handB.getWorldPosition(new THREE.Vector3());
    const pIdx2 = idx2.getWorldPosition(new THREE.Vector3());
    const targetPt = pHand.multiplyScalar(0.38).addScaledVector(pIdx2, 0.62);

    // Strong spatial low-pass filter so minor hand tremors/wobbles never clutter the line
    if (!smoothAnchor) {
      smoothAnchor = targetPt.clone();
      rawStrokePts.push(smoothAnchor.clone());
    } else {
      const fAlpha = 1 - Math.exp(-5.8 * dt);
      smoothAnchor.lerp(targetPt, fAlpha);
      const lastPt = rawStrokePts[rawStrokePts.length - 1];
      if (!lastPt || smoothAnchor.distanceTo(lastPt) >= 0.0085) {
        rawStrokePts.push(smoothAnchor.clone());
        if (rawStrokePts.length > MAX_TRAIL) rawStrokePts.shift();
      }
    }

    const nPts = rawStrokePts.length;
    if (nPts < 2) {
      trailLine.geometry.setDrawRange(0, 0);
      return;
    }

    // Suppress tiny in-place hand wobbles (< 3.2 cm net vector, unless tracing a circular chest sign)
    const netSpan = rawStrokePts[0].distanceTo(rawStrokePts[nPts - 1]);
    let arcLen = 0;
    for (let i = 1; i < nPts; i++) arcLen += rawStrokePts[i].distanceTo(rawStrokePts[i - 1]);
    const meaningful = isCircle ? arcLen >= 0.075 : netSpan >= 0.032;
    if (!meaningful) {
      trailLine.geometry.setDrawRange(0, 0);
      return;
    }

    trailOpacity = 0.86;
    trailMat.opacity = trailOpacity;

    // Apply 2 passes of 3-point curve smoothing on interior points for razor-clean calligraphic lines
    let cleanPts = rawStrokePts;
    for (let pass = 0; pass < 2; pass++) {
      const prev = cleanPts;
      cleanPts = prev.map((p, i) => {
        if (i === 0 || i === nPts - 1) return p;
        return new THREE.Vector3()
          .addScaledVector(prev[i - 1], 0.25)
          .addScaledVector(p, 0.50)
          .addScaledVector(prev[i + 1], 0.25);
      });
    }

    const posAttr = trailLine.geometry.attributes.position;
    const colAttr = trailLine.geometry.attributes.color;
    const cTeal = new THREE.Color(0x3fd0c9);
    const cAccent = new THREE.Color(accentHex);
    const cTmp = new THREE.Color();
    const tang = new THREE.Vector3();
    const uAxis = new THREE.Vector3();
    const vAxis = new THREE.Vector3();
    const refUp = new THREE.Vector3(0, 1, 0);
    const refX = new THREE.Vector3(1, 0, 0);

    for (let i = 0; i < nPts; i++) {
      const pPrev = cleanPts[Math.max(0, i - 1)];
      const pNext = cleanPts[Math.min(nPts - 1, i + 1)];
      tang.subVectors(pNext, pPrev);
      if (tang.lengthSq() < 1e-8) tang.set(0, 0, 1);
      else tang.normalize();
      const upCand = Math.abs(tang.dot(refUp)) > 0.9 ? refX : refUp;
      uAxis.crossVectors(upCand, tang).normalize();
      vAxis.crossVectors(tang, uAxis).normalize();

      const alpha = Math.pow(i / (nPts - 1), 1.3);
      const taperEnd = i === nPts - 1 ? 0.55 : 1.0;
      const rad = (0.0014 + 0.0038 * alpha) * taperEnd * tensionScale;
      cTmp.copy(cTeal).lerp(cAccent, alpha);

      for (let j = 0; j < TRAIL_SIDES; j++) {
        const ang = (2 * Math.PI * j) / TRAIL_SIDES;
        const cs = Math.cos(ang), sn = Math.sin(ang);
        const vx = cleanPts[i].x + rad * (cs * uAxis.x + sn * vAxis.x);
        const vy = cleanPts[i].y + rad * (cs * uAxis.y + sn * vAxis.y);
        const vz = cleanPts[i].z + rad * (cs * uAxis.z + sn * vAxis.z);
        const vi = i * TRAIL_SIDES + j;
        posAttr.setXYZ(vi, vx, vy, vz);
        colAttr.setXYZ(vi, cTmp.r, cTmp.g, cTmp.b);
      }
    }
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    trailLine.geometry.setDrawRange(0, (nPts - 1) * TRAIL_SIDES * 6);
  };

  return {
    root,
    skeleton,
    bonesByShort,
    bonesOrdered,
    sweaterMesh,
    handsNeckMesh,
    headRig,
    updateFaceRig,
    trailLine,
    updateTrail,
  };
}
