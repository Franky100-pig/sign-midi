// Seamless Studio-Clay SkinnedMesh ASL interpreter.
// Built once as a smooth implicit-surface sculpture bound to the canonical
// 52-bone Mixamo rest skeleton (same rest transforms as CC0 signer.glb), so
// every StudioGalt mocap clip retargets identically without loading a GLB.
import * as THREE from 'three';

// [name (sanitized Mixamo), parent, tx, ty, tz] — topological order.
const BONE_SPEC = [
  ['mixamorigHips', '', 0.0011, 0.9119, 0.0261],
  ['mixamorigSpine', 'mixamorigHips', -0.0011, 0.1093, 0.0041],
  ['mixamorigSpine1', 'mixamorigSpine', 0, 0.1044, 0.0065],
  ['mixamorigSpine2', 'mixamorigSpine1', 0, 0.1256, -0.0438],
  ['mixamorigNeck', 'mixamorigSpine2', 0, 0.1562, 0.0139],
  ['mixamorigHead', 'mixamorigNeck', -0.0019, 0.0588, 0.0222],
  ['mixamorigLeftShoulder', 'mixamorigSpine2', 0.0665, 0.1283, 0.0505],
  ['mixamorigLeftArm', 'mixamorigLeftShoulder', 0.1012, -0.0366, -0.0288],
  ['mixamorigLeftForeArm', 'mixamorigLeftArm', 0.1452, -0.1753, -0.0014],
  ['mixamorigLeftHand', 'mixamorigLeftForeArm', 0.1182, -0.1041, 0.1625],
  ['mixamorigRightShoulder', 'mixamorigSpine2', -0.0575, 0.1288, 0.0298],
  ['mixamorigRightArm', 'mixamorigRightShoulder', -0.1102, -0.0370, -0.0081],
  ['mixamorigRightForeArm', 'mixamorigRightArm', -0.1452, -0.1753, -0.0014],
  ['mixamorigRightHand', 'mixamorigRightForeArm', -0.1182, -0.1041, 0.1625],
  ['mixamorigLeftUpLeg', 'mixamorigHips', 0.1093, -0.0450, -0.0138],
  ['mixamorigLeftLeg', 'mixamorigLeftUpLeg', 0.0478, -0.4181, 0.0197],
  ['mixamorigLeftFoot', 'mixamorigLeftLeg', 0.0615, -0.3753, -0.0329],
  ['mixamorigLeftToeBase', 'mixamorigLeftFoot', -0.0062, -0.0555, 0.1394],
  ['mixamorigRightUpLeg', 'mixamorigHips', -0.1115, -0.0450, -0.0138],
  ['mixamorigRightLeg', 'mixamorigRightUpLeg', -0.0478, -0.4181, 0.0197],
  ['mixamorigRightFoot', 'mixamorigRightLeg', -0.0615, -0.3753, -0.0329],
  ['mixamorigRightToeBase', 'mixamorigRightFoot', 0.0062, -0.0555, 0.1394],
];

// Finger chains use the exact signer.glb local translations per hand.
const FINGER_OFFSETS = {
  Index1: [0.0184, -0.0422, 0.0888], Index2: [0.0036, -0.0135, 0.0210], Index3: [0.0002, -0.0150, 0.0170],
  Middle1: [0.0296, -0.0566, 0.0722], Middle2: [0.0104, -0.0214, 0.0212], Middle3: [0.0034, -0.0184, 0.0165],
  Ring1: [0.0385, -0.0627, 0.0553], Ring2: [0.0115, -0.0208, 0.0152], Ring3: [0.0048, -0.0192, 0.0131],
  Pinky1: [0.0434, -0.0688, 0.0367], Pinky2: [0.0062, -0.0182, 0.0097], Pinky3: [0.0023, -0.0127, 0.0060],
  Thumb1: [-0.0117, -0.0146, 0.0378], Thumb2: [-0.0100, -0.0050, 0.0239], Thumb3: [-0.0111, -0.0146, 0.0309],
};
for (const side of ['Left', 'Right']) {
  const s = side === 'Left' ? 1 : -1;
  const hand = `mixamorig${side}Hand`;
  let prev = hand;
  BONE_SPEC.push([hand, `mixamorig${side}ForeArm`, 0.1182 * s, -0.1041, 0.1625]);
  for (const finger of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) {
    for (let k = 1; k <= 3; k++) {
      const o = FINGER_OFFSETS[`${finger}${k}`];
      const name = `${hand}${finger}${k}`;
      BONE_SPEC.push([name, prev, o[0] * s, o[1], o[2]]);
      prev = name;
    }
    prev = hand;
  }
}

