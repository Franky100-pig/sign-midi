import * as THREE from 'three';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/libs/meshopt_decoder.module.js';
import { clone as cloneSkeleton } from './vendor/utils/SkeletonUtils.js';
import { compileUtterance } from './vendor/sign-language.js';

const $ = (id) => document.getElementById(id);
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

let score = null;
let totalTicks = 1200;
let currentTick = 0;
let playing = true;
let playbackRate = 1;
let originalCC21 = null;
let questionMode = true;
let lastFrame = performance.now();
let warpTables = new Map();

const AVATAR_URL = './assets/signer.glb';
const AVATAR_IS_MIXAMO = true; // signer.glb uses canonical Mixamo bone names (mixamorig:...)

// Real ASL mocap clips (StudioGalt CC0), Mixamo skeleton
const MOCAP = {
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

async function parseSMID(buffer) {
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

function setScore(next, byteSize = null) {
  score = next;
  const maxNote = Math.max(480, ...score.notes.map((n) => n.tick_on + n.duration));
  const maxCC = Math.max(0, ...score.controls.map((c) => c.tick));
  totalTicks = Math.max(maxNote, maxCC) + 120;
  currentTick = 0;
  originalCC21 = score.controls.filter((c) => c.cc_number === 21).map((c) => c.value);
  questionMode = originalCC21.some((v) => v > 85);
  $('score-info').textContent = `${score.notes.length} notes · ${score.controls.length} CC events · ${score.ppqn} ppqn`;
  if (byteSize !== null) $('smid-size').textContent = `${byteSize} B`;
  buildWarpTables();
  renderRoll();
}

function sampleCC(ccNumber, tick, neutral = 64) {
  const pts = score.controls
    .filter((c) => c.cc_number === ccNumber)
    .sort((a, b) => a.tick - b.tick);
  if (!pts.length) return neutral;
  if (tick <= pts[0].tick) return pts[0].value;
  for (let i = 1; i < pts.length; i++) {
    if (tick <= pts[i].tick) {
      const span = pts[i].tick - pts[i - 1].tick || 1;
      const t = (tick - pts[i - 1].tick) / span;
      return pts[i - 1].value + (pts[i].value - pts[i - 1].value) * t;
    }
  }
  return pts[pts.length - 1].value;
}

function buildWarpTables() {
  warpTables = new Map();
  for (const note of score.notes) {
    const steps = 40;
    const cum = [0];
    for (let s = 1; s <= steps; s++) {
      const t = note.tick_on + (note.duration * s) / steps;
      const speed = 0.18 + Math.pow(sampleCC(11, t) / 127, 1.4) * 2.2;
      cum.push(cum[s - 1] + speed);
    }
    const sum = cum[steps] || 1;
    warpTables.set(note, cum.map((v) => v / sum));
  }
}

function warpedPhase(note, p) {
  const table = warpTables.get(note);
  if (!table) return p;
  const target = Math.max(0, Math.min(1, p));
  let k = 0;
  while (k < table.length - 2 && table[k + 1] < target) k++;
  const a = table[k], b = table[k + 1] ?? 1;
  const frac = b > a ? (target - a) / (b - a) : 0;
  return Math.max(0, Math.min(1, (k + frac) / (table.length - 1)));
}

// ---------------------------------------------------------------------------
// Rest-pose-aware retargeting: Mixamo mocap -> A-pose CC0 signer rig
// ---------------------------------------------------------------------------
function restInfo(root) {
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

function retargetQuaternions(clip, srcInfo, dstInfo) {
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
      // local delta in source rest space -> parent-aligned delta -> target local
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
function activeDuration(clip) {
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

async function getClipForGloss(gloss) {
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
          // StudioGalt clips carry cm-scale static bone translation offsets; the
          // CC0 signer rig is meter-scale, so keep only Mixamo quaternion rotations.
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

function applyARKitExpression(expression, setMorph) {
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

function applyBiomechanics(root, boneByName) {
  root.updateMatrixWorld(true);
  const chest = boneByName('Spine2');
  const chestPos = chest ? chest.getWorldPosition(new THREE.Vector3()) : null;
  let lift = 0;
  for (const side of ['Left', 'Right']) {
    const hand = boneByName(`${side}Hand`);
    const foreArm = boneByName(`${side}ForeArm`);
    const shoulder = boneByName(`${side}Shoulder`);
    if (!hand || !foreArm) continue;
    // 1) Swing-twist decomposition: share 50% of wrist axial twist with forearm
    const axis = foreArm.position.lengthSq() > 1e-6
      ? foreArm.position.clone().normalize()
      : Y_AXIS;
    const halfTwist = IDENTITY_Q.clone().slerp(twistQuaternion(hand.quaternion, axis), 0.5);
    hand.quaternion.premultiply(halfTwist.clone().invert());
    foreArm.quaternion.multiply(halfTwist);
    // 2) Shoulder / spine coupling when signing above chest height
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
async function createAvatar(container, accent, loadLabel, avatarGltf) {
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

  // Micro-life: random 150 ms blink every 3–5 s + subtle breathing on Spine2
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

  $(loadLabel)?.remove();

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

  function setPose(clip, time, expression, nowSec = performance.now() / 1000, cc11 = 64, poseKey = null) {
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

    // 3) Co-articulation: 100–150 ms SLERP cross-fade, accelerated by CC11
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
  return { setPose, ready: true };
}

// ---------------------------------------------------------------------------
// DAW piano roll
// ---------------------------------------------------------------------------
function renderRoll() {
  const canvas = $('roll');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || 900;
  const h = canvas.clientHeight || 210;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#131924';
  ctx.fillRect(0, 0, w, h);

  const xOf = (t) => (t / totalTicks) * w;
  const lanes = [
    { y: 22, h: 58, label: 'CH0' },
    { y: 82, h: 40, label: 'VEL' },
    { y: 124, h: 38, label: 'CC11' },
    { y: 164, h: 38, label: 'CC20/21' },
    { y: 204, h: 38, label: 'CC23' },
  ];
  for (const l of lanes) {
    ctx.fillStyle = '#161d29';
    ctx.fillRect(0, l.y, w, l.h);
    ctx.fillStyle = '#5c6a80';
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillText(l.label, 6, l.y + 13);
    ctx.strokeStyle = '#263042';
    ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.moveTo(0, l.y); ctx.lineTo(w, l.y); ctx.stroke();
  }
  ctx.strokeStyle = '#202a39';
  for (let t = 0; t <= totalTicks; t += 120) {
    const x = xOf(t);
    ctx.beginPath(); ctx.moveTo(x, 22); ctx.lineTo(x, h); ctx.stroke();
    ctx.fillStyle = '#5c6a80';
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillText((t / score.ppqn).toFixed(1) + 's', x + 3, 14);
  }

  const lex = new Map(score.lexicon.map((e) => [e.lex_id, e]));
  for (const n of score.notes) {
    const x = xOf(n.tick_on), nw = Math.max(3, xOf(n.duration));
    ctx.fillStyle = n.channel === 0 ? '#2f6ec4' : '#3f8f8a';
    ctx.beginPath(); ctx.roundRect(x, 30, nw - 2, 44, 5); ctx.fill();
    const entry = lex.get(n.lex_id);
    ctx.fillStyle = '#e6edf5';
    ctx.font = '600 11px sans-serif';
    if (nw > 46) ctx.fillText(entry?.gloss ?? `lex ${n.lex_id}`, x + 7, 48);
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillStyle = '#bcd4f5';
    if (nw > 66) ctx.fillText(entry?.asl_lex_code ?? '', x + 7, 64);
    ctx.fillStyle = '#ff9d4c';
    ctx.fillRect(x + 2, 120 - (n.velocity / 127) * 34, Math.max(2, nw - 6), (n.velocity / 127) * 34);
  }

  const drawCC = (cc, color, yBase, height) => {
    const pts = score.controls.filter((c) => c.cc_number === cc).sort((a, b) => a.tick - b.tick);
    if (!pts.length) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    pts.forEach((c, i) => {
      const x = xOf(c.tick), y = yBase - (c.value / 127) * height;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();
  };
  drawCC(11, '#3fd0c9', 160, 34);
  drawCC(20, '#5ad1ff', 200, 32);
  drawCC(21, '#b088ff', 200, 32);
  drawCC(23, '#ff6fa5', 240, 32);

  const px = xOf(currentTick);
  ctx.strokeStyle = '#ff9d4c';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(px, 22); ctx.lineTo(px, h); ctx.stroke();
  ctx.fillStyle = '#ff9d4c';
  ctx.beginPath(); ctx.moveTo(px - 5, 22); ctx.lineTo(px + 5, 22); ctx.lineTo(px, 29); ctx.fill();
}

// ---------------------------------------------------------------------------
// UI & main loop
// ---------------------------------------------------------------------------
$('play').onclick = () => { playing = !playing; $('play').textContent = playing ? 'Pause' : 'Play'; };
$('restart').onclick = () => { currentTick = 0; };
$('rate').onchange = (e) => { playbackRate = parseFloat(e.target.value); };
$('scrub').oninput = (e) => { currentTick = (parseFloat(e.target.value) / 1000) * totalTicks; renderRoll(); };
$('toggle-grammar').onclick = () => {
  if (!score || !originalCC21.length) return;
  questionMode = !questionMode;
  const cc21 = score.controls.filter((c) => c.cc_number === 21);
  cc21.forEach((c, i) => { c.value = questionMode ? originalCC21[i] : 64; });
  buildWarpTables();
  renderRoll();
};

const rollCanvas = $('roll');
let dragging = false;
const scrubToEvent = (e) => {
  const rect = rollCanvas.getBoundingClientRect();
  currentTick = Math.max(0, Math.min(totalTicks, ((e.clientX - rect.left) / rect.width) * totalTicks));
  renderRoll();
};
rollCanvas.addEventListener('pointerdown', (e) => { dragging = true; scrubToEvent(e); });
window.addEventListener('pointermove', (e) => { if (dragging) scrubToEvent(e); });
window.addEventListener('pointerup', () => { dragging = false; });

$('file').onchange = async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const parsed = file.name.endsWith('.smid')
      ? await parseSMID(await file.arrayBuffer())
      : JSON.parse(await file.text());
    setScore(parsed, file.size);
    $('status').textContent = '';
    playing = true;
    $('play').textContent = 'Pause';
  } catch (err) {
    $('status').textContent = `Load failed: ${err.message}`;
  }
};

function activeNote(tick) {
  return score.notes.find((n) => n.tick_on <= tick && tick < n.tick_on + n.duration && n.channel === 0) ?? null;
}

async function boot() {
  const avatarGltf = await loader.loadAsync(AVATAR_URL);
  const [avatarA, avatarB] = await Promise.all([
    createAvatar($('stage-a'), 0x3fd0c9, 'load-a', avatarGltf),
    createAvatar($('stage-b'), 0xff9d4c, 'load-b', avatarGltf),
  ]);
  const candidates = [
    './examples/you_go_where.smid',
    './examples/you_go_where.smid.json',
    '../examples/you_go_where.smid',
    '../examples/you_go_where.smid.json',
  ];
  let lastErr = null;
  for (const url of candidates) {
    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      if (url.endsWith('.smid')) {
        const buf = await resp.arrayBuffer();
        setScore(await parseSMID(buf), buf.byteLength);
      } else {
        setScore(await resp.json());
      }
      break;
    } catch (err) { lastErr = err; }
  }
  if (!score) $('status').textContent = `Cannot load example: ${lastErr?.message ?? 'unknown'}`;

  const params = new URLSearchParams(location.search);
  if (params.has('tick')) {
    currentTick = Math.max(0, Math.min(totalTicks, parseFloat(params.get('tick')) || 0));
    playing = false;
    $('play').textContent = 'Play';
  }

  function frame(now) {
    const dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    if (playing && score) {
      currentTick += dt * score.ppqn * playbackRate;
      if (currentTick > totalTicks) currentTick -= totalTicks;
    }
    if (score) {
      const note = activeNote(currentTick);
      const entry = note ? score.lexicon.find((e) => e.lex_id === note.lex_id) : null;
      const gloss = entry?.gloss ?? '—';
      const linear = note ? Math.min(1, Math.max(0, (currentTick - note.tick_on) / note.duration)) : 0;
      const warped = note ? warpedPhase(note, linear) : 0;
      const cc11 = sampleCC(11, currentTick);
      const nowSec = now / 1000;
      const expression = {
        browRaise: Math.max(0, (sampleCC(20, currentTick) - 64) / 63),
        browFurrow: Math.max(0, (sampleCC(21, currentTick) - 64) / 63),
        headYaw: ((sampleCC(22, currentTick) - 64) / 63) * 0.40,
        mouthOpen: sampleCC(23, currentTick, 0) / 127,
      };
      if (note) {
        getClipForGloss(gloss).then(({ clip, source }) => {
          avatarA.setPose(clip, linear * clip.duration, null, nowSec, cc11, gloss);
          avatarB.setPose(clip, warped * clip.duration, expression, nowSec, cc11, gloss);
          $('gloss-a').textContent = gloss;
          $('gloss-b').textContent = gloss;
          $('src-a').textContent = source;
          $('src-b').textContent = source;
        });
      } else {
        avatarA.setPose(null, 0, null, nowSec);
        avatarB.setPose(null, 0, null, nowSec);
        $('gloss-a').textContent = '—';
        $('gloss-b').textContent = '—';
        $('src-a').textContent = 'idle';
        $('src-b').textContent = 'idle';
      }
      $('speed-b').textContent = Math.round(cc11);
      $('cc20-b').textContent = Math.round(sampleCC(20, currentTick));
      $('brow-a').textContent = '64';
      $('brow-b').textContent = Math.round(sampleCC(21, currentTick));
      $('cc23-b').textContent = Math.round(sampleCC(23, currentTick, 0));
      $('scrub').value = Math.round((currentTick / totalTicks) * 1000);
      $('clock').textContent = `${(currentTick / score.ppqn).toFixed(2)} / ${(totalTicks / score.ppqn).toFixed(2)} s`;
      renderRoll();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  $('status').textContent = `Avatar load failed: ${err.message}`;
});
