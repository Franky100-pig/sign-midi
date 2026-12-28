// Shared SignMIDI avatar runtime: .smid parser, rest-pose-aware retargeting,
// Channel A biomechanics + Channel B ARKit 52 blendshape driver.
import * as THREE from 'three';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/libs/meshopt_decoder.module.js';
import { clone as cloneSkeleton } from './vendor/utils/SkeletonUtils.js';
import { compileUtterance } from './vendor/sign-language.js';

export { THREE, compileUtterance };

export const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

export const AVATAR_URL = './assets/signer.glb';
export const AVATAR_IS_MIXAMO = true; // signer.glb uses canonical Mixamo bone names (mixamorig:...)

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
// .smid binary reader (VLQ delta ticks + optional zlib payload)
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

async function inflateZlib(bytes) {
  const ds = new DecompressionStream('deflate');
  const writer = ds.writable.getWriter();
  writer.write(bytes);
  writer.close();
  return new Uint8Array(await new Response(ds.readable).arrayBuffer());
}

export async function parseSMID(buffer) {
  const u8 = new Uint8Array(buffer);
  if (u8.length < 10 || String.fromCharCode(...u8.slice(0, 4)) !== 'SMID') {
    throw new Error('Not a .smid file (missing SMID magic)');
  }
  const version = u8[4];
  const flags = u8[5];
  const ppqn = (u8[6] << 8) | u8[7];
  const nLex = (u8[8] << 8) | u8[9];
  let payload = u8.slice(10);
  if (flags & 0x01) payload = await inflateZlib(payload);
  if (version !== 1) throw new Error(`Unsupported .smid version ${version}`);

  const p = { i: 0 };
  const text = (n) => {
    const s = new TextDecoder().decode(payload.slice(p.i, p.i + n));
    p.i += n;
    return s;
  };
  const lexicon = [];
  for (let k = 0; k < nLex; k++) {
    lexicon.push({ lex_id: k, asl_lex_code: text(readVLQ(payload, p)), gloss: text(readVLQ(payload, p)) });
  }
  const notes = [];
  const nNotes = readVLQ(payload, p);
  let tickOn = 0;
  for (let k = 0; k < nNotes; k++) {
    tickOn += readVLQ(payload, p);
    const duration = readVLQ(payload, p);
    const chanType = payload[p.i++];
    const lexId = (payload[p.i] << 8) | payload[p.i + 1];
    p.i += 2;
    const fingersFlex = payload[p.i++];
    const location = payload[p.i++];
    notes.push({
      tick_on: tickOn, duration,
      channel: (chanType >> 7) & 1, lex_id: lexId, sign_type: chanType & 0x7f,
      selected_fingers: (fingersFlex >> 3) & 0x1f, flexion: fingersFlex & 0x07,
      major_location: (location >> 5) & 0x07, minor_location: location & 0x1f,
      movement_type: payload[p.i++], velocity: payload[p.i++],
      attack_pct: payload[p.i++], hold_pct: payload[p.i++],
    });
  }
  const controls = [];
  const nCC = readVLQ(payload, p);
  let ccTick = 0;
  for (let k = 0; k < nCC; k++) {
    ccTick += readVLQ(payload, p);
    controls.push({ tick: ccTick, cc_number: payload[p.i++], value: payload[p.i++] });
  }
  return { format_version: version, language: 'ASL', ppqn, lexicon, notes, controls };
}

// ---------------------------------------------------------------------------
// Rest-pose-aware retargeting: Mixamo mocap -> A-pose CC0 signer rig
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