const REST = {};
for (const [name, parent, tx, ty, tz] of BONE_SPEC) {
  const p = parent ? REST[parent] : [0, 0, 0];
  REST[name] = [p[0] + tx, p[1] + ty, p[2] + tz];
}
const V = (name) => new THREE.Vector3(...REST[name]);
const lerpV = (a, b, t) => new THREE.Vector3().lerpVectors(V(a), V(b), t);

// ---------------------------------------------------------------------------
// Implicit surface: smooth-min blended tapered capsules + ellipsoids.
// This produces one continuous, seam-free clay mesh for torso, arms, hands,
// fingers and head (no disjoint primitives or hard joint gaps).
// ---------------------------------------------------------------------------
function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function makeCapsule(a, b, ra, rb, bone, k = 0.03) {
  const ba = new THREE.Vector3().subVectors(b, a);
  const l2 = ba.lengthSq() || 1e-8;
  return { kind: 'cap', a, b, ba, l2, ra, rb, bone, k };
}
function makeEllipsoid(c, r, bone, k = 0.03) {
  return { kind: 'ell', c, r, bone, k };
}

function buildPrimitives() {
  const out = [];
  const add = (p) => { out.push(p); return p; };
  const P = (n) => V(n);

  // Straight studio-clay tunic torso with flat hem, slim neck and clean shoulders
  add(makeCapsule(new THREE.Vector3(0, 0.86, 0.028), P('mixamorigSpine1'), 0.132, 0.142, 'mixamorigSpine', 0.04));
  add(makeCapsule(P('mixamorigSpine1'), P('mixamorigSpine2'), 0.142, 0.150, 'mixamorigSpine1', 0.04));
  add(makeEllipsoid(new THREE.Vector3(0, 1.295, -0.005), new THREE.Vector3(0.155, 0.095, 0.100), 'mixamorigSpine2', 0.04));
  add(makeCapsule(P('mixamorigSpine2'), P('mixamorigNeck'), 0.095, 0.041, 'mixamorigNeck', 0.018));
  add(makeCapsule(P('mixamorigNeck'), new THREE.Vector3(0, 1.485, 0.034), 0.040, 0.042, 'mixamorigHead', 0.010));

  // Sculpted clay head: cranium, jaw, subtle nose and ears
  add(makeEllipsoid(new THREE.Vector3(0, 1.545, 0.048), new THREE.Vector3(0.078, 0.098, 0.084), 'mixamorigHead', 0.018));
  add(makeEllipsoid(new THREE.Vector3(0, 1.500, 0.064), new THREE.Vector3(0.056, 0.042, 0.065), 'mixamorigHead', 0.020));
  add(makeEllipsoid(new THREE.Vector3(0, 1.528, 0.126), new THREE.Vector3(0.012, 0.018, 0.014), 'mixamorigHead', 0.008));
  for (const s of [-1, 1]) {
    add(makeEllipsoid(new THREE.Vector3(0.078 * s, 1.538, 0.042), new THREE.Vector3(0.010, 0.021, 0.014), 'mixamorigHead', 0.008));
  }

  // Arms, palms and all 30 finger phalanges
  for (const side of ['Left', 'Right']) {
    const sh = `mixamorig${side}Shoulder`;
    const arm = `mixamorig${side}Arm`;
    const fore = `mixamorig${side}ForeArm`;
    const hand = `mixamorig${side}Hand`;
    add(makeCapsule(P('mixamorigSpine2'), P(sh), 0.092, 0.062, sh, 0.022));
    add(makeCapsule(P(sh), P(arm), 0.072, 0.056, sh, 0.035));
    add(makeCapsule(P(arm), P(fore), 0.056, 0.043, arm, 0.035));
    add(makeCapsule(P(fore), P(hand), 0.043, 0.032, fore, 0.028));

    const mcp = lerpV(`${hand}Middle1`, hand, 0.15);
    add(makeCapsule(P(hand), mcp, 0.032, 0.033, hand, 0.015));
    for (const finger of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) {
      const b1 = `${hand}${finger}1`, b2 = `${hand}${finger}2`, b3 = `${hand}${finger}3`;
      const r0 = finger === 'Thumb' ? 0.015 : 0.0115;
      const tip = V(b3).clone().add(new THREE.Vector3().subVectors(V(b3), V(b2)).multiplyScalar(0.7));
      add(makeCapsule(P(hand), P(b1), 0.022, r0, hand, 0.012));
      add(makeCapsule(P(b1), P(b2), r0, r0 * 0.88, b1, 0.007));
      add(makeCapsule(P(b2), P(b3), r0 * 0.88, r0 * 0.76, b2, 0.006));
      add(makeCapsule(P(b3), tip, r0 * 0.76, r0 * 0.45, b3, 0.005));
    }

  }
  return out;
}

