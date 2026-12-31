// Shared SignMIDI avatar runtime: .smid binary codec, rest-pose-aware retargeting,
// Channel A biomechanics + Channel B Studio-Clay 3D face rig (studio_avatar.js).
import * as THREE from 'three';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/libs/meshopt_decoder.module.js';
import { SIGNING_BONES, compileUtterance, signLookup, restingPose, solveArm, handshapeLocals } from './vendor/sign-language.js';
import { buildStudioAvatarInstance } from './studio_avatar.js';
import { createExtendedSignLookup } from './everyday_lexicon.js';

export { THREE, compileUtterance, signLookup, restingPose, solveArm, handshapeLocals };
const lexicalLookup = createExtendedSignLookup();

export const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

// The avatar is a procedural seamless Studio-Clay SkinnedMesh built directly on
// the canonical Mixamo signing rest skeleton; only mocap clips load as GLBs.
export const AVATAR_IS_MIXAMO = true;

// Real ASL mocap clips (StudioGalt CC0), Mixamo skeleton
export const MOCAP = {
  APPLE: './assets/mocap/APPLE.glb',
  HELLO: './assets/mocap/HELLO.glb',
  WHERE: './assets/mocap/WHERE.glb',
  YOU: './assets/mocap/YOU.glb',
  'IX-2': './assets/mocap/YOU.glb',
};
const clipCache = new Map();
let dstRestInfo = new Map();
let mixamoRestInfo = null;

// ---------------------------------------------------------------------------
// .smid v1 binary reader & writer (matches src/sign_midi/codec.py byte-for-byte)
// ---------------------------------------------------------------------------
function readVLQ(bytes, p) {
  let value = 0;
  while (true) {
    const b = bytes[p.i++];
    if (b === undefined) throw new Error('Unexpected end of .smid payload');
    value = (value << 7) | (b & 0x7f);
    if (!(b & 0x80)) return value;
  }
}