// Compiled words carry full torso tracks but much less natural sway than mocap.
// Add a small 2°-4° forward weight shift + breathing micro-motion so they blend
// seamlessly with adjacent StudioGalt optical captures.
function addCompiledTorsoMotion(clip, dstInfo) {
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
// Continuous phrase baking: trim preparation/retraction of interior words,
// smoothstep SLERP-bridge inter-note gaps, and produce ONE linear timeline.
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

// Direct track interpolants: never go through AnimationMixer / PropertyMixer.
// PropertyMixer's dirty cache skips writing when adjacent keyframes are equal
// (static hold plateau), which would leave a reset bone in T-pose.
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

export function bakePhraseClip(segments, { durationSec, ppqn, sampleRate = 60, phaseFn = (_, p) => p, name = 'phrase' }) {
  const info = dstRestInfo;
  if (!info.size || !segments.length) return null;
  const rig = makePoseRig(info);
  const names = rig.names;
  const restValues = names.map((n) => info.get(n).restLocal.clone());
  const interpCache = new Map();
  const q = new THREE.Quaternion();

  function sample(clip, u) {
    for (let i = 0; i < names.length; i++) rig.nodes.get(names[i]).quaternion.copy(restValues[i]);
    if (clip) {
      let list = interpCache.get(clip.uuid);
      if (!list) {
        list = interpolantsFor(clip, (n) => rig.nodes.get(n));
        interpCache.set(clip.uuid, list);
      }
      applyInterpolants(list, Math.max(0, Math.min(clip.duration - 0.0001, u * clip.duration)));
    }
    return names.map((n) => rig.nodes.get(n).quaternion.clone());
  }

  const startPoses = segments.map((s) => s.clip ? sample(s.clip, s.uStart) : restValues);
  const endPoses = segments.map((s) => s.clip ? sample(s.clip, s.uEnd) : restValues);
  const relaxedPose = endPoses[endPoses.length - 1].map((qEnd, i) => qEnd.clone().slerp(restValues[i], 0.35));

  const count = Math.max(1, Math.ceil(durationSec * sampleRate));
  const times = new Float32Array(count + 1);
  const valuesByName = new Map(names.map((n) => [n, new Float32Array((count + 1) * 4)]));
  const tailStart = segments[segments.length - 1].endTick;
  const tailSec = 0.4 * ppqn;
  const prevQuats = names.map(() => new THREE.Quaternion());

  for (let k = 0; k <= count; k++) {
    const t = Math.min(durationSec, k / sampleRate);
    times[k] = t;
    const tick = t * ppqn;
    let pose = null;

    const segIdx = segments.findIndex((s) => tick >= s.startTick && tick <= s.endTick);
    if (segIdx >= 0) {
      const s = segments[segIdx];
      const linear = s.endTick > s.startTick ? (tick - s.startTick) / (s.endTick - s.startTick) : 0;
      const u = s.uStart + (s.uEnd - s.uStart) * phaseFn(s.note, linear);
      pose = s.clip ? sample(s.clip, u) : restValues;
    } else {
      let nextIdx = segments.findIndex((s) => s.startTick > tick);
      if (nextIdx < 0) nextIdx = segments.length;
      const prevIdx = nextIdx - 1;
      if (prevIdx >= 0 && nextIdx < segments.length) {
        const a = segments[prevIdx], b = segments[nextIdx];
        const p = Math.max(0, Math.min(1, (tick - a.endTick) / Math.max(1, b.startTick - a.endTick)));
        const s = p * p * (3 - 2 * p); // cubic smoothstep
        pose = endPoses[prevIdx].map((qa, i) => qa.clone().slerp(startPoses[nextIdx][i], s));
      } else if (prevIdx >= 0) {
        const p = Math.max(0, Math.min(1, (tick - tailStart) / Math.max(1, tailSec)));
        const s = p * p * (3 - 2 * p);
        pose = endPoses[prevIdx].map((qEnd, i) => qEnd.clone().slerp(relaxedPose[i], s));
      } else {
        pose = startPoses[0];
      }
    }

    for (let i = 0; i < names.length; i++) {
      const arr = valuesByName.get(names[i]);
      q.copy(pose[i]);
      // Enforce quaternion hemisphere continuity between adjacent frames.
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

// Authentic 2-handed symmetrical ASL GO (SignType=2): sample the dominant-hand
// forward stroke from YOU.glb over u=[0.18..0.72] and mirror mixamorigRight*
// arm/hand quaternions onto mixamorigLeft* via (x, -y, -z, w) — the YZ-plane
// reflection in Mixamo space — so both hands travel forward together.
async function buildSymmetricalGO() {
  const gltf = await loader.loadAsync(MOCAP.YOU);
  if (!mixamoRestInfo) mixamoRestInfo = restInfo(gltf.scene);
  const raw = gltf.animations?.[0];
  if (!raw) throw new Error('YOU.glb has no animation');
  const tracks = raw.tracks.filter(
    (t) => t.name.endsWith('.quaternion') && !t.name.startsWith('Locator_Root')
  );
  const src = new THREE.AnimationClip('go-src', raw.duration, tracks);
  retargetQuaternions(src, mixamoRestInfo, dstRestInfo);
  src.duration = activeDuration(src);

  const info = dstRestInfo;
  const rig = makePoseRig(info);
  const names = rig.names;
  const restValues = names.map((n) => info.get(n).restLocal.clone());
  const interpolants = interpolantsFor(src, (n) => rig.nodes.get(n));
  const frames = 24;
  const uStart = 0.18, uEnd = 0.72;
  const valuesByName = new Map(names.map((n) => [n, new Float32Array((frames + 1) * 4)]));
  const prevQuats = names.map(() => new THREE.Quaternion());
  const q = new THREE.Quaternion();
  const times = new Float32Array(frames + 1);

  for (let k = 0; k <= frames; k++) {
    const p = k / frames;
    times[k] = p;
    const u = uStart + (uEnd - uStart) * p;
    for (let i = 0; i < names.length; i++) rig.nodes.get(names[i]).quaternion.copy(restValues[i]);
    applyInterpolants(interpolants, Math.max(0, Math.min(src.duration - 0.0001, u * src.duration)));

    const sampled = new Map(names.map((n) => [n, rig.nodes.get(n).quaternion.clone()]));
    for (const [name, qRight] of sampled) {
      if (!/^mixamorigRight(Shoulder|Arm|ForeArm|Hand)/.test(name)) continue;
      const leftName = name.replace('mixamorigRight', 'mixamorigLeft');
      if (sampled.has(leftName)) {
        const node = rig.nodes.get(leftName);
        if (node) node.quaternion.set(qRight.x, -qRight.y, -qRight.z, qRight.w);
      }
    }

    for (let i = 0; i < names.length; i++) {
      const arr = valuesByName.get(names[i]);
      q.copy(rig.nodes.get(names[i]).quaternion);
      if (k > 0 && q.dot(prevQuats[i]) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      prevQuats[i].copy(q);
      arr[k * 4] = q.x;
      arr[k * 4 + 1] = q.y;
      arr[k * 4 + 2] = q.z;
      arr[k * 4 + 3] = q.w;
    }
  }
  const tracksOut = names.map((n) => new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, times, valuesByName.get(n)));
  return { clip: new THREE.AnimationClip('GO-symmetric', 1, tracksOut), source: 'CC0 mocap · 2-handed symmetrical' };
}

export async function getClipForGloss(gloss) {
  if (!gloss) return null;
  const key = String(gloss).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (clipCache.has(key)) return clipCache.get(key);

  const promise = (async () => {
    if (key === 'GO') {
      try { return await buildSymmetricalGO(); }
      catch (err) { console.warn('Symmetrical GO build failed, falling back to compiler:', err); }
    }
    if (MOCAP[key]) {
      try {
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
          return { clip: raw, source: 'CC0 mocap' };
        }
      } catch (err) {
        console.warn('Mocap load failed, falling back to compiler:', key, err);
      }
    }
    const word = key.toLowerCase().replace(/[^a-z]/g, '') || 'hello';
    const { clip, signed, spelled } = compileUtterance(word);
    const parsed = THREE.AnimationClip.parse(clip);
    if (AVATAR_IS_MIXAMO) {
      for (const track of parsed.tracks) {
        if (!track.name.startsWith('mixamorig')) track.name = 'mixamorig' + track.name;
      }
    }
    if (!mixamoRestInfo) {
      const ref = await loader.loadAsync(MOCAP.YOU);
      mixamoRestInfo = restInfo(ref.scene);
    }
    retargetQuaternions(parsed, mixamoRestInfo, dstRestInfo);
    addCompiledTorsoMotion(parsed, dstRestInfo);
    const source = signed.length ? 'Anatomical compiler' : `Fingerspell ${spelled.join('-')}`;
    return { clip: parsed, source };
  })();
  clipCache.set(key, promise);
  return promise;
}

// ---------------------------------------------------------------------------
// Channel B: ARKit 52 blendshape mapping (.smid CH3 -> morphTargetInfluences)
// ---------------------------------------------------------------------------
const EXPRESSION_MORPHS = [
  'browInnerUp', 'browOuterUpLeft', 'browOuterUpRight',
  'browDownLeft', 'browDownRight',
  'eyeWideLeft', 'eyeWideRight', 'eyeSquintLeft', 'eyeSquintRight',
  'eyeBlinkLeft', 'eyeBlinkRight',
  'jawOpen', 'mouthFunnel',
];

export function applyARKitExpression(expression, setMorph) {
  for (const name of EXPRESSION_MORPHS) {
    if (name !== 'eyeBlinkLeft' && name !== 'eyeBlinkRight') setMorph(name, 0);
  }
  if (!expression) return;
  const raise = Math.max(0, expression.browRaise || 0);
  const furrow = Math.max(0, expression.browFurrow || 0);
  const mouth = Math.max(0, Math.min(1, expression.mouthOpen || 0));
  setMorph('browInnerUp', raise);
  setMorph('browOuterUpLeft', raise * 0.85);
  setMorph('browOuterUpRight', raise * 0.85);
  setMorph('eyeWideLeft', raise * 0.3);
  setMorph('eyeWideRight', raise * 0.3);
  setMorph('browDownLeft', furrow);
  setMorph('browDownRight', furrow);
  setMorph('eyeSquintLeft', furrow * 0.4);
  setMorph('eyeSquintRight', furrow * 0.4);
  setMorph('jawOpen', mouth * 0.7);
  setMorph('mouthFunnel', mouth * 0.3);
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
    if (shoulder) shoulder.rotation.z += (side === 'Left' ? 1 : -1) * lift * 0.17;
  }
  if (chest) chest.rotation.x += lift * (5 * Math.PI / 180);
}

// ---------------------------------------------------------------------------
// Unified humanoid avatar: Channel A (Mixamo bones) + Channel B (ARKit morphs)
// ---------------------------------------------------------------------------
function gradientBackground() {
  const c = document.createElement('canvas');
  c.width = 4; c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#2c3a4d');
  g.addColorStop(1, '#1a2230');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Studio-clay mannequin palette: dark slate "interpreter shirt", warm ivory
// hands + head so finger grammar and brow grammar stay high contrast.
function styleStudioMaterials(root) {
  const ivory = new THREE.Color('#f0e4d6');
  const slate = new THREE.Color('#334155');
  root.traverse((o) => {
    if (!o.isMesh) return;
    const name = o.name || '';
    if (name === 'Body' && o.isSkinnedMesh) {
      // GLTFLoader renames JOINTS_0/WEIGHTS_0 to skinIndex/skinWeight.
      const joints = o.geometry.getAttribute('skinIndex') || o.geometry.getAttribute('JOINTS_0');
      const weights = o.geometry.getAttribute('skinWeight') || o.geometry.getAttribute('WEIGHTS_0');
      const skinnedBones = o.skeleton?.bones || [];
      const count = o.geometry.getAttribute('position').count;
      const colors = new Float32Array(count * 3);
      const c = new THREE.Color();
      if (joints && weights) {
        // InterleavedBufferAttribute: use component accessors, not .array[i*4+k].
        const getJ = ['getX', 'getY', 'getZ', 'getW'].map((fn) => joints[fn].bind(joints));
        const getW = ['getX', 'getY', 'getZ', 'getW'].map((fn) => weights[fn].bind(weights));
        for (let i = 0; i < count; i++) {
          let handWeight = 0;
          for (let k = 0; k < 4; k++) {
            const bname = skinnedBones[getJ[k](i)]?.name || '';
            if (bname.includes('Hand')) handWeight += getW[k](i);
          }
          const t = Math.max(0, Math.min(1, (handWeight - 0.15) / 0.55));
          const s = t * t * (3 - 2 * t);
          c.copy(slate).lerp(ivory, s);
          colors[i * 3] = c.r;
          colors[i * 3 + 1] = c.g;
          colors[i * 3 + 2] = c.b;
        }
        o.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        o.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.04 });
      } else {
        o.material = new THREE.MeshStandardMaterial({ color: slate, roughness: 0.72, metalness: 0.04 });
      }
    } else if (name === 'Head') {
      o.material = new THREE.MeshStandardMaterial({ color: ivory, roughness: 0.72, metalness: 0.04 });
    } else if (name === 'Eyes') {
      o.material = new THREE.MeshStandardMaterial({
        map: o.material?.map ?? null, color: '#ffffff', roughness: 0.35, metalness: 0.02,
      });
    } else if (name === 'Teeth' || name === 'Tongue') {
      o.material = new THREE.MeshStandardMaterial({ color: '#ddd6cc', roughness: 0.6, metalness: 0.02 });
    } else {
      o.material = new THREE.MeshStandardMaterial({ color: '#263243', roughness: 0.75, metalness: 0.04 });
    }
  });
}

export async function createAvatar(container, accent, loadLabel, avatarGltf) {
  const scene = new THREE.Scene();
  scene.background = gradientBackground();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 20);
  camera.position.set(0, 1.35, 2.95);
  camera.lookAt(0, 1.10, 0);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  // Soft 3-point studio lighting: hemisphere fills eye sockets to avoid the
  // harsh dark shadows that make brow grammar look angry/uncanny.
  scene.add(new THREE.HemisphereLight(0xddeeff, 0x222a38, 1.1));
  scene.add(new THREE.AmbientLight(0xffffff, 0.25));
  const key = new THREE.DirectionalLight(0xfff1e0, 1.35);
  key.position.set(1.2, 2.2, 2.4);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xc5dcff, 0.55);
  fill.position.set(-1.8, 1.2, 1.6);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(accent, 0.35);
  rim.position.set(-1.4, 1.6, -1.2);
  scene.add(rim);

  const floor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.70, 0.70, 0.02, 40),
    new THREE.MeshStandardMaterial({ color: '#263243', roughness: 0.9 })
  );
  floor.position.set(0, 0.01, 0);
  scene.add(floor);

  const gltf = avatarGltf;
  const root = cloneSkeleton(gltf.scene);
  styleStudioMaterials(root);
  if (!dstRestInfo.size) dstRestInfo = restInfo(root);
  const morphMeshes = [];
  const bones = [];
  root.traverse((o) => {
    if (o.isBone) bones.push(o);
    if (!o.isMesh) return;
    o.castShadow = false;
    o.frustumCulled = false;
    if (o.morphTargetDictionary && o.morphTargetInfluences) morphMeshes.push(o);
  });
  scene.add(root);
  const interpCache = new Map();
  const bone = (name) =>
    root.getObjectByName(`mixamorig${name}`) ||
    root.getObjectByName(`mixamorig:${name}`) ||
    root.getObjectByName(name);
  const headBone = bone('Head');
  const neckBone = bone('Neck');
  const spine2Bone = bone('Spine2');

  function setMorph(name, value) {
    const v = Math.max(0, Math.min(1, value));
    for (const mesh of morphMeshes) {
      const idx = mesh.morphTargetDictionary[name];
      if (idx !== undefined) mesh.morphTargetInfluences[idx] = v;
    }
  }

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

  function updateIdle(nowSec, dt) {
    if (blinkStart < 0 && nowSec >= nextBlink) blinkStart = nowSec;
    let blink = 0;
    if (blinkStart >= 0) {
      const p = (nowSec - blinkStart) / 0.15;
      if (p >= 1) { blinkStart = -1; nextBlink = nowSec + 3 + Math.random() * 2; }
      else blink = Math.sin(p * Math.PI);
    }
    setMorph('eyeBlinkLeft', blink);
    setMorph('eyeBlinkRight', blink);
    if (spine2Bone) spine2Bone.rotation.x += Math.sin(nowSec * 1.7) * 0.012;

    // Eye gaze follows the dominant hand height (~25% of ARKit eye range)
    // plus subtle physiological micro-saccades every 1.5–2.5 s.
    const head = bone('Head');
    const hand = bone('RightHand');
    let gazeY = 0;
    if (head && hand) {
      root.updateMatrixWorld(true);
      const hp = head.getWorldPosition(new THREE.Vector3());
      const wp = hand.getWorldPosition(new THREE.Vector3());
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
    const vy = gazeY + saccadeY;
    setMorph('eyeLookUpLeft', Math.max(0, vy));
    setMorph('eyeLookUpRight', Math.max(0, vy));
    setMorph('eyeLookDownLeft', Math.max(0, -vy));
    setMorph('eyeLookDownRight', Math.max(0, -vy));
    setMorph('eyeLookOutLeft', Math.max(0, saccadeX));
    setMorph('eyeLookOutRight', Math.max(0, saccadeX));
    setMorph('eyeLookInLeft', Math.max(0, -saccadeX));
    setMorph('eyeLookInRight', Math.max(0, -saccadeX));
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

  function setPose(clip, time, expression, nowSec = performance.now() / 1000, cc11 = 64, poseKey = null, modifier = null) {
    const dt = lastNowSec < 0 ? 1 / 60 : Math.min(0.1, Math.max(0.001, nowSec - lastNowSec));
    lastNowSec = nowSec;
    const jumped = Math.abs(time - lastPoseTime) > 0.25;
    lastPoseTime = time;

    const key = poseKey ?? (clip ? clip.uuid : null);
    if (key !== activeKey) {
      fadeFrom = lastPose;
      fadeStart = nowSec;
      activeKey = key;
    }
    // Deterministic per-frame baseline: never let shoulder/spine/head offsets
    // accumulate across frames when a clip lacks those tracks.
    resetToRest();
    if (clip) {
      let list = interpCache.get(clip.uuid);
      if (!list) {
        list = interpolantsFor(clip, (n) => root.getObjectByName(n));
        interpCache.set(clip.uuid, list);
      }
      applyInterpolants(list, Math.max(0, Math.min(clip.duration - 0.0001, time)));
    }

    if (fadeFrom && fadeStart >= 0) {
      const dur = 0.15 - 0.05 * Math.max(0, Math.min(1, cc11 / 127));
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
    updateIdle(nowSec, dt);
    applyARKitExpression(expression, setMorph);
    if (expression) {
      if (headBone) {
        headBone.rotation.x += expression.browFurrow * 0.04 - expression.browRaise * 0.03;
        headBone.rotation.y += expression.headYaw;
      }
      if (neckBone) {
        neckBone.rotation.x += expression.browFurrow * 0.02;
        neckBone.rotation.y += expression.headYaw * 0.35;
      }
    }

    // Frame-rate-independent exponential quaternion damping: muscle inertia
    // across transitions between mocap and compiled signs (relaxed on seek).
    const scale = jumped ? 4 : 1;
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
    lastPose = snapshot();
    renderer.render(scene, camera);
  }
  return { setPose, ready: true, bone, root, scene, camera };
}