function capsuleDist(px, py, pz, c) {
  const a = c.a, ba = c.ba;
  const t = Math.max(0, Math.min(1, ((px - a.x) * ba.x + (py - a.y) * ba.y + (pz - a.z) * ba.z) / c.l2));
  const dx = px - a.x - ba.x * t, dy = py - a.y - ba.y * t, dz = pz - a.z - ba.z * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (c.ra + (c.rb - c.ra) * t);
}

function ellipsoidDist(px, py, pz, c) {
  const r = c.r, cc = c.c;
  const dx = (px - cc.x) / r.x, dy = (py - cc.y) / r.y, dz = (pz - cc.z) / r.z;
  const k0 = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const dx1 = (px - cc.x) / (r.x * r.x), dy1 = (py - cc.y) / (r.y * r.y), dz1 = (pz - cc.z) / (r.z * r.z);
  const k1 = Math.sqrt(dx1 * dx1 + dy1 * dy1 + dz1 * dz1) || 1e-8;
  return k0 * (k0 - 1) / k1;
}

const PRIMS = buildPrimitives();
function sdf(px, py, pz) {
  let d = 1e6;
  for (let i = 0; i < PRIMS.length; i++) {
    const p = PRIMS[i];
    const q = p.kind === 'cap' ? capsuleDist(px, py, pz, p) : ellipsoidDist(px, py, pz, p);
    if (!Number.isFinite(q)) continue;
    d = i === 0 ? q : smin(d, q, p.k);
  }
  return Math.max(d, 0.86 - py);
}

// ---------------------------------------------------------------------------
// Marching tetrahedra on a scalar grid: shared edge vertices + smooth normals.
// Geometry is cached at module scope so A/B/symbol viewports share one mesh.
// ---------------------------------------------------------------------------
const BOUNDS = { min: [-0.60, 0.78, -0.24], max: [0.60, 1.68, 0.36], step: 0.014 };
const TETS = [
  [0, 5, 1, 6], [0, 1, 2, 6], [0, 2, 3, 6],
  [0, 3, 7, 6], [0, 7, 4, 6], [0, 4, 5, 6],
];
const CORNER = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
const BONE_ORDER = BONE_SPEC.map((b) => b[0]);
const BONE_INDEX = new Map(BONE_ORDER.map((n, i) => [n, i]));