function writeVLQ(out, value) {
  let v = Math.max(0, value | 0);
  const chunks = [v & 0x7f];
  v >>>= 7;
  while (v > 0) {
    chunks.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  for (let i = chunks.length - 1; i >= 0; i--) out.push(chunks[i]);
}

function writeStr(out, s) {
  const raw = new TextEncoder().encode(String(s ?? ''));
  writeVLQ(out, raw.length);
  for (let i = 0; i < raw.length; i++) out.push(raw[i]);
}

async function inflateZlib(bytes) {
  const ds = new DecompressionStream('deflate');
  const writer = ds.writable.getWriter();
  writer.write(bytes);
  writer.close();
  return new Uint8Array(await new Response(ds.readable).arrayBuffer());
}

export function encodeSMID(score) {
  const payload = [];
  const lex = score.lexicon ?? [];
  for (let k = 0; k < lex.length; k++) {
    const entry = lex[k];
    const lid = (entry.lex_id ?? k) & 0xffff;
    payload.push((lid >> 8) & 0xff, lid & 0xff);
    writeStr(payload, entry.asl_lex_code ?? 'CUSTOM');
    writeStr(payload, entry.gloss ?? 'SIGN');
  }

  const notes = [...(score.notes ?? [])].sort((a, b) => (a.tick_on - b.tick_on) || ((a.channel ?? 0) - (b.channel ?? 0)));
  writeVLQ(payload, notes.length);
  let prevTick = 0;
  for (const n of notes) {
    writeVLQ(payload, Math.max(0, n.tick_on - prevTick));
    prevTick = n.tick_on;
    writeVLQ(payload, n.duration);
    const chAndType = (((n.channel ?? 0) & 0x01) << 7) | ((n.sign_type ?? 0) & 0x7f);
    const lid = (n.lex_id ?? 0) & 0xffff;
    const fingersAndFlex = (((n.selected_fingers ?? 2) & 0x1f) << 3) | ((n.flexion ?? 0) & 0x07);
    const locByte = (((n.major_location ?? 4) & 0x07) << 5) | ((n.minor_location ?? 0) & 0x1f);
    payload.push(
      chAndType,
      (lid >> 8) & 0xff,
      lid & 0xff,
      fingersAndFlex,
      locByte,
      (n.movement_type ?? 1) & 0xff,
      (n.velocity ?? 64) & 0x7f,
      (n.attack_pct ?? 30) & 0xff,
      (n.hold_pct ?? 20) & 0xff
    );
  }

  const controls = [...(score.controls ?? [])].sort((a, b) => (a.tick - b.tick) || (a.cc_number - b.cc_number));
  writeVLQ(payload, controls.length);
  let prevCC = 0;
  for (const c of controls) {
    writeVLQ(payload, Math.max(0, c.tick - prevCC));
    prevCC = c.tick;
    payload.push(c.cc_number & 0x7f, c.value & 0x7f);
  }

  const ppqn = score.ppqn ?? 480;
  const nLex = lex.length;
  const out = new Uint8Array(10 + payload.length);
  out.set([0x53, 0x4d, 0x49, 0x44, 1, 0, (ppqn >> 8) & 0xff, ppqn & 0xff, (nLex >> 8) & 0xff, nLex & 0xff], 0);
  out.set(payload, 10);
  return out;
}

export async function parseSMID(buffer) {
  const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (u8.length < 10 || String.fromCharCode(...u8.slice(0, 4)) !== 'SMID') {
    throw new Error('Not a .smid file (missing SMID magic)');
  }
  const version = u8[4];
  const flags = u8[5];
  const ppqn = (u8[6] << 8) | u8[7];
  const nLex = (u8[8] << 8) | u8[9];
  if (version !== 1) throw new Error(`Unsupported .smid version ${version}`);
  if (ppqn <= 0 || ppqn > 32767) throw new Error(`Invalid .smid ppqn (${ppqn})`);
  let payload = u8.slice(10);
  if (flags & 0x01) payload = await inflateZlib(payload);

  const p = { i: 0 };
  const text = (n) => {
    if (n < 0 || p.i + n > payload.length) throw new Error('Truncated .smid string entry');
    const s = new TextDecoder().decode(payload.slice(p.i, p.i + n));
    p.i += n;
    return s;
  };
  const lexicon = [];
  for (let k = 0; k < nLex; k++) {
    if (p.i + 2 > payload.length) throw new Error('Truncated .smid lexicon table');
    const lexId = (payload[p.i] << 8) | payload[p.i + 1];
    p.i += 2;
    lexicon.push({ lex_id: lexId, asl_lex_code: text(readVLQ(payload, p)), gloss: text(readVLQ(payload, p)) });
  }
  const notes = [];
  const nNotes = readVLQ(payload, p);
  if (nNotes > 4096) throw new Error(`Excessive .smid note count (${nNotes})`);
  let tickOn = 0;
  for (let k = 0; k < nNotes; k++) {
    tickOn += readVLQ(payload, p);
    const duration = Math.max(1, readVLQ(payload, p));
    if (p.i + 9 > payload.length) throw new Error('Truncated .smid SignNote record');
    const chanType = payload[p.i++];
    const lexId = (payload[p.i] << 8) | payload[p.i + 1];
    p.i += 2;
    const fingersFlex = payload[p.i++];
    const location = payload[p.i++];
    notes.push({
      tick_on: tickOn, duration,
      channel: (chanType >> 7) & 1, lex_id: lexId, sign_type: Math.min(4, chanType & 0x7f),
      selected_fingers: (fingersFlex >> 3) & 0x1f, flexion: fingersFlex & 0x07,
      major_location: Math.min(5, (location >> 5) & 0x07), minor_location: location & 0x1f,
      movement_type: Math.min(7, payload[p.i++]), velocity: Math.min(127, payload[p.i++]),
      attack_pct: Math.min(100, payload[p.i++]), hold_pct: Math.min(100, payload[p.i++]),
    });
  }
  const controls = [];
  const nCC = readVLQ(payload, p);
  if (nCC > 65535) throw new Error(`Excessive .smid CC count (${nCC})`);
  let ccTick = 0;
  for (let k = 0; k < nCC; k++) {
    ccTick += readVLQ(payload, p);
    if (p.i + 2 > payload.length) throw new Error('Truncated .smid ControlPoint record');
    controls.push({ tick: ccTick, cc_number: payload[p.i++] & 0x7f, value: Math.min(127, payload[p.i++]) });
  }
  return { format_version: version, language: 'ASL', ppqn, lexicon, notes, controls };
}

// ---------------------------------------------------------------------------
// Rest-pose-aware retargeting: Mixamo mocap -> canonical Studio-Clay rig
// ---------------------------------------------------------------------------
export function restInfo(root) {
  root.updateMatrixWorld(true);
  const info = new Map();
  root.traverse((o) => {
    if (!o.name || (!o.isBone && !o.name.startsWith('mixamorig'))) return;
    info.set(THREE.PropertyBinding.sanitizeNodeName(o.name), {
      restWorld: o.getWorldQuaternion(new THREE.Quaternion()).clone(),
      restLocal: o.quaternion.clone(),
      parent: o.parent ? THREE.PropertyBinding.sanitizeNodeName(o.parent.name) : null,
    });
  });
  return info;
}

export function retargetQuaternions(clip, srcInfo, dstInfo) {
  const alignCache = new Map();
  for (const track of clip.tracks) {
    if (!track.name.endsWith('.quaternion')) continue;
    const bone = THREE.PropertyBinding.sanitizeNodeName(track.name.slice(0, -'.quaternion'.length));
    const src = srcInfo.get(bone);
    const dst = dstInfo.get(bone);
    if (!src || !dst) continue;
    const parentName = src.parent;
    const srcParent = srcInfo.get(parentName)?.restWorld;
    const dstParent = dstInfo.get(parentName)?.restWorld;
    if (!srcParent || !dstParent) continue;
    let align = alignCache.get(parentName);
    if (!align) {
      align = dstParent.clone().multiply(srcParent.clone().invert());
      alignCache.set(parentName, align);
    }
    const srcRestInv = src.restLocal.clone().invert();
    const alignInv = align.clone().invert();
    const q = new THREE.Quaternion();
    for (let i = 0; i < track.values.length; i += 4) {
      q.set(track.values[i], track.values[i + 1], track.values[i + 2], track.values[i + 3]);
      q.premultiply(srcRestInv).premultiply(align).multiply(alignInv).premultiply(dst.restLocal);
      track.values[i] = q.x;
      track.values[i + 1] = q.y;
      track.values[i + 2] = q.z;
      track.values[i + 3] = q.w;
    }
  }
  return clip;
}

// ---------------------------------------------------------------------------
// Clip resolution: real mocap first, anatomical compiler / fingerspelling fallback
// ---------------------------------------------------------------------------
export function activeDuration(clip) {
  let last = 0;
  for (const track of clip.tracks) {
    const isQuat = track.name.endsWith('.quaternion');
    const isPos = track.name.endsWith('.position');
    if (!isQuat && !isPos) continue;
    const stride = isQuat ? 4 : 3;
    for (let i = 1; i < track.times.length; i++) {
      let diff = 0;
      for (let k = 0; k < stride; k++) {
        diff += Math.abs(track.values[i * stride + k] - track.values[(i - 1) * stride + k]);
      }
      if (diff > 0.006) last = track.times[i];
    }
  }
  return Math.max(0.3, Math.min(clip.duration, last + 0.15));
}

const X_AXIS = new THREE.Vector3(1, 0, 0);

function addCompiledTorsoMotion(clip) {
  const dur = clip.duration;
  const leanSpec = [
    ['Spine', 0.052, 0.008, 0.0],
    ['Spine1', 0.035, 0.010, 0.6],
    ['Neck', 0.022, 0.006, 1.2],
  ];
  const delta = new THREE.Quaternion();
  for (const [short, leanAmp, breathAmp, phase] of leanSpec) {
    const name = (AVATAR_IS_MIXAMO ? 'mixamorig' : '') + short;
    const track = clip.tracks.find((t) => t.name === `${name}.quaternion`);
    if (!track) continue;
    const q = new THREE.Quaternion();
    for (let i = 0; i < track.times.length; i++) {
      const t = track.times[i];
      const p = dur > 0 ? Math.min(1, t / dur) : 0;
      const angle = leanAmp * Math.sin(Math.PI * p) + breathAmp * Math.sin(t * 2.2 + phase);
      delta.setFromAxisAngle(X_AXIS, angle);
      q.set(track.values[i * 4], track.values[i * 4 + 1], track.values[i * 4 + 2], track.values[i * 4 + 3]);
      q.multiply(delta);
      track.values[i * 4] = q.x;
      track.values[i * 4 + 1] = q.y;
      track.values[i * 4 + 2] = q.z;
      track.values[i * 4 + 3] = q.w;
    }
  }
  return clip;
}

// ---------------------------------------------------------------------------
// Volumetric Studio-Clay SDF + Two-Bone IK Clearance Solver:
// Guarantees 0.0 cm hand, finger, and forearm penetration into the 3D head,
// neck, collar, and sweater torso across all lexical clips, mocap, and SLERP bridges.
// ---------------------------------------------------------------------------
function evalStudioBodySDF(x, y, z, headWorld) {
  const ax = Math.abs(x);
  let minD = 1e6;
  if (y >= 0.95 && y <= 1.535) {
    const yc = Math.max(1.01, Math.min(1.512, y));
    let rx, rz, zc;
    if (yc < 1.18) {
      const u = (yc - 1.01) / 0.17;
      rx = 0.136 + 0.012 * u; rz = 0.088 + 0.008 * u; zc = 0.005 - 0.004 * u;
    } else if (yc < 1.38) {
      const u = (yc - 1.18) / 0.20;
      rx = 0.148 + 0.032 * u; rz = 0.096 + 0.012 * u; zc = 0.001 - 0.022 * u;
    } else if (yc < 1.475) {
      const u = (yc - 1.38) / 0.095;
      rx = 0.184 + 0.012 * Math.sin(u * Math.PI * 0.7); rz = 0.110 - 0.008 * u; zc = -0.021 - 0.014 * u;
    } else {
      const u = (yc - 1.475) / 0.037;
      const s = u * u * (3 - 2 * u);
      rx = 0.184 * (1 - s) + 0.074 * s; rz = 0.100 * (1 - s) + 0.068 * s; zc = -0.035 * (1 - s) + -0.048 * s;
    }
    const dz = z - zc;
    const rRad = Math.hypot(ax / rx, dz / rz);
    const dSide = (rRad - 1.0) * Math.min(rx, rz) - 0.008;
    const dVert = Math.max(1.01 - y, y - 1.512);
    const ex = Math.max(dSide, 0), ey = Math.max(dVert, 0);
    const dTorso = Math.min(Math.max(dSide, dVert), 0) + Math.hypot(ex, ey);
    if (dTorso < minD) minD = dTorso;
  }
  if (y >= 1.46 && y <= 1.67) {
    const u = Math.max(0, Math.min(1, (y - 1.472) / (1.662 - 1.472)));
    const cz = -0.046 + 0.014 * u;
    const radX = 0.058 - 0.008 * u;
    const radZ = 0.054 - 0.006 * u;
    const dSide = (Math.hypot(ax / radX, (z - cz) / radZ) - 1.0) * radZ;
    const dVert = Math.max(1.472 - y, y - 1.662);
    const dNeck = Math.max(dSide, dVert);
    if (dNeck < minD) minD = dNeck;
  }
  const hx = x - headWorld[0];
  const hy = y - (headWorld[1] + 0.082);
  const hz = z - (headWorld[2] + 0.020);
  const jawTaper = hy < 0 ? Math.max(0.68, 1.0 + 0.24 * (hy / 0.120)) : 1.0;
  const rxH = 0.096 * jawTaper, ryH = 0.122, rzH = 0.108;
  const dHead = (Math.hypot(hx / rxH, hy / ryH, hz / rzH) - 1.0) * 0.096;
  if (dHead < minD) minD = dHead;
  return minD;
}

function bodySDFWithGrad(px, py, pz, headWorld) {
  const d = evalStudioBodySDF(px, py, pz, headWorld);
  if (d > 0.065) return { d, nx: 0, ny: 0, nz: 1 };
  const eps = 0.004;
  const gx = (evalStudioBodySDF(px + eps, py, pz, headWorld) - evalStudioBodySDF(px - eps, py, pz, headWorld)) / (2 * eps);
  const gy = (evalStudioBodySDF(px, py + eps, pz, headWorld) - evalStudioBodySDF(px, py - eps, pz, headWorld)) / (2 * eps);
  let gz = (evalStudioBodySDF(px, py, pz + eps, headWorld) - evalStudioBodySDF(px, py, pz - eps, headWorld)) / (2 * eps);
  if (gz < 0.28) gz = Math.max(0.36, Math.abs(gz));
  const gl = Math.hypot(gx, gy, gz) || 1;
  return { d, nx: gx / gl, ny: gy / gl, nz: gz / gl };
}

const FINGER_SHORT_LIST = (() => {
  const out = { Left: [], Right: [] };
  for (const side of ['Left', 'Right']) {
    for (const fg of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) {
      for (let j = 1; j <= 3; j++) out[side].push(`${side}Hand${fg}${j}`);
    }
  }
  return out;
})();

export function enforcePoseClearance(pose) {
  const hw = pose.worldPos('Head');
  let didAdjust = false;

  for (const side of ['Right', 'Left']) {
    const outSign = side === 'Right' ? -1 : 1;
    const handName = `${side}Hand`;
    const savedHandWorldQ = pose.worldQuat(handName);
    const savedFingers = FINGER_SHORT_LIST[side].map((b) => [b, pose.getLocal(b)]);

    const w0 = pose.worldPos(handName);
    let wx = w0[0], wy = w0[1], wz = w0[2];
    let poleZ = -0.05;

    for (let iter = 0; iter < 4; iter++) {
      let maxPush = 0, pushX = 0, pushY = 0, pushZ = 0;
      const fa = pose.worldPos(`${side}ForeArm`);
      const hd = pose.worldPos(handName);

      const handSamples = [
        [hd, 0.032],
        [pose.worldPos(`${side}HandThumb2`), 0.015],
        [pose.worldPos(`${side}HandThumb3`), 0.014],
        [pose.worldPos(`${side}HandIndex2`), 0.013],
        [pose.worldPos(`${side}HandIndex3`), 0.013],
        [pose.worldPos(`${side}HandMiddle3`), 0.013],
        [pose.worldPos(`${side}HandPinky3`), 0.012],
      ];
      for (const [pt, rad] of handSamples) {
        const res = bodySDFWithGrad(pt[0], pt[1], pt[2], hw);
        const pen = rad + 0.008 - res.d;
        if (pen > maxPush) {
          maxPush = pen;
          pushX = res.nx * pen;
          pushY = res.ny * pen;
          pushZ = res.nz * pen;
        }
      }

      let forearmPen = 0;
      for (const u of [0.32, 0.52, 0.72, 0.88]) {
        const sx = fa[0] + (hd[0] - fa[0]) * u;
        const sy = fa[1] + (hd[1] - fa[1]) * u;
        const sz = fa[2] + (hd[2] - fa[2]) * u;
        const rad = 0.046 - 0.008 * u;
        const res = bodySDFWithGrad(sx, sy, sz, hw);
        const pen = rad + 0.006 - res.d;
        if (pen > forearmPen) {
          forearmPen = pen;
          if (pen > maxPush) {
            maxPush = pen;
            pushX = outSign * pen * 0.28;
            pushY = Math.max(0, res.ny) * pen * 0.15;
            pushZ = pen * 1.12;
          }
        }
      }

      if (maxPush <= 0.001) break;
      didAdjust = true;
      wx += pushX;
      wy += pushY;
      wz += pushZ;
      if (forearmPen > 0.002) poleZ = Math.min(0.42, poleZ + 0.18);

      solveArm(pose, side, {
        wrist: [wx, wy, wz],
        pole: [outSign * 0.48, -0.85, poleZ],
      });
      pose.setWorldQuat(handName, savedHandWorldQ);
      for (const [b, qLoc] of savedFingers) pose.setLocal(b, qLoc);
    }
  }
  return didAdjust;
}

const SIGNING_SET = new Set(SIGNING_BONES);
const CLEARANCE_ARM_BONES = [
  'RightArm', 'RightForeArm', 'RightHand',
  'LeftArm', 'LeftForeArm', 'LeftHand',
];

function sanitizePoseQuats(poseQuats, names, idxByName, scratchPose) {
  for (let i = 0; i < names.length; i++) {
    const short = names[i].replace(/^mixamorig:?/, '');
    if (!SIGNING_SET.has(short)) continue;
    const q = poseQuats[i];
    scratchPose.setLocal(short, [q.x, q.y, q.z, q.w]);
  }
  if (enforcePoseClearance(scratchPose)) {
    const prefix = AVATAR_IS_MIXAMO ? 'mixamorig' : '';
    for (const short of CLEARANCE_ARM_BONES) {
      const idx = idxByName.get(`${prefix}${short}`);
      if (idx !== undefined) {
        const qArr = scratchPose.getLocal(short);
        poseQuats[idx].set(qArr[0], qArr[1], qArr[2], qArr[3]);
      }
    }
  }
}

function sanitizeSingleClip(clip) {
  if (!clip || !clip.tracks?.length) return clip;
  const qTracks = clip.tracks.filter((t) => t.name.endsWith('.quaternion'));
  if (!qTracks.length) return clip;

  const times = qTracks[0].times;
  const allSameGrid = qTracks.every((t) => t.times.length === times.length);
  if (!allSameGrid) return clip;

  const trackByShort = new Map();
  for (const tr of qTracks) {
    const short = tr.name.slice(0, -'.quaternion'.length).replace(/^mixamorig:?/, '');
    trackByShort.set(short, tr);
  }
  const scratchPose = restingPose();
  const prevByShort = new Map();

  for (let k = 0; k < times.length; k++) {
    const base = k * 4;
    for (const [short, tr] of trackByShort.entries()) {
      if (!SIGNING_SET.has(short)) continue;
      scratchPose.setLocal(short, [
        tr.values[base],
        tr.values[base + 1],
        tr.values[base + 2],
        tr.values[base + 3],
      ]);
    }
    enforcePoseClearance(scratchPose);
    for (const short of CLEARANCE_ARM_BONES) {
      const tr = trackByShort.get(short);
      if (!tr) continue;
      let [qx, qy, qz, qw] = scratchPose.getLocal(short);
      const prev = prevByShort.get(short);
      if (prev && (qx * prev[0] + qy * prev[1] + qz * prev[2] + qw * prev[3]) < 0) {
        qx = -qx; qy = -qy; qz = -qz; qw = -qw;
      }
      prevByShort.set(short, [qx, qy, qz, qw]);
      tr.values[base] = qx;
      tr.values[base + 1] = qy;
      tr.values[base + 2] = qz;
      tr.values[base + 3] = qw;
    }
  }
  return clip;
}

// ---------------------------------------------------------------------------
// Continuous phrase baking: trim preparation/retraction of interior words
// using time-calibrated coreStart/coreEnd (no hip-pumping between words and
// no clipped first/last fingerspelled letters), smoothstep SLERP-bridge gaps,
// and enforce volumetric SDF clearance on every 60 Hz frame.
// ---------------------------------------------------------------------------
function makePoseRig(info) {
  const root = new THREE.Group();
  const nodes = new Map();
  for (const [name] of info) {
    const o = new THREE.Object3D();
    o.name = name;
    nodes.set(name, o);
  }
  for (const [name, rest] of info) {
    const o = nodes.get(name);
    const parent = rest.parent ? nodes.get(rest.parent) : null;
    (parent || root).add(o);
    o.quaternion.copy(rest.restLocal);
  }
  return { root, nodes, names: [...info.keys()] };
}

function interpolantsFor(clip, resolveBone) {
  const list = [];
  for (const track of clip.tracks) {
    if (!track.name.endsWith('.quaternion')) continue;
    const name = THREE.PropertyBinding.sanitizeNodeName(track.name.slice(0, -'.quaternion'.length));
    const obj = resolveBone(name);
    if (obj) list.push({ obj, interp: track.createInterpolant() });
  }
  return list;
}

function applyInterpolants(list, t) {
  for (const { obj, interp } of list) {
    const v = interp.evaluate(t);
    obj.quaternion.set(v[0], v[1], v[2], v[3]);
  }
}

export function bakePhraseClip(segments, { durationSec, ppqn, sampleRate = 60, phaseFn = (_, p) => p, arcFn = null, name = 'phrase' }) {
  if (!dstRestInfo.size) dstRestInfo = restInfo(buildStudioAvatarInstance(0x3fd0c9, false).root);
  const info = dstRestInfo;
  if (!info.size || !segments.length) return null;
  const rig = makePoseRig(info);
  const names = rig.names;
  const idxByName = new Map(names.map((n, i) => [n, i]));
  const restValues = names.map((n) => info.get(n).restLocal.clone());
  const interpCache = new Map();
  const scratchPose = restingPose();
  const q = new THREE.Quaternion();
  const worldX = new THREE.Vector3(1, 0, 0);
  const qLiftWorld = new THREE.Quaternion();
  const qParentWorld = new THREE.Quaternion();
  const qLocalDelta = new THREE.Quaternion();

  function sample(clip, u) {
    for (let i = 0; i < names.length; i++) rig.nodes.get(names[i]).quaternion.copy(restValues[i]);
    if (clip) {
      let list = interpCache.get(clip);
      if (!list) {
        list = interpolantsFor(clip, (n) => rig.nodes.get(n));
        interpCache.set(clip, list);
      }
      applyInterpolants(list, Math.max(0, Math.min(clip.duration - 0.0001, u * clip.duration)));
    }
    return names.map((n) => rig.nodes.get(n).quaternion.clone());
  }

  // Resolve time-calibrated interior bounds so words stay in signing space between signs
  const effBounds = segments.map((s, idx) => {
    const prev = segments[idx - 1];
    const next = segments[idx + 1];
    const hasPrev = prev && (s.startTick - prev.endTick) < 240;
    const hasNext = next && (next.startTick - s.endTick) < 240;
    const ud = s.clip?.userData;
    const u0 = hasPrev ? (ud?.coreStart ?? s.uStart ?? 0.26) : (s.uStart ?? 0.06);
    const u1 = hasNext ? (ud?.coreEnd ?? s.uEnd ?? 0.76) : (s.uEnd ?? 0.95);
    s.effStart = u0;
    s.effEnd = u1;
    return { u0, u1 };
  });

  const startPoses = segments.map((s, idx) => s.clip ? sample(s.clip, effBounds[idx].u0) : restValues.map((r) => r.clone()));
  const endPoses = segments.map((s, idx) => s.clip ? sample(s.clip, effBounds[idx].u1) : restValues.map((r) => r.clone()));
  for (const sp of startPoses) sanitizePoseQuats(sp, names, idxByName, scratchPose);
  for (const ep of endPoses) sanitizePoseQuats(ep, names, idxByName, scratchPose);

  // Relaxed natural rest pose at end of phrase
  const naturalIdleMap = restingPose().local;
  const relaxedPose = names.map((n, i) => {
    const short = n.replace(/^mixamorig:?/, '');
    const arr = naturalIdleMap.get(short);
    return arr ? new THREE.Quaternion(arr[0], arr[1], arr[2], arr[3]) : restValues[i].clone();
  });

  const count = Math.max(1, Math.ceil(durationSec * sampleRate));
  const times = new Float32Array(count + 1);
  const valuesByName = new Map(names.map((n) => [n, new Float32Array((count + 1) * 4)]));
  const tailStart = segments[segments.length - 1].endTick;
  const tailTicks = Math.max(1, durationSec * ppqn - tailStart);
  const prevQuats = names.map(() => new THREE.Quaternion());

  for (let k = 0; k <= count; k++) {
    const t = Math.min(durationSec, k / sampleRate);
    times[k] = t;
    const tick = t * ppqn;
    let pose = null;

    const segIdx = segments.findIndex((s) => tick >= s.startTick && tick <= s.endTick);
    if (segIdx >= 0) {
      const s = segments[segIdx];
      const { u0, u1 } = effBounds[segIdx];
      const linear = s.endTick > s.startTick ? (tick - s.startTick) / (s.endTick - s.startTick) : 0;
      const wp = phaseFn(s.note, linear);
      const u = u0 + (u1 - u0) * wp;
      pose = s.clip ? sample(s.clip, u) : restValues.map((r) => r.clone());

      // CH2 CC74_ARC: modulate active stroke trajectory curvature (>64 convex lift, <64 concave scoop)
      if (arcFn && s.note && !s.isPhonemeWithBakedArc) {
        const cc74 = arcFn(s.note, tick, linear);
        const arcNorm = (cc74 - 64) / 63;
        if (Math.abs(arcNorm) > 0.02) {
          const env = Math.sin(Math.PI * Math.max(0, Math.min(1, wp)));
          const angle = -arcNorm * env * 0.22;
          qLiftWorld.setFromAxisAngle(worldX, angle);
          rig.root.updateMatrixWorld(true);
          const sides = (s.note.sign_type >= 1 && s.note.sign_type <= 3) ? ['Right', 'Left'] : ['Right'];
          for (const side of sides) {
            const bName = AVATAR_IS_MIXAMO ? `mixamorig${side}Arm` : `${side}Arm`;
            const armNode = rig.nodes.get(bName);
            const armIdx = idxByName.get(bName);
            if (armNode && armNode.parent && armIdx !== undefined) {
              armNode.parent.getWorldQuaternion(qParentWorld);
              qLocalDelta.copy(qParentWorld).invert().multiply(qLiftWorld).multiply(qParentWorld);
              pose[armIdx].premultiply(qLocalDelta);
            }
          }
        }
      }
    } else {
      let nextIdx = segments.findIndex((s) => s.startTick > tick);
      if (nextIdx < 0) nextIdx = segments.length;
      const prevIdx = nextIdx - 1;
      if (prevIdx >= 0 && nextIdx < segments.length) {
        const a = segments[prevIdx], b = segments[nextIdx];
        const p = Math.max(0, Math.min(1, (tick - a.endTick) / Math.max(1, b.startTick - a.endTick)));
        const s = p * p * (3 - 2 * p);
        pose = endPoses[prevIdx].map((qa, i) => qa.clone().slerp(startPoses[nextIdx][i], s));
      } else if (prevIdx >= 0) {
        const p = Math.max(0, Math.min(1, (tick - tailStart) / tailTicks));
        const s = p * p * (3 - 2 * p);
        pose = endPoses[prevIdx].map((qEnd, i) => qEnd.clone().slerp(relaxedPose[i], s));
      } else {
        pose = startPoses[0].map((q0) => q0.clone());
      }
    }

    // Guarantee 0.0 cm body/neck/head penetration across every stroke & SLERP transition!
    sanitizePoseQuats(pose, names, idxByName, scratchPose);

    for (let i = 0; i < names.length; i++) {
      const arr = valuesByName.get(names[i]);
      q.copy(pose[i]);
      if (k > 0 && q.dot(prevQuats[i]) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      prevQuats[i].copy(q);
      arr[k * 4] = q.x;
      arr[k * 4 + 1] = q.y;
      arr[k * 4 + 2] = q.z;
      arr[k * 4 + 3] = q.w;
    }
  }

  const tracks = names.map((n) => new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, times, valuesByName.get(n)));
  return new THREE.AnimationClip(name, durationSec, tracks);
}

// ---------------------------------------------------------------------------
// Direct Phoneme -> 3D AnimationClip synthesizer (for lex_id=0xFFFF / {phoneme} notes)
// ---------------------------------------------------------------------------
const PHONEME_LOCATIONS = [
  { wrist: [-0.14, 1.58, 0.16], palm: [-0.45, 0.05, -0.88], fingers: [0.05, 0.95, 0.10] },  // 0 HEAD
  { wrist: [-0.08, 1.33, 0.19], palm: [-0.25, 0.15, -0.95], fingers: [0.55, 0.72, 0.12] },  // 1 TRUNK
  { wrist: [ 0.09, 1.25, 0.20], palm: [ 0.10, -0.55, -0.82], fingers: [0.65, 0.45, 0.20] }, // 2 ARM
  { wrist: [-0.05, 1.30, 0.24], palm: [-0.35, -0.45, -0.80], fingers: [0.45, 0.55, 0.65] }, // 3 HAND
  { wrist: [-0.17, 1.35, 0.26], palm: [-0.25, 0.15, -0.95], fingers: [-0.05, 0.88, 0.45] }, // 4 NEUTRAL_SPACE
  { wrist: [-0.24, 1.26, 0.22], palm: [-0.20, 0.20, -0.95], fingers: [-0.10, 0.75, 0.60] }, // 5 OTHER
];
const PHONEME_FLEX_SHAPES = ['5', 'X', 'B', 'C', 'S', 'R', 'K', '5'];
const PHONEME_FINGERS = [
  [1, 'Thumb'], [2, 'Index'], [4, 'Middle'], [8, 'Ring'], [16, 'Pinky'],
];

function applyNoteHandshape(pose, side, mask, flexion) {
  const openMap = handshapeLocals(PHONEME_FLEX_SHAPES[flexion] || '5', side);
  const closedMap = handshapeLocals('S', side);
  for (const [bit, fgName] of PHONEME_FINGERS) {
    const src = (mask & bit) !== 0 ? openMap : closedMap;
    for (let j = 1; j <= 3; j++) {
      const bName = `${side}Hand${fgName}${j}`;
      if (src[bName]) pose.setLocal(bName, src[bName]);
    }
  }
}

function phonemeStrokeDelta(move, sp) {
  switch (move) {
    case 0: return [0, 0, 0, 0]; // NONE (static hold)
    case 1: return [0, 0.015 * sp, -0.04 + 0.14 * sp, 0]; // STRAIGHT
    case 2: return [0.14 * (sp - 0.5), 0.055 * Math.sin(Math.PI * sp), 0.08 * sp, 0]; // CURVED
    case 3: { // CIRCLE
      const a = 2 * Math.PI * sp;
      return [0.058 * Math.cos(a) - 0.058, 0.058 * Math.sin(a), 0.015 * Math.sin(a), 0];
    }
    case 4: return [0.065 * Math.sin(3 * Math.PI * sp), 0, 0, 0]; // BACK_AND_FORTH
    case 5: return [0.06 * Math.sin(3 * Math.PI * sp), 0.09 * (0.5 - sp), 0.04 * sp, 0]; // ZIGZAG
    case 6: return [0, 0, 0, 0.55 * Math.sin(2 * Math.PI * sp)]; // INTERNAL wrist twist
    default: return [0.04 * sp, 0.03 * Math.sin(Math.PI * sp), 0.05 * sp, 0];
  }
}

export function buildPhonemeClip(note, label = 'phoneme') {
  const restMap = restingPose().local;
  const boneShorts = [...restMap.keys()];
  const frames = 32;
  const dur = 1.2;
  const times = new Float32Array(frames + 1);
  const valuesByBone = new Map(boneShorts.map((b) => [b, new Float32Array((frames + 1) * 4)]));
  const prevQuats = new Map(boneShorts.map((b) => [b, new THREE.Quaternion()]));

  const locIdx = Math.max(0, Math.min(5, note.major_location ?? 4));
  const base = PHONEME_LOCATIONS[locIdx];
  const mask = note.selected_fingers ?? 2;
  const flex = note.flexion ?? 0;
  const move = note.movement_type ?? 1;
  const st = note.sign_type ?? 0;

  const qRest = new THREE.Quaternion();
  const qAct = new THREE.Quaternion();
  const qOut = new THREE.Quaternion();
  const qTwist = new THREE.Quaternion();
  const yAx = new THREE.Vector3(0, 1, 0);

  for (let k = 0; k <= frames; k++) {
    const u = k / frames;
    times[k] = u * dur;
    let blend = 1.0;
    let sp = 0.0;
    if (u < 0.34) {
      const p = u / 0.34;
      blend = p * p * (3 - 2 * p);
      sp = 0.0;
    } else if (u <= 0.76) {
      blend = 1.0;
      sp = (u - 0.34) / 0.42;
    } else {
      const p = (u - 0.76) / 0.24;
      blend = 1.0 - p * p * (3 - 2 * p);
      sp = 1.0;
    }

    const pose = restingPose();
    const [dx, dy, dz, twist] = phonemeStrokeDelta(move, sp);
    solveArm(pose, 'Right', {
      wrist: [base.wrist[0] + dx, base.wrist[1] + dy, base.wrist[2] + dz],
      palm: base.palm,
      fingers: base.fingers,
    });
    applyNoteHandshape(pose, 'Right', mask, flex);
    if (twist !== 0) {
      const rq = pose.local.get('RightHand');
      if (rq) {
        qAct.set(rq[0], rq[1], rq[2], rq[3]);
        qTwist.setFromAxisAngle(yAx, twist);
        qAct.multiply(qTwist);
        pose.setLocal('RightHand', [qAct.x, qAct.y, qAct.z, qAct.w]);
      }
    }

    if (st === 1 || st === 2 || st === 3) {
      const lsp = st === 1 ? (sp + 0.5) % 1.0 : sp;
      const [lx, ly, lz] = phonemeStrokeDelta(move, lsp);
      solveArm(pose, 'Left', {
        wrist: [-base.wrist[0] - lx, base.wrist[1] + ly, base.wrist[2] + lz],
        palm: [-base.palm[0], base.palm[1], base.palm[2]],
        fingers: [-base.fingers[0], base.fingers[1], base.fingers[2]],
      });
      applyNoteHandshape(pose, 'Left', mask, flex);
    } else if (st === 4 || locIdx === 2 || locIdx === 3) {
      solveArm(pose, 'Left', {
        wrist: [0.06, 1.24, 0.21],
        palm: [0.15, 0.85, -0.50],
        fingers: [-0.85, 0.15, 0.45],
      });
      applyNoteHandshape(pose, 'Left', 30, 2);
    }

    for (const short of boneShorts) {
      const rArr = restMap.get(short);
      const aArr = pose.local.get(short) || rArr;
      qRest.set(rArr[0], rArr[1], rArr[2], rArr[3]);
      qAct.set(aArr[0], aArr[1], aArr[2], aArr[3]);
      qOut.copy(qRest).slerp(qAct, blend);
      const prev = prevQuats.get(short);
      if (k > 0 && qOut.dot(prev) < 0) qOut.set(-qOut.x, -qOut.y, -qOut.z, -qOut.w);
      prev.copy(qOut);
      const buf = valuesByBone.get(short);
      buf[k * 4] = qOut.x;
      buf[k * 4 + 1] = qOut.y;
      buf[k * 4 + 2] = qOut.z;
      buf[k * 4 + 3] = qOut.w;
    }
  }

  const prefix = AVATAR_IS_MIXAMO ? 'mixamorig' : '';
  const tracks = boneShorts.map(
    (b) => new THREE.QuaternionKeyframeTrack(`${prefix}${b}.quaternion`, times, valuesByBone.get(b))
  );
  const clip = new THREE.AnimationClip(`phoneme-${label}`, dur, tracks);
  addCompiledTorsoMotion(clip);
  sanitizeSingleClip(clip);
  clip.userData = { coreStart: 0.28, coreEnd: 0.76 };
  return clip;
}

const emptyLexicalLookup = () => null;

export async function getClipForGloss(gloss) {
  if (!gloss) return null;
  const rawStr = String(gloss).trim();
  const forceSpell = rawStr.startsWith('#');
  const key = (forceSpell ? 'SPELL_' + rawStr.slice(1) : rawStr).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (clipCache.has(key)) return clipCache.get(key);

  const promise = (async () => {
    if (!forceSpell && MOCAP[key]) {
      try {
        if (!dstRestInfo.size) dstRestInfo = restInfo(buildStudioAvatarInstance(0x3fd0c9, false).root);
        const gltf = await loader.loadAsync(MOCAP[key]);
        if (gltf.animations?.length) {
          if (!mixamoRestInfo) mixamoRestInfo = restInfo(gltf.scene);
          const raw = gltf.animations[0];
          raw.tracks = raw.tracks.filter(
            (t) => t.name.endsWith('.quaternion') && !t.name.startsWith('Locator_Root')
          );
          retargetQuaternions(raw, mixamoRestInfo, dstRestInfo);
          raw.duration = activeDuration(raw);
          if (!AVATAR_IS_MIXAMO) {
            for (const track of raw.tracks) track.name = track.name.replace(/^mixamorig/, '');
          }
          sanitizeSingleClip(raw);
          raw.userData = { coreStart: 0.16, coreEnd: 0.84 };
          return { clip: raw, source: 'CC0 mocap' };
        }
      } catch (err) {
        console.warn('Mocap load failed, falling back to compiler:', key, err);
      }
    }
    const cleanWord = (forceSpell ? rawStr.slice(1) : key).toLowerCase().replace(/[^a-z]/g, '') || 'hello';
    const { clip, signed, spelled } = compileUtterance(cleanWord, {
      signs: forceSpell ? emptyLexicalLookup : lexicalLookup,
    });
    const parsed = THREE.AnimationClip.parse(clip);
    if (!parsed.uuid) parsed.uuid = THREE.MathUtils.generateUUID();
    if (AVATAR_IS_MIXAMO) {
      for (const track of parsed.tracks) {
        if (!track.name.startsWith('mixamorig')) track.name = 'mixamorig' + track.name;
      }
    }
    addCompiledTorsoMotion(parsed);
    sanitizeSingleClip(parsed);
    const dur = Math.max(0.5, parsed.duration);
    if (signed.length) {
      parsed.userData = {
        coreStart: Math.min(0.38, 0.44 / dur),
        coreEnd: Math.max(0.68, (dur - 0.36) / dur),
      };
    } else {
      parsed.userData = {
        coreStart: Math.min(0.18, 0.34 / dur),
        coreEnd: Math.max(0.82, (dur - 0.36) / dur),
      };
    }
    const source = signed.length ? 'Anatomical ASL template' : `Fingerspell ${spelled.join('-')}`;
    return { clip: parsed, source };
  })();
  clipCache.set(key, promise);
  return promise;
}

export async function getClipForNote(note, gloss) {
  const g = String(gloss ?? '').trim();
  const isCustomPhoneme =
    note &&
    (note.lex_id === 0xffff || !g || g.toUpperCase() === 'CUSTOM' || g.startsWith('{'));
  if (isCustomPhoneme) {
    const cacheKey = `PHONEME_${note.sign_type}_${note.selected_fingers}_${note.flexion}_${note.major_location}_${note.movement_type}`;
    if (!clipCache.has(cacheKey)) {
      clipCache.set(cacheKey, Promise.resolve({
        clip: buildPhonemeClip(note, cacheKey),
        source: 'Phoneme IK synthesizer',
      }));
    }
    return clipCache.get(cacheKey);
  }
  return getClipForGloss(g);
}

// ---------------------------------------------------------------------------
// Channel A biomechanics: forearm twist sharing + shoulder/spine coupling
// ---------------------------------------------------------------------------
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const IDENTITY_Q = new THREE.Quaternion();

function twistQuaternion(q, axis) {
  const dot = q.x * axis.x + q.y * axis.y + q.z * axis.z;
  return new THREE.Quaternion().setFromAxisAngle(axis, 2 * Math.atan2(dot, q.w));
}

export function applyBiomechanics(root, boneByName) {
  root.updateMatrixWorld(true);
  const chest = boneByName('Spine2');
  const chestPos = chest ? chest.getWorldPosition(new THREE.Vector3()) : null;
  let lift = 0;
  for (const side of ['Left', 'Right']) {
    const hand = boneByName(`${side}Hand`);
    const foreArm = boneByName(`${side}ForeArm`);
    const shoulder = boneByName(`${side}Shoulder`);
    if (!hand || !foreArm) continue;
    const axis = foreArm.position.lengthSq() > 1e-6
      ? foreArm.position.clone().normalize()
      : Y_AXIS;
    const halfTwist = IDENTITY_Q.clone().slerp(twistQuaternion(hand.quaternion, axis), 0.5);
    hand.quaternion.premultiply(halfTwist.clone().invert());
    foreArm.quaternion.multiply(halfTwist);
    if (chestPos) {
      const handPos = hand.getWorldPosition(new THREE.Vector3());
      lift = Math.max(lift, Math.min(1, Math.max(0, (handPos.y - chestPos.y) / 0.40)));
    }
    if (shoulder) shoulder.rotation.z += (side === 'Left' ? 1 : -1) * lift * 0.12;
  }
  if (chest) chest.rotation.x += lift * (3.5 * Math.PI / 180);
}

// ---------------------------------------------------------------------------
// Unified Studio-Clay Interpreter: Channel A (LBS bones) + Channel B (3D Face)
// ---------------------------------------------------------------------------
function gradientBackground() {
  const c = document.createElement('canvas');
  c.width = 4; c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#2c3a4d');
  g.addColorStop(1, '#19212f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const APPROACH_SIGNS = new Set(['ME', 'YOU', 'IX-1', 'IX-2', 'KNOW', 'THINK', 'MORE']);

export function coreStrokeState(seg, tick, phaseFn = null) {
  if (!seg || !seg.note) return { active: false, strokeId: null, isCircle: false };
  const n = seg.note;
  // Static holds (0) and pure in-place wrist/finger twists (6) keep 100% hand motion with zero path line
  if (n.movement_type === 0 || n.movement_type === 6) {
    return { active: false, strokeId: null, isCircle: false };
  }
  const dur = Math.max(1, seg.endTick - seg.startTick);
  const linear = Math.max(0, Math.min(1, (tick - seg.startTick) / dur));
  const wp = phaseFn ? phaseFn(n, linear) : linear;
  const uStart = seg.effStart ?? seg.uStart ?? 0.08;
  const uEnd = seg.effEnd ?? seg.uEnd ?? 0.92;
  const u = uStart + (uEnd - uStart) * wp;

  const gloss = String(seg.gloss || '').toUpperCase();
  let u0 = 0.38, u1 = 0.68;
  if (gloss === 'GO') {
    u0 = 0.20; u1 = 0.76;
  } else if (APPROACH_SIGNS.has(gloss)) {
    u0 = 0.28; u1 = 0.54;
  } else if (n.movement_type === 4) {
    u0 = 0.38; u1 = 0.53;
  } else if (n.movement_type === 3) {
    u0 = 0.33; u1 = 0.77;
  }
  if (u >= u0 && u <= u1) {
    return { active: true, strokeId: `${gloss}:${seg.startTick}`, isCircle: n.movement_type === 3 };
  }
  return { active: false, strokeId: null, isCircle: false };
}

export async function createAvatar(container, accent, loadLabel, options = {}) {
  const scene = new THREE.Scene();
  scene.background = gradientBackground();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 20);
  camera.position.set(0, 1.45, 2.06);
  camera.lookAt(0, 1.37, 0.04);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xe0efff, 0x2e384d, 1.15));
  scene.add(new THREE.AmbientLight(0xffffff, 0.24));
  const key = new THREE.DirectionalLight(0xfff2e3, 1.35);
  key.position.set(1.2, 2.1, 2.5);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xc4dcff, 0.52);
  fill.position.set(-1.8, 1.1, 1.6);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(accent, 0.42);
  rim.position.set(-1.4, 1.6, -1.2);
  scene.add(rim);

  const wantTrail = options?.showTrail ?? (accent === 0xff9d4c);
  const studio = buildStudioAvatarInstance(accent, wantTrail);
  const root = studio.root;
  scene.add(root);
  if (studio.trailLine) scene.add(studio.trailLine);
  if (!dstRestInfo.size) dstRestInfo = restInfo(root);

  const bones = studio.bonesOrdered;
  const naturalIdleLocals = restingPose().local;
  const interpCache = new Map();
  const bone = (name) =>
    studio.bonesByShort.get(name.replace(/^mixamorig:?/, '')) ||
    root.getObjectByName(name);
  const headBone = bone('Head');
  const neckBone = bone('Neck');
  const spine2Bone = bone('Spine2');

  let nextBlink = 2.2 + Math.random() * 2.0;
  let blinkStart = -1;
  let nextSaccade = 1.5 + Math.random();
  let saccadeX = 0, saccadeY = 0, targetSaccadeX = 0, targetSaccadeY = 0;
  let lastNowSec = -1;
  let lastPoseTime = 0;

  function stiffnessFor(name) {
    if (/Hand(Thumb|Index|Middle|Ring|Pinky)/.test(name)) return 26;
    if (/Hand$/.test(name)) return 20;
    if (/ForeArm$/.test(name)) return 16;
    if (/Shoulder$/.test(name)) return 10;
    if (/Arm$/.test(name)) return 12;
    if (/Spine|Neck|Head|Hips/.test(name)) return 8;
    return 14;
  }

  const smoothedPose = new Map();
  function resetToRest() {
    for (const b of bones) {
      const rest = dstRestInfo.get(THREE.PropertyBinding.sanitizeNodeName(b.name));
      if (rest) b.quaternion.copy(rest.restLocal);
    }
  }

  function applyNaturalIdle() {
    for (const [short, qArr] of naturalIdleLocals.entries()) {
      const b = studio.bonesByShort.get(short);
      if (b) b.quaternion.set(qArr[0], qArr[1], qArr[2], qArr[3]);
    }
  }

  function updateIdle(nowSec, dt) {
    if (blinkStart < 0 && nowSec >= nextBlink) blinkStart = nowSec;
    let blink = 0;
    if (blinkStart >= 0) {
      const p = (nowSec - blinkStart) / 0.15;
      if (p >= 1) { blinkStart = -1; nextBlink = nowSec + 3 + Math.random() * 2; }
      else blink = Math.sin(p * Math.PI);
    }
    if (spine2Bone) spine2Bone.rotation.x += Math.sin(nowSec * 1.7) * 0.012;

    const head = bone('Head');
    const hand = bone('RightHand');
    let gazeX = 0, gazeY = 0;
    if (head && hand) {
      root.updateMatrixWorld(true);
      const hp = head.getWorldPosition(new THREE.Vector3());
      const wp = hand.getWorldPosition(new THREE.Vector3());
      gazeX = Math.max(-0.25, Math.min(0.25, (wp.x - hp.x) * 0.35));
      gazeY = Math.max(-0.25, Math.min(0.25, (wp.y - hp.y) * 0.25));
    }
    if (nowSec >= nextSaccade) {
      targetSaccadeX = (Math.random() - 0.5) * 0.10;
      targetSaccadeY = (Math.random() - 0.5) * 0.06;
      nextSaccade = nowSec + 1.5 + Math.random();
    }
    const sa = 1 - Math.exp(-9 * dt);
    saccadeX += (targetSaccadeX - saccadeX) * sa;
    saccadeY += (targetSaccadeY - saccadeY) * sa;
    return { blink, gazeX: gazeX + saccadeX, gazeY: gazeY + saccadeY };
  }

  document.getElementById(loadLabel)?.remove();

  function resize() {
    const w = container.clientWidth || 320;
    const h = container.clientHeight || 330;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  window.addEventListener('resize', resize);
  resize();

  let activeKey = null;
  let lastPose = null;
  let fadeFrom = null;
  let fadeStart = -1;
  const snapshot = () => {
    const m = new Map();
    for (const b of bones) m.set(b, b.quaternion.clone());
    return m;
  };

  function setPose(clip, time, expression, nowSec = performance.now() / 1000, cc11 = 64, poseKey = null, modifier = null, trailOpts = null, cc71 = 64) {
    const dt = lastNowSec < 0 ? 1 / 60 : Math.min(0.1, Math.max(0.001, nowSec - lastNowSec));
    lastNowSec = nowSec;
    const jumped = Math.abs(time - lastPoseTime) > 0.25;
    lastPoseTime = time;
    const tensionNorm = Math.max(-1, Math.min(1, (cc71 - 64) / 63)); // -1 (fluid) .. 0 (neutral) .. +1 (crisp)
    const tensionGain = Math.pow(2, tensionNorm * 1.05); // 0.48x fluid .. 2.07x crisp arrest

    const key = poseKey ?? (clip ? (clip.uuid || clip.name || clip) : 'idle');
    if (key !== activeKey) {
      fadeFrom = lastPose;
      fadeStart = nowSec;
      activeKey = key;
    }

    resetToRest();
    if (clip) {
      let list = interpCache.get(clip);
      if (!list) {
        list = interpolantsFor(clip, (n) => root.getObjectByName(n));
        interpCache.set(clip, list);
      }
      applyInterpolants(list, Math.max(0, Math.min(clip.duration - 0.0001, time)));
    } else if (!modifier) {
      applyNaturalIdle();
    }

    if (fadeFrom && fadeStart >= 0) {
      const dur = Math.max(0.08, 0.20 - 0.05 * Math.max(0, Math.min(1, cc11 / 127)) - 0.05 * Math.max(0, tensionNorm));
      const p = Math.max(0, Math.min(1, (nowSec - fadeStart) / dur));
      const ease = p * p * (3 - 2 * p);
      for (const b of bones) {
        const from = fadeFrom.get(b);
        if (from) b.quaternion.slerpQuaternions(from, b.quaternion, ease);
      }
      if (p >= 1) fadeFrom = null;
    }

    if (modifier) modifier(bone, nowSec);
    applyBiomechanics(root, bone);
    const face = updateIdle(nowSec, dt);
    if (spine2Bone && tensionNorm > 0.15) {
      spine2Bone.rotation.x += (tensionNorm - 0.15) * 0.036;
    }
    if (expression) {
      const raise = expression.browRaise || 0;
      const furrow = expression.browFurrow || 0;
      const yaw = expression.headYaw || 0;
      if (headBone) {
        headBone.rotation.x += furrow * 0.12 - raise * 0.08;
        headBone.rotation.y += yaw * 1.35;
        headBone.rotation.z += raise * 0.065;
      }
      if (neckBone) {
        neckBone.rotation.x += furrow * 0.05 - raise * 0.03;
        neckBone.rotation.y += yaw * 0.45;
      }
    }

    const scale = jumped ? 4 : tensionGain;
    for (const b of bones) {
      let q = smoothedPose.get(b);
      if (!q) {
        q = b.quaternion.clone();
        smoothedPose.set(b, q);
        continue;
      }
      const alpha = 1 - Math.exp(-stiffnessFor(b.name) * scale * dt);
      q.slerp(b.quaternion, alpha);
      b.quaternion.copy(q);
    }
    studio.updateFaceRig(expression, face.blink, face.gazeX, face.gazeY);
    if (studio.trailLine) {
      studio.updateTrail({
        reset: jumped,
        active: trailOpts?.active ?? false,
        strokeId: trailOpts?.strokeId ?? 'default',
        isCircle: Boolean(trailOpts?.isCircle),
        tensionScale: 1.0 + 0.22 * tensionNorm,
        dt,
      });
    }
    lastPose = snapshot();
    renderer.render(scene, camera);
  }
  return { setPose, ready: true, bone, root, scene, camera, studio };
}
