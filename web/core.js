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

export async function getClipForGloss(gloss) {
  if (!gloss) return null;
  const key = String(gloss).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (clipCache.has(key)) return clipCache.get(key);

  const promise = (async () => {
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
export async function createAvatar(container, accent, loadLabel, avatarGltf) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#121821');
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 20);
  camera.position.set(0, 1.35, 2.95);
  camera.lookAt(0, 1.10, 0);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  scene.add(new THREE.AmbientLight(0xffffff, 1.15));
  const key = new THREE.DirectionalLight(0xffffff, 1.5);
  key.position.set(1.4, 2.5, 2.2);
  scene.add(key);
  const rim = new THREE.DirectionalLight(accent, 0.8);
  rim.position.set(-1.6, 1.6, -1.2);
  scene.add(rim);

  const floor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.70, 0.70, 0.02, 40),
    new THREE.MeshStandardMaterial({ color: '#1b2330', roughness: 0.9 })
  );
  floor.position.set(0, 0.01, 0);
  scene.add(floor);

  const gltf = avatarGltf;
  const root = cloneSkeleton(gltf.scene);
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
  const mixer = new THREE.AnimationMixer(root);
  const bone = (name) =>
    root.getObjectByName(`mixamorig${name}`) ||
    root.getObjectByName(`mixamorig:${name}`) ||
    root.getObjectByName(name);
  const headBone = bone('Head');
  const neckBone = bone('Neck');
  const spine2Bone = bone('Spine2');
  const idleClip = gltf.animations?.find((a) => /idle|breath/i.test(a.name)) ?? gltf.animations?.[0];
  const idleAction = idleClip ? mixer.clipAction(idleClip) : null;
  if (idleAction) idleAction.play();

  function setMorph(name, value) {
    const v = Math.max(0, Math.min(1, value));
    for (const mesh of morphMeshes) {
      const idx = mesh.morphTargetDictionary[name];
      if (idx !== undefined) mesh.morphTargetInfluences[idx] = v;
    }
  }

  let nextBlink = 2.2 + Math.random() * 2.0;
  let blinkStart = -1;
  function updateIdle(nowSec) {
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

  let activeClip = null;
  let activeKey = null;
  let action = null;
  let lastPose = null;
  let fadeFrom = null;
  let fadeStart = -1;
  const snapshot = () => {
    const m = new Map();
    for (const b of bones) m.set(b, b.quaternion.clone());
    return m;
  };

  function setPose(clip, time, expression, nowSec = performance.now() / 1000, cc11 = 64, poseKey = null, modifier = null) {
    const key = poseKey ?? (clip ? clip.uuid : null);
    if (key !== activeKey) {
      fadeFrom = lastPose;
      fadeStart = nowSec;
      activeKey = key;
    }
    if (!clip) {
      if (action) { action.stop(); action = null; activeClip = null; }
      if (idleAction) { idleAction.enabled = true; idleAction.play(); }
      mixer.setTime(0);
    } else {
      if (clip !== activeClip) {
        if (idleAction) idleAction.stop();
        if (action) action.stop();
        activeClip = clip;
        action = mixer.clipAction(clip);
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
        action.play();
      }
      mixer.setTime(Math.max(0, Math.min(clip.duration - 0.001, time)));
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
    updateIdle(nowSec);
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
    lastPose = snapshot();
    renderer.render(scene, camera);
  }
  return { setPose, ready: true, bone, root, scene, camera };
}