function skinAndColor(px, py, pz) {
  const scores = new Float32Array(BONE_ORDER.length);
  for (const p of PRIMS) {
    if (p.kind !== 'cap') continue;
    const idx = BONE_INDEX.get(p.bone);
    if (idx === undefined) continue;
    const a = p.a, ba = p.ba;
    const t = Math.max(0, Math.min(1, ((px - a.x) * ba.x + (py - a.y) * ba.y + (pz - a.z) * ba.z) / p.l2));
    const dx = px - a.x - ba.x * t, dy = py - a.y - ba.y * t, dz = pz - a.z - ba.z * t;
    const dist = Math.max(0, Math.sqrt(dx * dx + dy * dy + dz * dz) - (p.ra + (p.rb - p.ra) * t));
    const sigma = /Hand(Thumb|Index|Middle|Ring|Pinky)/.test(p.bone) ? 0.020 : /Hand$/.test(p.bone) ? 0.032 : 0.065;
    const w = Math.exp(-(dist * dist) / (2 * sigma * sigma));
    if (w > scores[idx]) scores[idx] = w;
  }
  let idxHead = BONE_INDEX.get('mixamorigHead');
  const headDist = Math.hypot(px, py - 1.515, pz - 0.048);
  scores[idxHead] = Math.max(scores[idxHead], Math.exp(-(headDist * headDist) / (2 * 0.12 * 0.12)));

  const top = [];
  for (let i = 0; i < scores.length; i++) top.push([scores[i], i]);
  top.sort((a, b) => b[0] - a[0]);
  const skin = [0, 0, 0, 0], weights = [0, 0, 0, 0];
  let sum = 0;
  for (let k = 0; k < 4; k++) { sum += top[k][0]; skin[k] = top[k][1]; weights[k] = top[k][0]; }
  if (sum < 1e-8) { skin[0] = BONE_INDEX.get('mixamorigSpine2'); weights[0] = 1; sum = 1; }
  for (let k = 0; k < 4; k++) weights[k] /= sum;

  let handW = 0, headW = 0, neckW = 0;
  for (let k = 0; k < 4; k++) {
    if (skin[k] === idxHead) headW = weights[k];
    if (skin[k] === BONE_INDEX.get('mixamorigNeck')) neckW = weights[k];
    if (BONE_ORDER[skin[k]].includes('Hand')) handW += weights[k];
  }
  const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const ivory = Math.max(ss(0.28, 0.46, handW), ss(0.24, 0.48, headW + neckW * 0.10));
  return { skin, weights, ivory };
}

let sharedGeometry = null;
function getClayGeometry() {
  if (sharedGeometry) return sharedGeometry;

  const { min, max, step } = BOUNDS;
  const nx = Math.ceil((max[0] - min[0]) / step) + 1;
  const ny = Math.ceil((max[1] - min[1]) / step) + 1;
  const nz = Math.ceil((max[2] - min[2]) / step) + 1;
  const grid = new Float32Array(nx * ny * nz);
  const at = (i, j, k) => (k * ny + j) * nx + i;
  const coord = (id) => {
    const k = Math.floor(id / (nx * ny));
    const rem = id - k * nx * ny;
    const j = Math.floor(rem / nx);
    const i = rem - j * nx;
    return [min[0] + i * step, min[1] + j * step, min[2] + k * step];
  };
  for (let k = 0; k < nz; k++) {
    const z = min[2] + k * step;
    for (let j = 0; j < ny; j++) {
      const y = min[1] + j * step;
      for (let i = 0; i < nx; i++) grid[at(i, j, k)] = sdf(min[0] + i * step, y, z);
    }
  }

  const posArr = [], idxArr = [];
  const edgeMap = new Map();
  const addVert = (idA, idB) => {
    const key = idA < idB ? `${idA}:${idB}` : `${idB}:${idA}`;
    const hit = edgeMap.get(key);
    if (hit !== undefined) return hit;
    const p0 = coord(idA), p1 = coord(idB);
    const d0 = grid[idA], d1 = grid[idB];
    let t = d0 / (d0 - d1);
    if (!Number.isFinite(t)) t = 0.5;
    t = Math.max(0, Math.min(1, t));
    const id = posArr.length / 3;
    posArr.push(p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t, p0[2] + (p1[2] - p0[2]) * t);
    edgeMap.set(key, id);
    return id;
  };
  const emitTri = (i0, i1, i2) => {
    if (i0 !== i1 && i1 !== i2 && i0 !== i2) idxArr.push(i0, i1, i2);
  };

  const ids = new Int32Array(8), vals = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        let nNeg = 0;
        for (let c = 0; c < 8; c++) {
          const cc = CORNER[c];
          const id = at(i + cc[0], j + cc[1], k + cc[2]);
          ids[c] = id;
          vals[c] = grid[id];
          if (vals[c] < 0) nNeg++;
        }
        if (nNeg === 0 || nNeg === 8) continue;
        for (const tet of TETS) {
          const inside = [], outside = [];
          for (const c of tet) (vals[c] < 0 ? inside : outside).push(ids[c]);
          if (inside.length === 0 || inside.length === 4) continue;
          if (inside.length === 1) {
            const a = inside[0];
            emitTri(addVert(a, outside[0]), addVert(a, outside[1]), addVert(a, outside[2]));
          } else if (inside.length === 3) {
            const a = outside[0];
            emitTri(addVert(inside[0], a), addVert(inside[1], a), addVert(inside[2], a));
          } else {
            // Four sign-changing edges form a quad; split into two triangles.
            const [a, b] = inside, [c, d] = outside;
            const p0 = addVert(a, c), p1 = addVert(a, d), p2 = addVert(b, d), p3 = addVert(b, c);
            emitTri(p0, p1, p2);
            emitTri(p0, p2, p3);
          }
        }
      }
    }
  }

  const nVerts = posArr.length / 3;
  const normals = new Float32Array(nVerts * 3);
  const eps = 0.0025;
  // Analytic outward normals from the SDF gradient, independent of tet winding.
  for (let i = 0; i < nVerts; i++) {
    const x = posArr[i * 3], y = posArr[i * 3 + 1], z = posArr[i * 3 + 2];
    const gx = sdf(x + eps, y, z) - sdf(x - eps, y, z);
    const gy = sdf(x, y + eps, z) - sdf(x, y - eps, z);
    const gz = sdf(x, y, z + eps) - sdf(x, y, z - eps);
    const l = Math.hypot(gx, gy, gz) || 1;
    normals[i * 3] = gx / l; normals[i * 3 + 1] = gy / l; normals[i * 3 + 2] = gz / l;
  }
  // Ensure every triangle's winding faces outward so FrontSide never culls holes.
  for (let t = 0; t < idxArr.length; t += 3) {
    const ia = idxArr[t], ib = idxArr[t + 1], ic = idxArr[t + 2];
    const a = ia * 3, b = ib * 3, c = ic * 3;
    const ux = posArr[b] - posArr[a], uy = posArr[b + 1] - posArr[a + 1], uz = posArr[b + 2] - posArr[a + 2];
    const vx = posArr[c] - posArr[a], vy = posArr[c + 1] - posArr[a + 1], vz = posArr[c + 2] - posArr[a + 2];
    const nxv = uy * vz - uz * vy, nyv = uz * vx - ux * vz, nzv = ux * vy - uy * vx;
    const gx = normals[a] + normals[b] + normals[c];
    const gy = normals[a + 1] + normals[b + 1] + normals[c + 1];
    const gz = normals[a + 2] + normals[b + 2] + normals[c + 2];
    if (nxv * gx + nyv * gy + nzv * gz < 0) {
      idxArr[t + 1] = ic; idxArr[t + 2] = ib;
    }
  }
  const skinIdx = new Uint16Array(nVerts * 4);
  const skinW = new Float32Array(nVerts * 4);
  const colors = new Float32Array(nVerts * 3);
  const slate = new THREE.Color('#334155'), ivory = new THREE.Color('#f0e4d6'), c = new THREE.Color();
  for (let i = 0; i < nVerts; i++) {
    const x = posArr[i * 3], y = posArr[i * 3 + 1], z = posArr[i * 3 + 2];
    const { skin, weights, ivory: iv } = skinAndColor(x, y, z);
    for (let k = 0; k < 4; k++) { skinIdx[i * 4 + k] = skin[k]; skinW[i * 4 + k] = weights[k]; }
    c.copy(slate).lerp(ivory, iv);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIdx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinW, 4));
  geo.setIndex(idxArr);
  geo.computeBoundingSphere();
  sharedGeometry = geo;
  return geo;
}

// ---------------------------------------------------------------------------
// Face rig: clean clay brows, lids and pupils parented to the Head bone.
// Driven by studio.updateFaceRig(expression, blink, gazeX, gazeY).
// ---------------------------------------------------------------------------
function buildFaceRig(headBone, accent) {
  const clayIvory = new THREE.MeshStandardMaterial({ color: '#f0e4d6', roughness: 0.72, metalness: 0.04 });
  const clayDark = new THREE.MeshStandardMaterial({ color: '#2b3648', roughness: 0.65, metalness: 0.04 });
  const scleraMat = new THREE.MeshStandardMaterial({ color: '#fbfaf7', roughness: 0.35, metalness: 0.02 });
  const irisMat = new THREE.MeshStandardMaterial({ color: '#28415c', roughness: 0.30, metalness: 0.05 });
  const lipMat = new THREE.MeshStandardMaterial({ color: '#b99a8c', roughness: 0.72, metalness: 0.02 });
  const headOrigin = REST['mixamorigHead'];
  const anchor = (x, y, z) => new THREE.Vector3(x - headOrigin[0], y - headOrigin[1], z - headOrigin[2]);

  const rig = new THREE.Group();
  rig.name = 'StudioFaceRig';
  headBone.add(rig);

  const eyes = [], brows = [], lids = [];
  for (const s of [-1, 1]) {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.copy(anchor(0.032 * s, 1.548, 0.126));
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.019, 18, 14), scleraMat);
    eyeGroup.add(ball);
    const pupilPivot = new THREE.Group();
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.010, 14, 12), irisMat);
    iris.position.set(0, 0, 0.013);
    iris.scale.set(1, 1, 0.45);
    pupilPivot.add(iris);

    const lidPivot = new THREE.Group();
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.0202, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), clayIvory);
    lid.scale.set(1, 0.75, 1);
    lidPivot.add(lid);

    eyeGroup.add(pupilPivot, lidPivot);
    rig.add(eyeGroup);
    eyes.push(pupilPivot);
    lids.push(lidPivot);

    const browCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.024, 0.0, 0.002),
      new THREE.Vector3(0, 0.008, 0.006),
      new THREE.Vector3(0.024, -0.001, 0.0)
    );
    const brow = new THREE.Mesh(new THREE.TubeGeometry(browCurve, 12, 0.006, 8, false), clayDark);
    brow.position.copy(anchor(0.033 * s, 1.583, 0.132));
    brow.rotation.y = -0.18 * s;
    rig.add(brow);
    brows.push({ mesh: brow, side: s });
  }

  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 10), lipMat);
  mouth.position.copy(anchor(0, 1.498, 0.132));
  mouth.scale.set(1.35, 0.18, 0.40);
  rig.add(mouth);

  // Subtle studio collar accent ring for A/B visual identity.
  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.062, 0.005, 8, 28),
    new THREE.MeshStandardMaterial({ color: accent, roughness: 0.55, metalness: 0.08 })
  );
  collar.position.copy(anchor(0, 1.368, 0.018));
  collar.rotation.x = Math.PI / 2 - 0.16;
  rig.add(collar);

  return {
    update(expression, blink, gazeX, gazeY) {
      const raise = Math.max(0, expression?.browRaise || 0);
      const furrow = Math.max(0, expression?.browFurrow || 0);
      const mouthOpen = Math.max(0, Math.min(1, expression?.mouthOpen || 0));
      const b = Math.max(0, Math.min(1, blink || 0));
      for (const pivot of eyes) pivot.position.set(gazeX * 0.042, gazeY * 0.042, 0);
      for (const lid of lids) {
        lid.position.y = 0.012 - b * 0.026 - furrow * 0.004;
        lid.scale.y = 0.55 + b * 0.70;
      }
      for (const { mesh, side } of brows) {
        mesh.position.y = anchor(0, 1.583, 0.132).y + raise * 0.018 - furrow * 0.012;
        mesh.rotation.z = -side * furrow * 0.20 + side * raise * 0.06;
      }
      mouth.scale.set(1.35 - mouthOpen * 0.18, 0.18 + mouthOpen * 0.95, 0.40);
    },
  };
}

// ---------------------------------------------------------------------------
// Hand motion trail (dominant right hand + softer left hand).
// ---------------------------------------------------------------------------
function buildTrail(accent) {
  const group = new THREE.Group();
  group.name = 'StudioHandTrail';
  const N = 90;
  const lines = [new THREE.Color(accent), new THREE.Color('#8fa3bd')].map((col, idx) => {
    const pos = new Float32Array(N * 3);
    const cols = new Float32Array(N * 3);
    for (let k = 0; k < N; k++) {
      const f = k / (N - 1);
      const c = col.clone().multiplyScalar(0.25 + 0.75 * f);
      cols[k * 3] = c.r; cols[k * 3 + 1] = c.g; cols[k * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const line = new THREE.Line(
      geo,
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: idx === 0 ? 1.0 : 0.65 })
    );
    line.frustumCulled = false;
    group.add(line);
    return { line, pos, filled: false };
  });

  return {
    trailLine: group,
    updateTrail(root, boneByName, jumped) {
      root.updateMatrixWorld(true);
      const tmp = new THREE.Vector3();
      for (let i = 0; i < 2; i++) {
        const hand = boneByName(i === 0 ? 'RightHand' : 'LeftHand');
        if (!hand) continue;
        hand.getWorldPosition(tmp);
        const { pos, filled } = lines[i];
        if (jumped || !filled) {
          for (let k = 0; k < N; k++) {
            pos[k * 3] = tmp.x; pos[k * 3 + 1] = tmp.y; pos[k * 3 + 2] = tmp.z;
          }
          lines[i].filled = true;
        } else {
          pos.copyWithin(3, 0, (N - 1) * 3);
          pos[0] = tmp.x; pos[1] = tmp.y; pos[2] = tmp.z;
        }
        lines[i].line.geometry.attributes.position.needsUpdate = true;
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Public factory
// ---------------------------------------------------------------------------
export function buildStudioAvatarInstance(accent = 0x3fd0c9, isB = false) {
  const root = new THREE.Group();
  root.name = 'ReconstructionTemplate';
  const bonesByName = new Map();
  const bones = [];

  for (const [name, parent, tx, ty, tz] of BONE_SPEC) {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(tx, ty, tz);
    bonesByName.set(name, b);
    bones.push(b);
    if (parent) bonesByName.get(parent).add(b);
    else root.add(b);
  }
  root.updateMatrixWorld(true);

  const geo = getClayGeometry();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.04,
    side: THREE.FrontSide,
  });
  const body = new THREE.SkinnedMesh(geo, mat);
  body.name = 'StudioClayBody';
  body.frustumCulled = false;
  root.add(body);
  const skeleton = new THREE.Skeleton(bones);
  body.bind(skeleton, new THREE.Matrix4());

  const faceRig = buildFaceRig(bonesByName.get('mixamorigHead'), isB ? 0xffb36b : accent);
  const trail = buildTrail(accent);
  const getBone = (name) => bonesByName.get(name.startsWith('mixamorig') ? name : `mixamorig${name}`);

  return {
    root,
    skeleton,
    trailLine: trail.trailLine,
    updateTrail(jumped = false) {
      trail.updateTrail(root, getBone, jumped);
    },
    updateFaceRig(expression, blink = 0, gazeX = 0, gazeY = 0) {
      faceRig.update(expression, blink, gazeX, gazeY);
    },
  };
}
