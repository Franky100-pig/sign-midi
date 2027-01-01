// Everyday Conversational ASL Lexicon Extension for SignMIDI
// Extends @three-ws/sign-language (Apache-2.0) with ~70 essential everyday ASL
// signs (First-100 conversational survival words, PopSign/ASL-LEX 2.0 core items)
// calibrated to the volumetric Studio-Clay head/neck/torso surface so signs make
// clean outer-surface contact without penetrating the 3D mesh.

import {
  DEFAULT_SIGN_TIMING,
  SIGNABLE_WORDS,
  SignTimeline,
  mirrorPhase,
  neutralPose,
  posePhase,
  restingPose,
  signLookup,
} from './vendor/sign-language.js';

const BASE_PALM = {
  shape: 'FLAT',
  at: { anchor: 'sternum', out: 0.06, up: -0.08, forward: 0.25 },
  fingers: ['forward', 'in'],
  palm: 'up',
};

const NEUTRAL = { anchor: 'sternum', out: 0.14, up: -0.02, forward: 0.27 };

export const EVERYDAY_EXTRA_SIGNS = Object.freeze({
  // --- Core Motion & Directional Signs ---
  GO: {
    gloss: 'Both upright index fingers arc forward and point toward the destination.',
    profile: { sign_type: 2, mask: 2, flexion: 0, location: 4, minor: 1, movement: 2, duration: 400 },
    phases: [
      { t: 0.24, both: { shape: '1', at: { anchor: 'sternum', out: 0.13, up: 0.02, forward: 0.22 }, fingers: 'up', palm: 'in' } },
      { t: 0.26, both: { shape: '1', at: { anchor: 'sternum', out: 0.11, up: -0.04, forward: 0.35 }, fingers: 'forward', palm: 'down' }, head: { nod: 2 }, hold: 0.16 },
    ],
  },
  STAY: {
    gloss: 'Both Y-hands settle firmly forward and down in neutral space.',
    profile: { sign_type: 2, mask: 17, flexion: 4, location: 4, minor: 1, movement: 1, duration: 390 },
    phases: [
      { t: 0.24, both: { shape: 'Y', at: { anchor: 'sternum', out: 0.12, up: -0.01, forward: 0.24 }, fingers: 'forward', palm: 'down' } },
      { t: 0.22, both: { shape: 'Y', at: { anchor: 'sternum', out: 0.12, up: -0.09, forward: 0.28 }, fingers: 'forward', palm: 'down' }, head: { nod: 3 }, hold: 0.16 },
    ],
  },
  GOODBYE: {
    gloss: 'Open palm held up beside the shoulder waves gently open and closed.',
    profile: { sign_type: 0, mask: 31, flexion: 0, location: 4, minor: 2, movement: 4, duration: 420 },
    phases: [
      { face: 'pleasant', t: 0.24, right: { shape: '5', at: { anchor: 'chin', out: 0.22, up: -0.02, forward: 0.22 }, fingers: 'up', palm: 'forward' } },
      { face: 'pleasant', t: 0.14, right: { shape: 'BENT_B', at: { anchor: 'chin', out: 0.22, up: -0.02, forward: 0.22 }, fingers: ['up', 'forward'], palm: 'forward' } },
      { face: 'pleasant', t: 0.15, right: { shape: '5', at: { anchor: 'chin', out: 0.22, up: -0.02, forward: 0.22 }, fingers: 'up', palm: 'forward' }, hold: 0.14 },
    ],
  },

  // --- Wh-Question Signs ---
  WHO: {
    gloss: 'Index finger flexes near the chin with furrowed brows.',
    profile: { sign_type: 0, mask: 2, flexion: 1, location: 0, minor: 6, movement: 1, duration: 400 },
    phases: [
      { face: 'wh', t: 0.26, right: { shape: '1', at: { anchor: 'chin', out: 0.06, up: -0.02, forward: 0.16 }, fingers: 'up', palm: 'in' }, head: { tilt: 3 } },
      { face: 'wh', t: 0.16, right: { shape: 'X', at: { anchor: 'chin', out: 0.06, up: -0.02, forward: 0.16 }, fingers: 'up', palm: 'in' }, head: { tilt: 3 } },
      { face: 'wh', t: 0.16, right: { shape: '1', at: { anchor: 'chin', out: 0.06, up: -0.02, forward: 0.16 }, fingers: 'up', palm: 'in' }, head: { tilt: 3 }, hold: 0.14 },
    ],
  },
  WHEN: {
    gloss: 'Dominant index circles around upright base index and touches tip.',
    profile: { sign_type: 3, mask: 2, flexion: 0, location: 3, minor: 0, movement: 3, duration: 430 },
    phases: [
      { face: 'wh', t: 0.26, left: { shape: '1', at: { anchor: 'sternum', out: 0.03, up: -0.02, forward: 0.26 }, fingers: 'up', palm: 'in' }, right: { shape: '1', at: { anchor: 'sternum', out: 0.09, up: 0.04, forward: 0.28 }, fingers: 'up', palm: 'back' } },
      { face: 'wh', t: 0.20, left: { shape: '1', at: { anchor: 'sternum', out: 0.03, up: -0.02, forward: 0.26 }, fingers: 'up', palm: 'in' }, right: { shape: '1', at: { anchor: 'sternum', out: -0.01, up: 0.01, forward: 0.24 }, fingers: 'up', palm: 'back' } },
      { face: 'wh', t: 0.20, left: { shape: '1', at: { anchor: 'sternum', out: 0.03, up: -0.02, forward: 0.26 }, fingers: 'up', palm: 'in' }, right: { shape: '1', touch: { part: 'indextip', on: 'indextip' }, fingers: ['up', 'in'], palm: 'back' }, hold: 0.14 },
    ],
  },
  WHY: {
    gloss: 'Fingers touch near the temple and pull forward into a Y-handshape.',
    profile: { sign_type: 0, mask: 17, flexion: 0, location: 0, minor: 1, movement: 1, duration: 410 },
    phases: [
      { face: 'wh', t: 0.26, right: { shape: 'FLAT', at: { anchor: 'forehead', out: 0.12, up: -0.03, forward: 0.14 }, fingers: ['up', 'in'], palm: 'back' }, head: { tilt: 3 } },
      { face: 'wh', t: 0.28, right: { shape: 'Y', at: { anchor: 'forehead', out: 0.16, up: -0.08, forward: 0.25 }, fingers: 'up', palm: 'back' }, head: { tilt: 4 }, hold: 0.16 },
    ],
  },
  HOW: {
    gloss: 'Bent hands touch knuckles together and roll open palm-up.',
    profile: { sign_type: 2, mask: 30, flexion: 1, location: 4, minor: 1, movement: 2, duration: 420 },
    phases: [
      { face: 'wh', t: 0.28, both: { shape: 'BENT_B', at: { anchor: 'sternum', out: 0.07, up: -0.05, forward: 0.26 }, fingers: 'down', palm: 'back' } },
      { face: 'wh', t: 0.28, both: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.13, up: -0.04, forward: 0.28 }, fingers: ['forward', 'up'], palm: 'up' }, head: { tilt: 3 }, hold: 0.16 },
    ],
  },
  WHICH: {
    gloss: 'Two A-hands alternate up and down as if weighing two choices.',
    profile: { sign_type: 1, mask: 1, flexion: 4, location: 4, minor: 1, movement: 1, duration: 420 },
    phases: [
      { face: 'wh', t: 0.24, left: { shape: 'A', at: { anchor: 'sternum', out: 0.13, up: 0.02, forward: 0.26 }, fingers: 'in', palm: 'in' }, right: { shape: 'A', at: { anchor: 'sternum', out: 0.13, up: -0.07, forward: 0.26 }, fingers: 'in', palm: 'in' } },
      { face: 'wh', t: 0.20, left: { shape: 'A', at: { anchor: 'sternum', out: 0.13, up: -0.07, forward: 0.26 }, fingers: 'in', palm: 'in' }, right: { shape: 'A', at: { anchor: 'sternum', out: 0.13, up: 0.02, forward: 0.26 }, fingers: 'in', palm: 'in' }, hold: 0.15 },
    ],
  },

  // --- Everyday Time Frames ---
  NOW: {
    gloss: 'Both Y-hands settle firmly downward right in front of the body.',
    profile: { sign_type: 2, mask: 17, flexion: 4, location: 4, minor: 1, movement: 1, duration: 380 },
    phases: [
      { t: 0.24, both: { shape: 'Y', at: { anchor: 'sternum', out: 0.14, up: -0.02, forward: 0.25 }, fingers: 'forward', palm: 'up' } },
      { t: 0.22, both: { shape: 'Y', at: { anchor: 'sternum', out: 0.14, up: -0.11, forward: 0.25 }, fingers: 'forward', palm: 'up' }, head: { nod: 3 }, hold: 0.16 },
    ],
  },
  TODAY: {
    gloss: 'Compound NOW (Y-hands drop) followed by DAY (upright index arcs over horizontal base arm).',
    profile: { sign_type: 4, mask: 17, flexion: 2, location: 4, minor: 1, movement: 2, duration: 450 },
    phases: [
      { t: 0.18, both: { shape: 'Y', at: { anchor: 'sternum', out: 0.15, up: -0.02, forward: 0.25 }, fingers: 'forward', palm: 'up' } },
      { t: 0.14, both: { shape: 'Y', at: { anchor: 'sternum', out: 0.15, up: -0.10, forward: 0.25 }, fingers: 'forward', palm: 'up' } },
      { t: 0.16, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.04, up: -0.08, forward: 0.25 }, fingers: 'in', palm: 'down' }, right: { shape: '1', at: { anchor: 'sternum', out: 0.16, up: 0.09, forward: 0.26 }, fingers: 'up', palm: 'in' } },
      { t: 0.20, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.04, up: -0.08, forward: 0.25 }, fingers: 'in', palm: 'down' }, right: { shape: '1', at: { anchor: 'sternum', out: 0.00, up: -0.03, forward: 0.25 }, fingers: 'in', palm: 'down' }, hold: 0.14 },
    ],
  },
  TOMORROW: {
    gloss: 'A-hand thumb touches beside the cheek and arcs forward into the future.',
    profile: { sign_type: 0, mask: 1, flexion: 4, location: 0, minor: 4, movement: 2, duration: 410 },
    phases: [
      { t: 0.26, right: { shape: 'A', at: { anchor: 'chin', out: 0.12, up: 0.03, forward: 0.13 }, fingers: 'up', palm: 'in' } },
      { t: 0.28, right: { shape: 'A', at: { anchor: 'chin', out: 0.13, up: 0.01, forward: 0.27 }, fingers: 'forward', palm: 'in' }, hold: 0.16 },
    ],
  },
  YESTERDAY: {
    gloss: 'A-hand thumb touches beside the chin and arcs backward toward the ear.',
    profile: { sign_type: 0, mask: 1, flexion: 4, location: 0, minor: 6, movement: 2, duration: 410 },
    phases: [
      { t: 0.26, right: { shape: 'A', at: { anchor: 'chin', out: 0.11, up: 0.01, forward: 0.15 }, fingers: 'up', palm: 'in' } },
      { t: 0.28, right: { shape: 'A', at: { anchor: 'chin', out: 0.14, up: 0.05, forward: 0.08 }, fingers: ['up', 'back'], palm: 'in' }, hold: 0.16 },
    ],
  },
  TIME: {
    gloss: 'Index fingertip taps the back of the non-dominant wrist.',
    profile: { sign_type: 4, mask: 2, flexion: 1, location: 2, minor: 2, movement: 1, duration: 400 },
    phases: [
      { t: 0.24, left: { shape: 'S', at: { anchor: 'sternum', out: 0.02, up: -0.07, forward: 0.25 }, fingers: 'in', palm: 'down' }, right: { shape: 'X', at: { anchor: 'sternum', out: 0.02, up: 0.02, forward: 0.25 }, fingers: 'down', palm: 'down' } },
      { t: 0.18, left: { shape: 'S', at: { anchor: 'sternum', out: 0.02, up: -0.07, forward: 0.25 }, fingers: 'in', palm: 'down' }, right: { shape: 'X', touch: { part: 'indextip', on: 'wrist' }, fingers: 'down', palm: 'down' }, hold: 0.16 },
    ],
  },
  MORNING: {
    gloss: 'Flat dominant hand rises up like the sun above the horizon arm.',
    profile: { sign_type: 4, mask: 30, flexion: 2, location: 2, minor: 1, movement: 2, duration: 430 },
    phases: [
      { face: 'pleasant', t: 0.28, left: { shape: 'FLAT', at: { anchor: 'sternum', out: -0.01, up: -0.08, forward: 0.24 }, fingers: 'in', palm: 'down' }, right: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.13, up: -0.09, forward: 0.27 }, fingers: ['forward', 'up'], palm: 'up' } },
      { face: 'pleasant', t: 0.30, left: { shape: 'FLAT', at: { anchor: 'sternum', out: -0.01, up: -0.08, forward: 0.24 }, fingers: 'in', palm: 'down' }, right: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.08, up: 0.06, forward: 0.22 }, fingers: 'up', palm: 'back' }, hold: 0.16 },
    ],
  },
  NIGHT: {
    gloss: 'Bent dominant hand arcs down over the horizontal base wrist like sunset.',
    profile: { sign_type: 4, mask: 30, flexion: 1, location: 3, minor: 0, movement: 2, duration: 420 },
    phases: [
      { t: 0.26, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.04, up: -0.07, forward: 0.25 }, fingers: 'in', palm: 'down' }, right: { shape: 'BENT_B', at: { anchor: 'sternum', out: 0.10, up: 0.04, forward: 0.25 }, fingers: ['in', 'down'], palm: 'down' } },
      { t: 0.28, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.04, up: -0.07, forward: 0.25 }, fingers: 'in', palm: 'down' }, right: { shape: 'BENT_B', touch: { part: 'wrist', on: 'back' }, fingers: 'down', palm: 'back' }, hold: 0.16 },
    ],
  },
  DAY: {
    gloss: 'Upright index arm arcs downward across the horizon arm.',
    profile: { sign_type: 4, mask: 2, flexion: 0, location: 2, minor: 1, movement: 2, duration: 420 },
    phases: [
      { t: 0.26, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.04, up: -0.08, forward: 0.25 }, fingers: 'in', palm: 'down' }, right: { shape: '1', at: { anchor: 'sternum', out: 0.16, up: 0.08, forward: 0.25 }, fingers: 'up', palm: 'in' } },
      { t: 0.30, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.04, up: -0.08, forward: 0.25 }, fingers: 'in', palm: 'down' }, right: { shape: '1', at: { anchor: 'sternum', out: 0.00, up: -0.04, forward: 0.25 }, fingers: 'in', palm: 'down' }, hold: 0.14 },
    ],
  },
  LATER: {
    gloss: 'L-hand pivots forward around the thumb tip against the palm.',
    profile: { sign_type: 4, mask: 3, flexion: 0, location: 3, minor: 1, movement: 2, duration: 400 },
    phases: [
      { t: 0.26, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.03, up: -0.04, forward: 0.25 }, fingers: 'up', palm: 'in' }, right: { shape: 'L', touch: { part: 'thumbtip', on: 'palm' }, fingers: 'up', palm: 'in' } },
      { t: 0.26, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.03, up: -0.04, forward: 0.25 }, fingers: 'up', palm: 'in' }, right: { shape: 'L', touch: { part: 'thumbtip', on: 'palm' }, fingers: 'forward', palm: 'down' }, hold: 0.14 },
    ],
  },
  WAIT: {
    gloss: 'Both open claw/five hands rest palm-up and wiggle fingers.',
    profile: { sign_type: 2, mask: 31, flexion: 3, location: 4, minor: 1, movement: 0, duration: 410 },
    phases: [
      { t: 0.24, both: { shape: '5', at: { anchor: 'sternum', out: 0.14, up: -0.08, forward: 0.26 }, fingers: 'forward', palm: 'up' } },
      { t: 0.16, both: { shape: 'CLAW', at: { anchor: 'sternum', out: 0.14, up: -0.08, forward: 0.26 }, fingers: 'forward', palm: 'up' } },
      { t: 0.16, both: { shape: '5', at: { anchor: 'sternum', out: 0.14, up: -0.08, forward: 0.26 }, fingers: 'forward', palm: 'up' }, hold: 0.14 },
    ],
  },

  // --- Communication & Learning Survival ---
  UNDERSTAND: {
    gloss: 'Closed S-hand beside the temple flicks crisply up into an upright index finger.',
    profile: { sign_type: 0, mask: 2, flexion: 0, location: 0, minor: 1, movement: 1, duration: 400 },
    phases: [
      { t: 0.25, right: { shape: 'S', at: { anchor: 'forehead', out: 0.14, up: -0.04, forward: 0.14 }, fingers: 'up', palm: 'back' } },
      { face: 'pleasant', t: 0.18, right: { shape: '1', at: { anchor: 'forehead', out: 0.14, up: -0.02, forward: 0.14 }, fingers: 'up', palm: 'back' }, head: { nod: 5 }, hold: 0.18 },
    ],
  },
  SAY: {
    gloss: 'Index finger rolls forward from just in front of the chin toward the listener.',
    profile: { sign_type: 0, mask: 2, flexion: 0, location: 0, minor: 5, movement: 2, duration: 390 },
    phases: [
      { t: 0.24, right: { shape: '1', at: { anchor: 'chin', out: 0.05, up: 0.01, forward: 0.14 }, fingers: 'in', palm: 'back' } },
      { t: 0.24, right: { shape: '1', at: { anchor: 'chin', out: 0.06, up: -0.02, forward: 0.25 }, fingers: 'in', palm: 'up' }, hold: 0.15 },
    ],
  },
  SPEAK: {
    gloss: 'Four-hand rocks forward cleanly in front of the chin (SPEAK / TALK).',
    profile: { sign_type: 0, mask: 30, flexion: 0, location: 0, minor: 5, movement: 4, duration: 410 },
    phases: [
      { t: 0.24, right: { shape: '4', at: { anchor: 'chin', out: 0.08, up: 0.00, forward: 0.15 }, fingers: 'up', palm: 'in' } },
      { t: 0.16, right: { shape: '4', at: { anchor: 'chin', out: 0.08, up: -0.01, forward: 0.22 }, fingers: ['up', 'forward'], palm: 'in' } },
      { t: 0.16, right: { shape: '4', at: { anchor: 'chin', out: 0.08, up: 0.00, forward: 0.16 }, fingers: 'up', palm: 'in' }, hold: 0.14 },
    ],
  },
  STUDY: {
    gloss: 'Open five-hand aims fingers at the upturned base palm and wiggles slightly.',
    profile: { sign_type: 4, mask: 31, flexion: 0, location: 3, minor: 1, movement: 4, duration: 420 },
    phases: [
      { t: 0.25, left: BASE_PALM, right: { shape: '5', at: { anchor: 'sternum', out: 0.08, up: 0.01, forward: 0.24 }, fingers: ['down', 'in'], palm: 'down' } },
      { t: 0.16, left: BASE_PALM, right: { shape: 'CLAW', at: { anchor: 'sternum', out: 0.06, up: -0.01, forward: 0.25 }, fingers: ['down', 'in'], palm: 'down' } },
      { t: 0.16, left: BASE_PALM, right: { shape: '5', at: { anchor: 'sternum', out: 0.08, up: 0.01, forward: 0.24 }, fingers: ['down', 'in'], palm: 'down' }, hold: 0.14 },
    ],
  },
  TEACH: {
    gloss: 'Both flat-O hands move forward from the temples as if sharing knowledge.',
    profile: { sign_type: 2, mask: 31, flexion: 2, location: 0, minor: 1, movement: 1, duration: 410 },
    phases: [
      { t: 0.25, both: { shape: 'FLAT_O', at: { anchor: 'forehead', out: 0.14, up: -0.03, forward: 0.14 }, fingers: 'forward', palm: 'in' } },
      { t: 0.26, both: { shape: 'FLAT_O', at: { anchor: 'forehead', out: 0.14, up: -0.03, forward: 0.26 }, fingers: 'forward', palm: 'in' }, hold: 0.15 },
    ],
  },
  SLOW: {
    gloss: 'Flat dominant hand glides slowly back up the non-dominant hand and forearm.',
    profile: { sign_type: 4, mask: 30, flexion: 2, location: 3, minor: 2, movement: 1, duration: 480 },
    phases: [
      { t: 0.28, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.05, up: -0.08, forward: 0.29 }, fingers: 'forward', palm: 'down' }, right: { shape: 'FLAT', touch: { part: 'palm', on: 'back', forward: 0.04 }, fingers: 'in', palm: 'down' } },
      { t: 0.38, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.05, up: -0.08, forward: 0.29 }, fingers: 'forward', palm: 'down' }, right: { shape: 'FLAT', at: { anchor: 'sternum', out: -0.02, up: -0.05, forward: 0.21 }, fingers: 'in', palm: 'down' }, hold: 0.16 },
    ],
  },
  FAST: {
    gloss: 'Both L-hands snap crisply back into fists.',
    profile: { sign_type: 2, mask: 3, flexion: 4, location: 4, minor: 1, movement: 1, duration: 360 },
    phases: [
      { face: 'intense', t: 0.22, both: { shape: 'L', at: { anchor: 'sternum', out: 0.13, up: -0.04, forward: 0.30 }, fingers: 'forward', palm: 'in' } },
      { face: 'intense', t: 0.16, both: { shape: 'S', at: { anchor: 'sternum', out: 0.14, up: -0.04, forward: 0.21 }, fingers: 'forward', palm: 'in' }, hold: 0.16 },
    ],
  },
  SIGN: {
    gloss: 'Both index fingers circle alternately in neutral signing space.',
    profile: { sign_type: 1, mask: 2, flexion: 0, location: 4, minor: 1, movement: 3, duration: 420 },
    phases: [
      { t: 0.24, left: { shape: '1', at: { anchor: 'sternum', out: 0.11, up: 0.02, forward: 0.26 }, fingers: ['up', 'forward'], palm: 'in' }, right: { shape: '1', at: { anchor: 'sternum', out: 0.11, up: -0.05, forward: 0.22 }, fingers: ['up', 'forward'], palm: 'in' } },
      { t: 0.20, left: { shape: '1', at: { anchor: 'sternum', out: 0.11, up: -0.05, forward: 0.22 }, fingers: ['up', 'forward'], palm: 'in' }, right: { shape: '1', at: { anchor: 'sternum', out: 0.11, up: 0.02, forward: 0.26 }, fingers: ['up', 'forward'], palm: 'in' }, hold: 0.14 },
    ],
  },
  DEAF: {
    gloss: 'Index finger touches near the cheekbone/ear, then arcs toward the corner of the mouth.',
    profile: { sign_type: 0, mask: 2, flexion: 0, location: 0, minor: 4, movement: 2, duration: 420 },
    phases: [
      { t: 0.26, right: { shape: '1', at: { anchor: 'chin', out: 0.13, up: 0.06, forward: 0.10 }, fingers: 'up', palm: 'in' } },
      { t: 0.26, right: { shape: '1', at: { anchor: 'chin', out: 0.07, up: 0.02, forward: 0.15 }, fingers: ['up', 'in'], palm: 'back' }, hold: 0.16 },
    ],
  },
  HEARING: {
    gloss: 'Horizontal index finger circles forward in front of the mouth.',
    profile: { sign_type: 0, mask: 2, flexion: 0, location: 0, minor: 5, movement: 3, duration: 400 },
    phases: [
      { t: 0.24, right: { shape: '1', at: { anchor: 'chin', out: 0.05, up: 0.03, forward: 0.15 }, fingers: 'in', palm: 'back' } },
      { t: 0.20, right: { shape: '1', at: { anchor: 'chin', out: 0.05, up: 0.01, forward: 0.21 }, fingers: 'in', palm: 'down' }, hold: 0.14 },
    ],
  },
  READ: {
    gloss: 'V-hand (two eyes) scans downward across the open base palm.',
    profile: { sign_type: 4, mask: 6, flexion: 0, location: 3, minor: 1, movement: 1, duration: 420 },
    phases: [
      { t: 0.26, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.06, up: -0.02, forward: 0.26 }, fingers: ['up', 'forward'], palm: 'in' }, right: { shape: 'V', at: { anchor: 'sternum', out: 0.06, up: 0.03, forward: 0.23 }, fingers: 'in', palm: 'down' } },
      { t: 0.28, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.06, up: -0.02, forward: 0.26 }, fingers: ['up', 'forward'], palm: 'in' }, right: { shape: 'V', at: { anchor: 'sternum', out: 0.06, up: -0.08, forward: 0.23 }, fingers: 'in', palm: 'down' }, hold: 0.14 },
    ],
  },
  WRITE: {
    gloss: 'Pinched fingers glide across the open palm like holding a pen.',
    profile: { sign_type: 4, mask: 3, flexion: 2, location: 3, minor: 1, movement: 4, duration: 420 },
    phases: [
      { t: 0.26, left: BASE_PALM, right: { shape: 'FLAT_O', touch: { part: 'fingertips', on: 'palm', out: -0.04 }, fingers: 'down', palm: 'in' } },
      { t: 0.26, left: BASE_PALM, right: { shape: 'FLAT_O', touch: { part: 'fingertips', on: 'palm', out: 0.07 }, fingers: 'down', palm: 'in' }, hold: 0.14 },
    ],
  },

  // --- Daily Needs, Food & Places ---
  EAT: {
    gloss: 'Flat-O fingertips move cleanly toward the mouth.',
    profile: { sign_type: 0, mask: 31, flexion: 2, location: 0, minor: 5, movement: 1, duration: 390 },
    phases: [
      { t: 0.24, right: { shape: 'FLAT_O', at: { anchor: 'mouth', out: 0.06, up: -0.02, forward: 0.19 }, fingers: ['up', 'back'], palm: 'back' } },
      { t: 0.18, right: { shape: 'FLAT_O', at: { anchor: 'mouth', out: 0.04, up: -0.01, forward: 0.14 }, fingers: ['up', 'back'], palm: 'back' }, hold: 0.16 },
    ],
  },
  FOOD: {
    gloss: 'Flat-O fingertips bounce outward twice slightly below and forward of the mouth.',
    profile: { sign_type: 0, mask: 31, flexion: 2, location: 0, minor: 5, movement: 1, duration: 420 },
    phases: [
      { t: 0.20, right: { shape: 'FLAT_O', at: { anchor: 'chin', out: 0.09, up: -0.06, forward: 0.23 }, fingers: ['up', 'forward'], palm: 'back' } },
      { t: 0.14, right: { shape: 'FLAT_O', at: { anchor: 'chin', out: 0.10, up: -0.08, forward: 0.18 }, fingers: ['up', 'forward'], palm: 'back' } },
      { t: 0.14, right: { shape: 'FLAT_O', at: { anchor: 'chin', out: 0.11, up: -0.06, forward: 0.24 }, fingers: ['up', 'forward'], palm: 'back' }, hold: 0.14 },
    ],
  },
  HUNGRY: {
    gloss: 'Curved C-hand touches upper chest and slides down toward the stomach.',
    profile: { sign_type: 0, mask: 31, flexion: 3, location: 1, minor: 1, movement: 1, duration: 420 },
    phases: [
      { face: 'concern', t: 0.25, right: { shape: 'C', at: { anchor: 'sternum', out: 0.03, up: 0.04, forward: 0.17 }, fingers: 'in', palm: 'back' } },
      { face: 'concern', t: 0.28, right: { shape: 'C', at: { anchor: 'sternum', out: 0.03, up: -0.11, forward: 0.18 }, fingers: 'in', palm: 'back' }, hold: 0.16 },
    ],
  },
  DRINK: {
    gloss: 'C-hand tilts upward in front of the mouth like sipping from a cup.',
    profile: { sign_type: 0, mask: 31, flexion: 3, location: 0, minor: 5, movement: 2, duration: 410 },
    phases: [
      { t: 0.25, right: { shape: 'C', at: { anchor: 'chin', out: 0.06, up: -0.02, forward: 0.17 }, fingers: 'in', palm: 'in' } },
      { t: 0.26, right: { shape: 'C', at: { anchor: 'mouth', out: 0.05, up: 0.02, forward: 0.14 }, fingers: ['in', 'up'], palm: ['in', 'back'] }, head: { nod: -4 }, hold: 0.16 },
    ],
  },
  WATER: {
    gloss: 'W-hand index finger taps cleanly at the front of the chin.',
    profile: { sign_type: 0, mask: 14, flexion: 0, location: 0, minor: 6, movement: 1, duration: 400 },
    phases: [
      { t: 0.24, right: { shape: 'W', at: { anchor: 'chin', out: 0.07, up: -0.02, forward: 0.17 }, fingers: 'up', palm: 'in' } },
      { t: 0.18, right: { shape: 'W', at: { anchor: 'chin', out: 0.05, up: -0.01, forward: 0.13 }, fingers: 'up', palm: 'in' }, hold: 0.16 },
    ],
  },
  THIRSTY: {
    gloss: 'Index fingertip traces downward along the front of the neck/throat.',
    profile: { sign_type: 0, mask: 2, flexion: 0, location: 0, minor: 7, movement: 1, duration: 410 },
    phases: [
      { face: 'concern', t: 0.25, right: { shape: '1', at: { anchor: 'chin', out: 0.04, up: -0.03, forward: 0.13 }, fingers: ['in', 'up'], palm: 'back' } },
      { face: 'concern', t: 0.26, right: { shape: '1', at: { anchor: 'sternum', out: 0.04, up: 0.04, forward: 0.16 }, fingers: 'in', palm: 'back' }, hold: 0.16 },
    ],
  },
  COFFEE: {
    gloss: 'Top fist grinds in a circle over the bottom fist like a coffee mill.',
    profile: { sign_type: 3, mask: 0, flexion: 4, location: 3, minor: 0, movement: 3, duration: 430 },
    phases: [
      { t: 0.26, left: { shape: 'S', at: { anchor: 'sternum', out: 0.03, up: -0.08, forward: 0.25 }, fingers: 'in', palm: 'in' }, right: { shape: 'S', at: { anchor: 'sternum', out: 0.05, up: 0.01, forward: 0.25 }, fingers: 'in', palm: 'in' } },
      { t: 0.19, left: { shape: 'S', at: { anchor: 'sternum', out: 0.03, up: -0.08, forward: 0.25 }, fingers: 'in', palm: 'in' }, right: { shape: 'S', at: { anchor: 'sternum', out: 0.01, up: 0.01, forward: 0.28 }, fingers: 'in', palm: 'in' } },
      { t: 0.19, left: { shape: 'S', at: { anchor: 'sternum', out: 0.03, up: -0.08, forward: 0.25 }, fingers: 'in', palm: 'in' }, right: { shape: 'S', at: { anchor: 'sternum', out: 0.05, up: 0.01, forward: 0.23 }, fingers: 'in', palm: 'in' }, hold: 0.14 },
    ],
  },
  BATHROOM: {
    gloss: 'T-hand shakes side-to-side cleanly in neutral space.',
    profile: { sign_type: 0, mask: 2, flexion: 5, location: 4, minor: 2, movement: 1, duration: 400 },
    phases: [
      { t: 0.24, right: { shape: 'T', at: { anchor: 'sternum', out: 0.16, up: 0.01, forward: 0.25 }, fingers: 'up', palm: 'forward' } },
      { t: 0.15, right: { shape: 'T', at: { anchor: 'sternum', out: 0.22, up: 0.01, forward: 0.25 }, fingers: 'up', palm: 'forward' } },
      { t: 0.15, right: { shape: 'T', at: { anchor: 'sternum', out: 0.15, up: 0.01, forward: 0.25 }, fingers: 'up', palm: 'forward' }, hold: 0.14 },
    ],
  },
  HOME: {
    gloss: 'Flat-O touches near the lower cheek, then moves to upper cheek (eat + sleep).',
    profile: { sign_type: 0, mask: 31, flexion: 2, location: 0, minor: 4, movement: 2, duration: 420 },
    phases: [
      { t: 0.25, right: { shape: 'FLAT_O', at: { anchor: 'chin', out: 0.10, up: 0.01, forward: 0.14 }, fingers: ['up', 'in'], palm: 'back' } },
      { t: 0.26, right: { shape: 'FLAT_O', at: { anchor: 'chin', out: 0.13, up: 0.06, forward: 0.11 }, fingers: 'up', palm: 'in' }, hold: 0.16 },
    ],
  },
  SCHOOL: {
    gloss: 'Flat dominant palm claps cleanly onto the upturned base palm.',
    profile: { sign_type: 3, mask: 30, flexion: 2, location: 3, minor: 1, movement: 1, duration: 410 },
    phases: [
      { t: 0.24, left: BASE_PALM, right: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.07, up: 0.02, forward: 0.25 }, fingers: ['forward', 'out'], palm: 'down' } },
      { t: 0.16, left: BASE_PALM, right: { shape: 'FLAT', touch: { part: 'palm', on: 'palm' }, fingers: ['forward', 'out'], palm: 'down' } },
      { t: 0.14, left: BASE_PALM, right: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.07, up: 0.01, forward: 0.25 }, fingers: ['forward', 'out'], palm: 'down' } },
      { t: 0.15, left: BASE_PALM, right: { shape: 'FLAT', touch: { part: 'palm', on: 'palm' }, fingers: ['forward', 'out'], palm: 'down' }, hold: 0.14 },
    ],
  },
  STORE: {
    gloss: 'Both flat-O hands point down and swing outward at the wrists.',
    profile: { sign_type: 2, mask: 31, flexion: 2, location: 4, minor: 1, movement: 2, duration: 410 },
    phases: [
      { t: 0.24, both: { shape: 'FLAT_O', at: { anchor: 'sternum', out: 0.14, up: -0.03, forward: 0.24 }, fingers: 'down', palm: 'back' } },
      { t: 0.18, both: { shape: 'FLAT_O', at: { anchor: 'sternum', out: 0.16, up: -0.04, forward: 0.30 }, fingers: ['down', 'forward'], palm: 'down' } },
      { t: 0.16, both: { shape: 'FLAT_O', at: { anchor: 'sternum', out: 0.14, up: -0.03, forward: 0.24 }, fingers: 'down', palm: 'back' }, hold: 0.14 },
    ],
  },
  BOOK: {
    gloss: 'Two flat palms start pressed together and open outward like a book.',
    profile: { sign_type: 2, mask: 30, flexion: 2, location: 4, minor: 1, movement: 2, duration: 410 },
    phases: [
      { t: 0.26, both: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.03, up: -0.05, forward: 0.26 }, fingers: 'forward', palm: 'in' } },
      { t: 0.26, both: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.10, up: -0.06, forward: 0.26 }, fingers: 'forward', palm: 'up' }, hold: 0.16 },
    ],
  },
  BUY: {
    gloss: 'Flat-O lifts off the open base palm and extends forward like paying.',
    profile: { sign_type: 4, mask: 31, flexion: 2, location: 3, minor: 1, movement: 2, duration: 410 },
    phases: [
      { t: 0.26, left: BASE_PALM, right: { shape: 'FLAT_O', touch: { part: 'back', on: 'palm' }, fingers: 'forward', palm: 'up' } },
      { t: 0.26, left: BASE_PALM, right: { shape: 'FLAT_O', at: { anchor: 'sternum', out: 0.10, up: -0.03, forward: 0.34 }, fingers: 'forward', palm: 'up' }, hold: 0.16 },
    ],
  },
  LIVE: {
    gloss: 'Both L-hands sweep upward along the front of the chest.',
    profile: { sign_type: 2, mask: 3, flexion: 0, location: 1, minor: 1, movement: 1, duration: 420 },
    phases: [
      { t: 0.26, both: { shape: 'L', at: { anchor: 'belly', out: 0.10, up: 0.02, forward: 0.18 }, fingers: 'in', palm: 'back' } },
      { t: 0.28, both: { shape: 'L', at: { anchor: 'sternum', out: 0.10, up: 0.04, forward: 0.18 }, fingers: 'in', palm: 'back' }, hold: 0.16 },
    ],
  },

  // --- Feelings, Health & Modals ---
  FINE: {
    gloss: 'Open five-hand touches thumb cleanly in front of the sternum.',
    profile: { sign_type: 0, mask: 31, flexion: 0, location: 1, minor: 1, movement: 1, duration: 390 },
    phases: [
      { face: 'pleasant', t: 0.24, right: { shape: '5', at: { anchor: 'sternum', out: 0.04, up: 0.01, forward: 0.23 }, fingers: 'up', palm: 'in' } },
      { face: 'pleasant', t: 0.18, right: { shape: '5', at: { anchor: 'sternum', out: 0.03, up: 0.01, forward: 0.18 }, fingers: 'up', palm: 'in' }, head: { nod: 4 }, hold: 0.18 },
    ],
  },
  TIRED: {
    gloss: 'Bent hands touch the chest and drop downward as posture relaxes.',
    profile: { sign_type: 2, mask: 30, flexion: 1, location: 1, minor: 1, movement: 2, duration: 430 },
    phases: [
      { face: 'concern', t: 0.26, both: { shape: 'BENT_B', at: { anchor: 'sternum', out: 0.10, up: 0.02, forward: 0.18 }, fingers: 'in', palm: 'back' } },
      { face: 'concern', t: 0.28, both: { shape: 'BENT_B', at: { anchor: 'sternum', out: 0.11, up: -0.07, forward: 0.19 }, fingers: 'down', palm: 'down' }, head: { nod: 6 }, hold: 0.18 },
    ],
  },
  SAD: {
    gloss: 'Both open five-hands draw gently downward in front of the face.',
    profile: { sign_type: 2, mask: 31, flexion: 0, location: 0, minor: 5, movement: 1, duration: 420 },
    phases: [
      { face: 'concern', t: 0.25, both: { shape: '5', at: { anchor: 'chin', out: 0.10, up: 0.05, forward: 0.18 }, fingers: 'up', palm: 'back' } },
      { face: 'concern', t: 0.28, both: { shape: '5', at: { anchor: 'chin', out: 0.10, up: -0.05, forward: 0.18 }, fingers: 'up', palm: 'back' }, head: { nod: 5 }, hold: 0.16 },
    ],
  },
  ANGRY: {
    gloss: 'Claw hand pulls sharply outward from the center chest with furrowed brows.',
    profile: { sign_type: 0, mask: 31, flexion: 3, location: 1, minor: 1, movement: 1, duration: 400 },
    phases: [
      { face: 'wh', t: 0.24, right: { shape: 'CLAW', at: { anchor: 'sternum', out: 0.04, up: 0.00, forward: 0.18 }, fingers: 'in', palm: 'back' } },
      { face: 'wh', t: 0.22, right: { shape: 'CLAW', at: { anchor: 'sternum', out: 0.12, up: 0.03, forward: 0.27 }, fingers: ['up', 'in'], palm: 'back' }, hold: 0.16 },
    ],
  },
  SICK: {
    gloss: 'Open-8 middle fingers rest cleanly in front of the forehead and stomach.',
    profile: { sign_type: 2, mask: 31, flexion: 1, location: 0, minor: 1, movement: 1, duration: 410 },
    phases: [
      { face: 'concern', t: 0.28, right: { shape: 'OPEN_8', at: { anchor: 'forehead', out: 0.06, up: -0.02, forward: 0.15 }, fingers: 'in', palm: 'back' }, left: { shape: 'OPEN_8', at: { anchor: 'belly', out: 0.05, up: 0.04, forward: 0.18 }, fingers: 'in', palm: 'back' }, head: { tilt: 3 }, hold: 0.22 },
    ],
  },
  LIKE: {
    gloss: 'Thumb and middle finger draw forward from the chest and pinch together.',
    profile: { sign_type: 0, mask: 9, flexion: 2, location: 1, minor: 1, movement: 1, duration: 400 },
    phases: [
      { face: 'pleasant', t: 0.24, right: { shape: 'OPEN_8', at: { anchor: 'sternum', out: 0.04, up: 0.01, forward: 0.18 }, fingers: 'in', palm: 'back' } },
      { face: 'pleasant', t: 0.26, right: { shape: '8', at: { anchor: 'sternum', out: 0.05, up: 0.01, forward: 0.27 }, fingers: 'in', palm: 'back' }, head: { nod: 3 }, hold: 0.16 },
    ],
  },
  NEED: {
    gloss: 'Hooked X-hand bends downward twice compactly in front of the center chest.',
    profile: { sign_type: 0, mask: 2, flexion: 1, location: 4, minor: 2, movement: 1, duration: 400 },
    phases: [
      { face: 'intense', t: 0.20, right: { shape: 'X', at: { anchor: 'sternum', out: 0.11, up: 0.01, forward: 0.22 }, fingers: 'forward', palm: 'down' } },
      { face: 'intense', t: 0.15, right: { shape: 'X', at: { anchor: 'sternum', out: 0.11, up: -0.04, forward: 0.22 }, fingers: 'down', palm: 'back' } },
      { face: 'intense', t: 0.15, right: { shape: 'X', at: { anchor: 'sternum', out: 0.11, up: 0.01, forward: 0.22 }, fingers: 'forward', palm: 'down' } },
      { face: 'intense', t: 0.15, right: { shape: 'X', at: { anchor: 'sternum', out: 0.11, up: -0.05, forward: 0.22 }, fingers: 'down', palm: 'back' }, head: { nod: 3 }, hold: 0.14 },
    ],
  },
  MUST: {
    gloss: 'Hooked X-hand starts high beside the shoulder and punches firmly downward once.',
    profile: { sign_type: 0, mask: 2, flexion: 1, location: 4, minor: 2, movement: 1, duration: 390 },
    phases: [
      { face: 'intense', t: 0.22, right: { shape: 'X', at: { anchor: 'sternum', out: 0.23, up: 0.11, forward: 0.25 }, fingers: 'forward', palm: 'down' } },
      { face: 'intense', t: 0.20, right: { shape: 'X', at: { anchor: 'sternum', out: 0.23, up: -0.14, forward: 0.29 }, fingers: 'down', palm: 'back' }, head: { nod: 6 }, hold: 0.16 },
    ],
  },
  CAN: {
    gloss: 'Both S-fists nod firmly downward together.',
    profile: { sign_type: 2, mask: 0, flexion: 4, location: 4, minor: 1, movement: 1, duration: 390 },
    phases: [
      { t: 0.24, both: { shape: 'S', at: { anchor: 'sternum', out: 0.13, up: 0.01, forward: 0.26 }, fingers: 'down', palm: 'down' } },
      { t: 0.20, both: { shape: 'S', at: { anchor: 'sternum', out: 0.13, up: -0.09, forward: 0.26 }, fingers: 'down', palm: 'back' }, head: { nod: 4 }, hold: 0.16 },
    ],
  },
  WILL: {
    gloss: 'Flat hand arcs forward from beside the cheek (future marker).',
    profile: { sign_type: 0, mask: 30, flexion: 2, location: 0, minor: 4, movement: 2, duration: 400 },
    phases: [
      { t: 0.25, right: { shape: 'FLAT', at: { anchor: 'chin', out: 0.14, up: 0.04, forward: 0.13 }, fingers: 'up', palm: 'in' } },
      { t: 0.26, right: { shape: 'FLAT', at: { anchor: 'chin', out: 0.15, up: 0.01, forward: 0.29 }, fingers: 'forward', palm: 'in' }, hold: 0.14 },
    ],
  },
  HAVE: {
    gloss: 'Both bent hands bring fingertips inward to the upper chest.',
    profile: { sign_type: 2, mask: 30, flexion: 1, location: 1, minor: 1, movement: 1, duration: 390 },
    phases: [
      { t: 0.24, both: { shape: 'BENT_B', at: { anchor: 'sternum', out: 0.14, up: 0.01, forward: 0.24 }, fingers: 'in', palm: 'back' } },
      { t: 0.22, both: { shape: 'BENT_B', at: { anchor: 'sternum', out: 0.09, up: 0.01, forward: 0.18 }, fingers: 'in', palm: 'back' }, hold: 0.16 },
    ],
  },
  NOT: {
    gloss: 'Thumb of A-hand flicks forward from beneath the chin with head shake.',
    profile: { sign_type: 0, mask: 1, flexion: 4, location: 0, minor: 6, movement: 1, duration: 390 },
    phases: [
      { face: 'negate', t: 0.23, right: { shape: 'A', at: { anchor: 'chin', out: 0.05, up: -0.04, forward: 0.14 }, fingers: ['up', 'forward'], palm: 'in' }, head: { turn: -6 } },
      { face: 'negate', t: 0.21, right: { shape: 'A', at: { anchor: 'chin', out: 0.07, up: -0.05, forward: 0.26 }, fingers: 'forward', palm: 'in' }, head: { turn: 6 }, hold: 0.16 },
    ],
  },

  // --- People, Pronouns, Space & Numbers ---
  MOTHER: {
    gloss: 'Open five-hand taps thumb cleanly at the chin.',
    profile: { sign_type: 0, mask: 31, flexion: 0, location: 0, minor: 6, movement: 1, duration: 400 },
    phases: [
      { t: 0.24, right: { shape: '5', at: { anchor: 'chin', out: 0.06, up: -0.01, forward: 0.17 }, fingers: 'up', palm: 'in' } },
      { t: 0.18, right: { shape: '5', at: { anchor: 'chin', out: 0.05, up: -0.01, forward: 0.13 }, fingers: 'up', palm: 'in' }, hold: 0.16 },
    ],
  },
  FATHER: {
    gloss: 'Open five-hand taps thumb cleanly at the forehead.',
    profile: { sign_type: 0, mask: 31, flexion: 0, location: 0, minor: 0, movement: 1, duration: 400 },
    phases: [
      { t: 0.24, right: { shape: '5', at: { anchor: 'forehead', out: 0.06, up: -0.01, forward: 0.18 }, fingers: 'up', palm: 'in' } },
      { t: 0.18, right: { shape: '5', at: { anchor: 'forehead', out: 0.05, up: -0.01, forward: 0.14 }, fingers: 'up', palm: 'in' }, hold: 0.16 },
    ],
  },
  FAMILY: {
    gloss: 'Both F-hands start touching in front and circle outward to meet pinky-side.',
    profile: { sign_type: 2, mask: 28, flexion: 0, location: 4, minor: 1, movement: 3, duration: 440 },
    phases: [
      { face: 'pleasant', t: 0.24, both: { shape: 'F', at: { anchor: 'sternum', out: 0.04, up: 0.01, forward: 0.24 }, fingers: 'up', palm: 'forward' } },
      { face: 'pleasant', t: 0.22, both: { shape: 'F', at: { anchor: 'sternum', out: 0.15, up: 0.01, forward: 0.28 }, fingers: 'up', palm: 'in' } },
      { face: 'pleasant', t: 0.22, both: { shape: 'F', at: { anchor: 'sternum', out: 0.05, up: 0.01, forward: 0.32 }, fingers: 'up', palm: 'back' }, hold: 0.14 },
    ],
  },
  SISTER: {
    gloss: 'L-hand starts beside the chin and drops down cleanly to rest above the base L-hand.',
    profile: { sign_type: 3, mask: 3, flexion: 0, location: 0, minor: 6, movement: 1, duration: 420 },
    phases: [
      { t: 0.24, left: { shape: 'L', at: { anchor: 'sternum', out: 0.04, up: -0.09, forward: 0.24 }, fingers: 'forward', palm: 'in' }, right: { shape: 'A', at: { anchor: 'chin', out: 0.08, up: -0.01, forward: 0.14 }, fingers: 'forward', palm: 'in' } },
      { t: 0.24, left: { shape: 'L', at: { anchor: 'sternum', out: 0.04, up: -0.09, forward: 0.24 }, fingers: 'forward', palm: 'in' }, right: { shape: 'L', at: { anchor: 'sternum', out: 0.05, up: -0.04, forward: 0.25 }, fingers: 'forward', palm: 'in' }, hold: 0.15 },
    ],
  },
  BROTHER: {
    gloss: 'L-hand starts beside the forehead and drops outward above the raised base L-hand.',
    profile: { sign_type: 3, mask: 3, flexion: 0, location: 0, minor: 0, movement: 1, duration: 420 },
    phases: [
      { t: 0.24, left: { shape: 'L', at: { anchor: 'sternum', out: 0.06, up: -0.03, forward: 0.28 }, fingers: 'forward', palm: 'in' }, right: { shape: 'A', at: { anchor: 'forehead', out: 0.11, up: 0.01, forward: 0.16 }, fingers: 'forward', palm: 'in' } },
      { t: 0.24, left: { shape: 'L', at: { anchor: 'sternum', out: 0.06, up: -0.03, forward: 0.28 }, fingers: 'forward', palm: 'in' }, right: { shape: 'L', at: { anchor: 'sternum', out: 0.09, up: 0.03, forward: 0.29 }, fingers: 'forward', palm: 'in' }, hold: 0.15 },
    ],
  },
  TEACHER: {
    gloss: 'Both flat-O hands move forward from the temples, then drop down as person marker.',
    profile: { sign_type: 2, mask: 31, flexion: 2, location: 0, minor: 1, movement: 1, duration: 450 },
    phases: [
      { t: 0.24, both: { shape: 'FLAT_O', at: { anchor: 'forehead', out: 0.14, up: -0.03, forward: 0.14 }, fingers: 'forward', palm: 'in' } },
      { t: 0.20, both: { shape: 'FLAT_O', at: { anchor: 'forehead', out: 0.14, up: -0.03, forward: 0.24 }, fingers: 'forward', palm: 'in' } },
      { t: 0.22, both: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.14, up: -0.08, forward: 0.24 }, fingers: 'forward', palm: 'in' }, hold: 0.14 },
    ],
  },
  WE: {
    gloss: 'Index finger touches dominant upper chest and arcs across to the opposite side.',
    profile: { sign_type: 0, mask: 2, flexion: 0, location: 1, minor: 0, movement: 2, duration: 410 },
    phases: [
      { t: 0.24, right: { shape: '1', at: { anchor: 'sternum', out: 0.09, up: 0.03, forward: 0.18 }, fingers: ['in', 'back'], palm: 'down' } },
      { t: 0.26, right: { shape: '1', at: { anchor: 'sternum', out: -0.05, up: 0.03, forward: 0.19 }, fingers: 'back', palm: 'in' }, hold: 0.14 },
    ],
  },
  THEY: {
    gloss: 'Index finger points to the side and sweeps outward for plural third-person.',
    profile: { sign_type: 0, mask: 2, flexion: 0, location: 4, minor: 2, movement: 2, duration: 400 },
    phases: [
      { t: 0.24, right: { shape: '1', at: { anchor: 'sternum', out: 0.10, up: -0.02, forward: 0.27 }, fingers: 'forward', palm: 'down' } },
      { t: 0.26, right: { shape: '1', at: { anchor: 'sternum', out: 0.24, up: -0.02, forward: 0.26 }, fingers: ['forward', 'out'], palm: 'down' }, hold: 0.14 },
    ],
  },
  HE: {
    gloss: 'Index finger points sharply sideways toward the third-person reference locus.',
    profile: { sign_type: 0, mask: 2, flexion: 0, location: 4, minor: 2, movement: 1, duration: 370 },
    phases: [
      { t: 0.24, right: { shape: '1', at: { anchor: 'sternum', out: 0.30, up: -0.01, forward: 0.18 }, fingers: 'out', palm: 'down' }, head: { turn: -9 }, hold: 0.18 },
    ],
  },
  COME: {
    gloss: 'Both index fingers point out and arc inward toward the chest.',
    profile: { sign_type: 2, mask: 2, flexion: 0, location: 4, minor: 1, movement: 2, duration: 400 },
    phases: [
      { t: 0.24, both: { shape: '1', at: { anchor: 'sternum', out: 0.12, up: -0.04, forward: 0.33 }, fingers: ['up', 'back'], palm: 'back' } },
      { t: 0.24, both: { shape: '1', at: { anchor: 'sternum', out: 0.10, up: 0.01, forward: 0.21 }, fingers: 'back', palm: 'back' }, hold: 0.14 },
    ],
  },
  HERE: {
    gloss: 'Both flat palms-up circle inward right in front of the signer.',
    profile: { sign_type: 2, mask: 30, flexion: 2, location: 4, minor: 1, movement: 3, duration: 410 },
    phases: [
      { t: 0.22, both: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.15, up: -0.07, forward: 0.25 }, fingers: 'forward', palm: 'up' } },
      { t: 0.19, both: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.09, up: -0.07, forward: 0.29 }, fingers: ['forward', 'in'], palm: 'up' } },
      { t: 0.19, both: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.15, up: -0.07, forward: 0.25 }, fingers: 'forward', palm: 'up' }, hold: 0.14 },
    ],
  },
  THERE: {
    gloss: 'Index finger sweeps high and forward toward a distant location.',
    profile: { sign_type: 0, mask: 2, flexion: 0, location: 4, minor: 2, movement: 2, duration: 380 },
    phases: [
      { t: 0.24, right: { shape: '1', at: { anchor: 'chin', out: 0.13, up: 0.04, forward: 0.35 }, fingers: ['forward', 'up'], palm: 'down' }, head: { turn: -2 }, hold: 0.18 },
    ],
  },
  REMEMBER: {
    gloss: 'A-hand thumb starts near forehead, then drops to touch the base thumb.',
    profile: { sign_type: 3, mask: 1, flexion: 4, location: 0, minor: 0, movement: 1, duration: 420 },
    phases: [
      { t: 0.24, left: { shape: 'A', at: { anchor: 'sternum', out: 0.03, up: -0.06, forward: 0.25 }, fingers: 'in', palm: 'down' }, right: { shape: 'A', at: { anchor: 'forehead', out: 0.08, up: -0.02, forward: 0.15 }, fingers: 'in', palm: 'back' } },
      { t: 0.26, left: { shape: 'A', at: { anchor: 'sternum', out: 0.03, up: -0.06, forward: 0.25 }, fingers: 'in', palm: 'down' }, right: { shape: 'A', touch: { part: 'thumbtip', on: 'thumbtip' }, fingers: 'in', palm: 'down' }, hold: 0.16 },
    ],
  },
  CALL: {
    gloss: 'Y-hand held beside the cheek and ear like a phone receiver.',
    profile: { sign_type: 0, mask: 17, flexion: 4, location: 0, minor: 4, movement: 1, duration: 390 },
    phases: [
      { t: 0.26, right: { shape: 'Y', at: { anchor: 'chin', out: 0.13, up: 0.04, forward: 0.12 }, fingers: ['up', 'back'], palm: 'in' }, hold: 0.20 },
    ],
  },
  LEAVE: {
    gloss: 'Open hands draw up and pull cleanly into flat-O shapes.',
    profile: { sign_type: 2, mask: 31, flexion: 2, location: 4, minor: 2, movement: 2, duration: 400 },
    phases: [
      { t: 0.24, both: { shape: '5', at: { anchor: 'sternum', out: 0.16, up: -0.06, forward: 0.28 }, fingers: 'forward', palm: 'down' } },
      { t: 0.24, both: { shape: 'FLAT_O', at: { anchor: 'sternum', out: 0.09, up: 0.01, forward: 0.22 }, fingers: 'up', palm: 'in' }, hold: 0.14 },
    ],
  },
  ONE: {
    gloss: 'Number one held upright low-right, palm inward.',
    profile: { sign_type: 0, mask: 2, flexion: 0, location: 4, minor: 0, movement: 0, duration: 350 },
    phases: [
      { t: 0.24, right: { shape: '1', at: { anchor: 'chin', out: 0.14, up: -0.10, forward: 0.22 }, fingers: 'up', palm: 'back' }, hold: 0.20 },
    ],
  },
  TWO: {
    gloss: 'Number two held upright beside the chin, palm inward.',
    profile: { sign_type: 0, mask: 6, flexion: 0, location: 4, minor: 0, movement: 0, duration: 350 },
    phases: [
      { t: 0.24, right: { shape: '2', at: { anchor: 'chin', out: 0.19, up: -0.05, forward: 0.25 }, fingers: 'up', palm: 'back' }, hold: 0.20 },
    ],
  },
  FOUR: {
    gloss: 'Number four held upright with four fingers together-spaced, thumb tucked, palm inward.',
    profile: { sign_type: 0, mask: 30, flexion: 0, location: 4, minor: 0, movement: 0, duration: 350 },
    phases: [
      { t: 0.24, right: { shape: '4', at: { anchor: 'chin', out: 0.12, up: 0.07, forward: 0.21 }, fingers: 'up', palm: 'back' }, hold: 0.20 },
    ],
  },
  FIVE: {
    gloss: 'Number five spreads all five digits wide higher and outward, palm forward.',
    profile: { sign_type: 0, mask: 31, flexion: 0, location: 4, minor: 0, movement: 0, duration: 360 },
    phases: [
      { t: 0.24, right: { shape: '5', at: { anchor: 'chin', out: 0.25, up: 0.04, forward: 0.28 }, fingers: 'up', palm: 'forward' }, hold: 0.20 },
    ],
  },

  // --- Distinct Possessives, Drinks, Meals, School & Modals (anti-duplication overrides) ---
  MY: {
    gloss: 'Open flat B-palm rests firmly against the center of the chest (possessive MY).',
    profile: { sign_type: 0, mask: 30, flexion: 0, location: 1, minor: 0, movement: 1, duration: 370 },
    phases: [
      { t: 0.20, right: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.04, up: 0.01, forward: 0.19 }, fingers: 'in', palm: 'back' } },
      { t: 0.16, right: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.01, up: 0.01, forward: 0.13 }, fingers: 'in', palm: 'back' }, hold: 0.18 },
    ],
  },
  YOUR: {
    gloss: 'Open flat B-palm pushes outward facing the addressee (possessive YOUR).',
    profile: { sign_type: 0, mask: 30, flexion: 0, location: 4, minor: 2, movement: 1, duration: 370 },
    phases: [
      { t: 0.20, right: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.06, up: 0.01, forward: 0.24 }, fingers: 'up', palm: 'forward' } },
      { t: 0.18, right: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.06, up: 0.02, forward: 0.35 }, fingers: 'up', palm: 'forward' }, hold: 0.18 },
    ],
  },
  OUR: {
    gloss: 'Curved C-hand arcs horizontally across the chest from dominant to opposite shoulder.',
    profile: { sign_type: 0, mask: 31, flexion: 3, location: 1, minor: 0, movement: 2, duration: 410 },
    phases: [
      { t: 0.22, right: { shape: 'C', at: { anchor: 'sternum', out: 0.13, up: 0.06, forward: 0.19 }, fingers: 'in', palm: 'back' } },
      { t: 0.24, right: { shape: 'C', at: { anchor: 'sternum', out: -0.09, up: 0.06, forward: 0.20 }, fingers: 'in', palm: 'back' }, hold: 0.16 },
    ],
  },
  OK: {
    gloss: 'F-handshape held upright in neutral space with a crisp outward pulse (distinct from YES/FINE).',
    profile: { sign_type: 0, mask: 28, flexion: 1, location: 4, minor: 0, movement: 1, duration: 370 },
    phases: [
      { face: 'pleasant', t: 0.22, right: { shape: 'F', at: { anchor: 'chin', out: 0.17, up: -0.03, forward: 0.24 }, fingers: 'up', palm: 'forward' } },
      { face: 'pleasant', t: 0.16, right: { shape: 'F', at: { anchor: 'chin', out: 0.18, up: -0.01, forward: 0.30 }, fingers: 'up', palm: 'forward' }, head: { nod: 3 }, hold: 0.18 },
    ],
  },
  GREAT: {
    gloss: 'Both open 5-hands push upward and outward energetically (distinct from GOOD).',
    profile: { sign_type: 2, mask: 31, flexion: 0, location: 4, minor: 1, movement: 2, duration: 420 },
    phases: [
      { face: 'pleasant', t: 0.20, both: { shape: '5', at: { anchor: 'sternum', out: 0.16, up: 0.02, forward: 0.23 }, fingers: 'up', palm: 'forward' } },
      { face: 'pleasant', t: 0.20, both: { shape: '5', at: { anchor: 'sternum', out: 0.25, up: 0.11, forward: 0.30 }, fingers: 'up', palm: 'forward' }, head: { nod: 4 }, hold: 0.16 },
    ],
  },
  LOOK: {
    gloss: 'V-hand angles downward-forward toward a target in front (distinct from SEE).',
    profile: { sign_type: 0, mask: 6, flexion: 0, location: 4, minor: 2, movement: 1, duration: 390 },
    phases: [
      { t: 0.22, right: { shape: 'V', at: { anchor: 'chin', out: 0.14, up: -0.02, forward: 0.22 }, fingers: ['forward', 'down'], palm: 'down' } },
      { t: 0.20, right: { shape: 'V', at: { anchor: 'sternum', out: 0.20, up: -0.07, forward: 0.33 }, fingers: ['forward', 'down'], palm: 'down' }, hold: 0.16 },
    ],
  },
  WATCH: {
    gloss: 'V-hand tracks slowly sideways across the visual field like watching a screen.',
    profile: { sign_type: 0, mask: 6, flexion: 0, location: 4, minor: 2, movement: 2, duration: 430 },
    phases: [
      { t: 0.22, right: { shape: 'V', at: { anchor: 'sternum', out: 0.01, up: 0.05, forward: 0.29 }, fingers: 'forward', palm: 'down' }, head: { turn: 4 } },
      { t: 0.26, right: { shape: 'V', at: { anchor: 'sternum', out: 0.21, up: 0.05, forward: 0.29 }, fingers: 'forward', palm: 'down' }, head: { turn: -5 }, hold: 0.16 },
    ],
  },
  MILK: {
    gloss: 'S-fist opens and squeezes shut twice in front of the chest (classic milking motion).',
    profile: { sign_type: 0, mask: 0, flexion: 4, location: 4, minor: 0, movement: 1, duration: 430 },
    phases: [
      { t: 0.20, right: { shape: '5', at: { anchor: 'sternum', out: 0.13, up: 0.01, forward: 0.25 }, fingers: 'forward', palm: 'in' } },
      { t: 0.14, right: { shape: 'S', at: { anchor: 'sternum', out: 0.13, up: -0.02, forward: 0.25 }, fingers: 'forward', palm: 'in' } },
      { t: 0.14, right: { shape: '5', at: { anchor: 'sternum', out: 0.13, up: 0.01, forward: 0.25 }, fingers: 'forward', palm: 'in' } },
      { t: 0.14, right: { shape: 'S', at: { anchor: 'sternum', out: 0.13, up: -0.02, forward: 0.25 }, fingers: 'forward', palm: 'in' }, hold: 0.14 },
    ],
  },
  TEA: {
    gloss: 'F-hand dips and swirls gently above an O-hand cup in front of the chest.',
    profile: { sign_type: 3, mask: 28, flexion: 1, location: 4, minor: 0, movement: 3, duration: 440 },
    phases: [
      { t: 0.22, left: { shape: 'O', at: { anchor: 'sternum', out: 0.05, up: -0.06, forward: 0.25 }, fingers: 'in', palm: 'in' }, right: { shape: 'F', at: { anchor: 'sternum', out: 0.08, up: 0.04, forward: 0.25 }, fingers: 'down', palm: 'in' } },
      { t: 0.16, left: { shape: 'O', at: { anchor: 'sternum', out: 0.05, up: -0.06, forward: 0.25 }, fingers: 'in', palm: 'in' }, right: { shape: 'F', at: { anchor: 'sternum', out: 0.03, up: 0.02, forward: 0.28 }, fingers: 'down', palm: 'in' } },
      { t: 0.16, left: { shape: 'O', at: { anchor: 'sternum', out: 0.05, up: -0.06, forward: 0.25 }, fingers: 'in', palm: 'in' }, right: { shape: 'F', at: { anchor: 'sternum', out: 0.09, up: 0.04, forward: 0.22 }, fingers: 'down', palm: 'in' }, hold: 0.14 },
    ],
  },
  PAY: {
    gloss: 'Index finger rests on flat non-dominant palm and flicks decisively forward.',
    profile: { sign_type: 3, mask: 2, flexion: 0, location: 3, minor: 1, movement: 2, duration: 400 },
    phases: [
      { t: 0.22, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.03, up: -0.08, forward: 0.24 }, fingers: 'forward', palm: 'up' }, right: { shape: '1', touch: { part: 'indextip', on: 'palm' }, fingers: 'forward', palm: 'down' } },
      { t: 0.20, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.03, up: -0.08, forward: 0.24 }, fingers: 'forward', palm: 'up' }, right: { shape: '1', at: { anchor: 'sternum', out: 0.11, up: -0.03, forward: 0.35 }, fingers: 'forward', palm: 'down' }, hold: 0.14 },
    ],
  },
  STUDENT: {
    gloss: 'Compound LEARN (flat-O lifted from palm to forehead) plus person marker down torso sides.',
    profile: { sign_type: 3, mask: 31, flexion: 2, location: 0, minor: 1, movement: 1, duration: 470 },
    phases: [
      { t: 0.18, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.04, up: -0.07, forward: 0.25 }, fingers: 'forward', palm: 'up' }, right: { shape: 'FLAT_O', at: { anchor: 'sternum', out: 0.06, up: -0.02, forward: 0.25 }, fingers: 'down', palm: 'down' } },
      { t: 0.18, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.04, up: -0.07, forward: 0.25 }, fingers: 'forward', palm: 'up' }, right: { shape: 'FLAT_O', at: { anchor: 'forehead', out: 0.09, up: -0.02, forward: 0.16 }, fingers: 'in', palm: 'back' } },
      { t: 0.18, both: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.15, up: 0.02, forward: 0.24 }, fingers: 'forward', palm: 'in' } },
      { t: 0.18, both: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.15, up: -0.14, forward: 0.24 }, fingers: 'forward', palm: 'in' }, hold: 0.14 },
    ],
  },
  CLASS: {
    gloss: 'Both C-hands sweep around a horizontal circle from thumbs-near to pinkies-meeting.',
    profile: { sign_type: 2, mask: 31, flexion: 3, location: 4, minor: 1, movement: 3, duration: 430 },
    phases: [
      { t: 0.22, both: { shape: 'C', at: { anchor: 'sternum', out: 0.07, up: -0.01, forward: 0.21 }, fingers: 'forward', palm: 'in' } },
      { t: 0.20, both: { shape: 'C', at: { anchor: 'sternum', out: 0.18, up: -0.01, forward: 0.28 }, fingers: 'forward', palm: 'in' } },
      { t: 0.20, both: { shape: 'C', at: { anchor: 'sternum', out: 0.06, up: -0.01, forward: 0.34 }, fingers: 'in', palm: 'back' }, hold: 0.14 },
    ],
  },
  NEVER: {
    gloss: 'Flat B-hand sweeps decisively down and outward in an emphatic curved S-arc with head shake.',
    profile: { sign_type: 0, mask: 30, flexion: 0, location: 4, minor: 2, movement: 2, duration: 430 },
    phases: [
      { face: 'negate', t: 0.18, right: { shape: 'FLAT', at: { anchor: 'chin', out: 0.04, up: 0.02, forward: 0.22 }, fingers: 'in', palm: 'back' }, head: { turn: 6 } },
      { face: 'negate', t: 0.18, right: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.19, up: -0.01, forward: 0.29 }, fingers: 'forward', palm: 'down' }, head: { turn: -6 } },
      { face: 'negate', t: 0.18, right: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.27, up: -0.12, forward: 0.33 }, fingers: ['forward', 'down'], palm: 'down' }, head: { turn: 5 }, hold: 0.14 },
    ],
  },
  SHOULD: {
    gloss: 'Hooked X-hand arcs softly forward and downward twice across neutral chest space.',
    profile: { sign_type: 0, mask: 2, flexion: 1, location: 4, minor: 2, movement: 2, duration: 420 },
    phases: [
      { t: 0.20, right: { shape: 'X', at: { anchor: 'sternum', out: 0.03, up: 0.05, forward: 0.21 }, fingers: 'forward', palm: 'down' } },
      { t: 0.16, right: { shape: 'X', at: { anchor: 'sternum', out: 0.04, up: -0.09, forward: 0.33 }, fingers: 'down', palm: 'back' } },
      { t: 0.15, right: { shape: 'X', at: { anchor: 'sternum', out: 0.03, up: 0.03, forward: 0.23 }, fingers: 'forward', palm: 'down' } },
      { t: 0.16, right: { shape: 'X', at: { anchor: 'sternum', out: 0.04, up: -0.10, forward: 0.34 }, fingers: 'down', palm: 'back' }, hold: 0.14 },
    ],
  },
  BREAKFAST: {
    gloss: 'Initialized ASL BREAKFAST: EAT tap near mouth transitioning into upright B-hand.',
    profile: { sign_type: 0, mask: 30, flexion: 1, location: 0, minor: 5, movement: 2, duration: 450 },
    phases: [
      { t: 0.20, right: { shape: 'FLAT_O', at: { anchor: 'mouth', out: 0.04, up: -0.01, forward: 0.15 }, fingers: ['up', 'back'], palm: 'back' } },
      { t: 0.22, right: { shape: 'B', at: { anchor: 'forehead', out: 0.10, up: 0.01, forward: 0.21 }, fingers: 'up', palm: 'forward' }, hold: 0.18 },
    ],
  },
  LUNCH: {
    gloss: 'Initialized ASL LUNCH: EAT tap near mouth transitioning into upright L-hand.',
    profile: { sign_type: 0, mask: 3, flexion: 1, location: 0, minor: 5, movement: 2, duration: 450 },
    phases: [
      { t: 0.20, right: { shape: 'FLAT_O', at: { anchor: 'mouth', out: 0.04, up: -0.01, forward: 0.15 }, fingers: ['up', 'back'], palm: 'back' } },
      { t: 0.22, right: { shape: 'L', at: { anchor: 'chin', out: 0.25, up: -0.02, forward: 0.30 }, fingers: 'up', palm: 'forward' }, hold: 0.18 },
    ],
  },
  DINNER: {
    gloss: 'Initialized ASL DINNER: EAT tap near mouth transitioning into upright D-hand.',
    profile: { sign_type: 0, mask: 2, flexion: 1, location: 0, minor: 5, movement: 2, duration: 450 },
    phases: [
      { t: 0.20, right: { shape: 'FLAT_O', at: { anchor: 'mouth', out: 0.04, up: -0.01, forward: 0.15 }, fingers: ['up', 'back'], palm: 'back' } },
      { t: 0.22, right: { shape: 'D', at: { anchor: 'sternum', out: 0.07, up: -0.02, forward: 0.32 }, fingers: 'up', palm: 'forward' }, hold: 0.18 },
    ],
  },

  // --- Everyday High-Frequency Verbs, Places & Daily Concepts ---
  FORGET: {
    gloss: 'Open flat palm sweeps across the forehead outward while closing into an A-fist.',
    profile: { sign_type: 0, mask: 30, flexion: 4, location: 0, minor: 0, movement: 2, duration: 430 },
    phases: [
      { t: 0.22, right: { shape: 'FLAT', at: { anchor: 'forehead', out: 0.01, up: -0.04, forward: 0.14 }, fingers: 'in', palm: 'back' } },
      { t: 0.24, right: { shape: 'A', at: { anchor: 'forehead', out: 0.23, up: -0.05, forward: 0.24 }, fingers: 'up', palm: 'forward' }, head: { turn: -4 }, hold: 0.16 },
    ],
  },
  FEEL: {
    gloss: 'Open-8 middle finger brushes upward twice lightly over the center chest.',
    profile: { sign_type: 0, mask: 4, flexion: 1, location: 1, minor: 0, movement: 1, duration: 420 },
    phases: [
      { t: 0.20, right: { shape: 'OPEN_8', at: { anchor: 'sternum', out: 0.03, up: -0.06, forward: 0.16 }, fingers: 'in', palm: 'back' } },
      { t: 0.16, right: { shape: 'OPEN_8', at: { anchor: 'sternum', out: 0.03, up: 0.04, forward: 0.17 }, fingers: ['in', 'up'], palm: 'back' } },
      { t: 0.14, right: { shape: 'OPEN_8', at: { anchor: 'sternum', out: 0.03, up: -0.05, forward: 0.16 }, fingers: 'in', palm: 'back' } },
      { t: 0.16, right: { shape: 'OPEN_8', at: { anchor: 'sternum', out: 0.03, up: 0.05, forward: 0.17 }, fingers: ['in', 'up'], palm: 'back' }, hold: 0.14 },
    ],
  },
  WITH: {
    gloss: 'Both A-fists move together cleanly in front of the chest until knuckles meet.',
    profile: { sign_type: 2, mask: 0, flexion: 4, location: 4, minor: 1, movement: 1, duration: 390 },
    phases: [
      { t: 0.20, both: { shape: 'A', at: { anchor: 'sternum', out: 0.13, up: -0.04, forward: 0.26 }, fingers: 'forward', palm: 'in' } },
      { t: 0.20, both: { shape: 'A', at: { anchor: 'sternum', out: 0.05, up: -0.04, forward: 0.26 }, fingers: 'forward', palm: 'in' }, hold: 0.18 },
    ],
  },
  MISS: {
    gloss: 'Curved C-hand pulls inward near the chin and closes softly into an S-fist (miss / regret).',
    profile: { sign_type: 0, mask: 31, flexion: 4, location: 0, minor: 6, movement: 1, duration: 420 },
    phases: [
      { face: 'concern', t: 0.22, right: { shape: 'C', at: { anchor: 'chin', out: 0.10, up: -0.02, forward: 0.22 }, fingers: 'in', palm: 'in' } },
      { face: 'concern', t: 0.22, right: { shape: 'S', at: { anchor: 'chin', out: 0.06, up: -0.03, forward: 0.14 }, fingers: 'in', palm: 'back' }, head: { tilt: 4 }, hold: 0.16 },
    ],
  },
  ASK: {
    gloss: 'Upright index finger draws a forward curve and hooks into an X-hand toward the addressee.',
    profile: { sign_type: 0, mask: 2, flexion: 1, location: 4, minor: 2, movement: 2, duration: 400 },
    phases: [
      { t: 0.20, right: { shape: '1', at: { anchor: 'chin', out: 0.10, up: -0.04, forward: 0.21 }, fingers: 'up', palm: 'forward' } },
      { t: 0.22, right: { shape: 'X', at: { anchor: 'sternum', out: 0.10, up: 0.03, forward: 0.34 }, fingers: 'forward', palm: 'down' }, hold: 0.16 },
    ],
  },
  TRY: {
    gloss: 'Both T-fists push steadily forward and slightly downward with focused effort.',
    profile: { sign_type: 2, mask: 1, flexion: 4, location: 4, minor: 1, movement: 2, duration: 410 },
    phases: [
      { face: 'intense', t: 0.22, both: { shape: 'T', at: { anchor: 'sternum', out: 0.11, up: 0.02, forward: 0.20 }, fingers: 'forward', palm: 'in' } },
      { face: 'intense', t: 0.22, both: { shape: 'T', at: { anchor: 'sternum', out: 0.11, up: -0.05, forward: 0.33 }, fingers: 'forward', palm: 'in' }, hold: 0.16 },
    ],
  },
  START: {
    gloss: 'Index finger meets the flat non-dominant hand and twists upward like turning a key.',
    profile: { sign_type: 3, mask: 2, flexion: 0, location: 3, minor: 1, movement: 2, duration: 410 },
    phases: [
      { t: 0.22, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.03, up: -0.04, forward: 0.25 }, fingers: 'forward', palm: 'in' }, right: { shape: '1', at: { anchor: 'sternum', out: 0.07, up: -0.04, forward: 0.25 }, fingers: 'in', palm: 'down' } },
      { t: 0.22, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.03, up: -0.04, forward: 0.25 }, fingers: 'forward', palm: 'in' }, right: { shape: '1', at: { anchor: 'sternum', out: 0.07, up: -0.04, forward: 0.25 }, fingers: 'in', palm: 'back' }, hold: 0.16 },
    ],
  },
  PLAY: {
    gloss: 'Both Y-hands twist playfully outward and inward beside the torso.',
    profile: { sign_type: 2, mask: 17, flexion: 4, location: 4, minor: 1, movement: 3, duration: 430 },
    phases: [
      { face: 'pleasant', t: 0.20, both: { shape: 'Y', at: { anchor: 'sternum', out: 0.17, up: -0.02, forward: 0.27 }, fingers: 'forward', palm: 'in' } },
      { face: 'pleasant', t: 0.15, both: { shape: 'Y', at: { anchor: 'sternum', out: 0.21, up: 0.02, forward: 0.29 }, fingers: ['up', 'out'], palm: 'forward' } },
      { face: 'pleasant', t: 0.15, both: { shape: 'Y', at: { anchor: 'sternum', out: 0.16, up: -0.02, forward: 0.26 }, fingers: 'forward', palm: 'in' } },
      { face: 'pleasant', t: 0.15, both: { shape: 'Y', at: { anchor: 'sternum', out: 0.21, up: 0.02, forward: 0.29 }, fingers: ['up', 'out'], palm: 'forward' }, hold: 0.14 },
    ],
  },
  OPEN: {
    gloss: 'Both flat hands start together forward and swing smoothly open like double doors.',
    profile: { sign_type: 2, mask: 30, flexion: 0, location: 4, minor: 1, movement: 2, duration: 410 },
    phases: [
      { t: 0.22, both: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.05, up: -0.02, forward: 0.30 }, fingers: 'up', palm: 'forward' } },
      { t: 0.24, both: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.23, up: -0.02, forward: 0.25 }, fingers: 'up', palm: 'in' }, hold: 0.16 },
    ],
  },
  CLOSE: {
    gloss: 'Both flat hands start wide apart and swing smoothly inward to meet like closing doors.',
    profile: { sign_type: 2, mask: 30, flexion: 0, location: 4, minor: 1, movement: 2, duration: 410 },
    phases: [
      { t: 0.22, both: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.23, up: -0.02, forward: 0.25 }, fingers: 'up', palm: 'in' } },
      { t: 0.24, both: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.05, up: -0.02, forward: 0.30 }, fingers: 'up', palm: 'forward' }, hold: 0.16 },
    ],
  },
  GIVE: {
    gloss: 'Both flat-O hands arc forward from the chest toward the addressee.',
    profile: { sign_type: 2, mask: 31, flexion: 2, location: 4, minor: 2, movement: 2, duration: 410 },
    phases: [
      { t: 0.22, both: { shape: 'FLAT_O', at: { anchor: 'sternum', out: 0.10, up: -0.04, forward: 0.20 }, fingers: 'forward', palm: 'in' } },
      { t: 0.22, both: { shape: 'FLAT_O', at: { anchor: 'sternum', out: 0.11, up: 0.01, forward: 0.35 }, fingers: 'forward', palm: 'up' }, hold: 0.16 },
    ],
  },
  TAKE: {
    gloss: 'Open 5-hand reaches forward, closes into an S-fist, and pulls back toward the chest.',
    profile: { sign_type: 0, mask: 31, flexion: 4, location: 4, minor: 2, movement: 2, duration: 410 },
    phases: [
      { t: 0.22, right: { shape: '5', at: { anchor: 'sternum', out: 0.14, up: 0.01, forward: 0.36 }, fingers: 'forward', palm: 'down' } },
      { t: 0.22, right: { shape: 'S', at: { anchor: 'sternum', out: 0.12, up: -0.04, forward: 0.21 }, fingers: 'up', palm: 'back' }, hold: 0.16 },
    ],
  },
  MAKE: {
    gloss: 'Both S-fists stack vertically and twist against each other twice.',
    profile: { sign_type: 2, mask: 0, flexion: 4, location: 4, minor: 1, movement: 3, duration: 420 },
    phases: [
      { t: 0.20, left: { shape: 'S', at: { anchor: 'sternum', out: 0.04, up: -0.09, forward: 0.26 }, fingers: 'in', palm: 'in' }, right: { shape: 'S', at: { anchor: 'sternum', out: 0.05, up: -0.01, forward: 0.26 }, fingers: 'in', palm: 'in' } },
      { t: 0.15, left: { shape: 'S', at: { anchor: 'sternum', out: 0.04, up: -0.09, forward: 0.26 }, fingers: 'forward', palm: 'down' }, right: { shape: 'S', at: { anchor: 'sternum', out: 0.06, up: -0.01, forward: 0.26 }, fingers: 'forward', palm: 'back' } },
      { t: 0.16, left: { shape: 'S', at: { anchor: 'sternum', out: 0.04, up: -0.09, forward: 0.26 }, fingers: 'in', palm: 'in' }, right: { shape: 'S', at: { anchor: 'sternum', out: 0.05, up: -0.01, forward: 0.26 }, fingers: 'in', palm: 'in' }, hold: 0.14 },
    ],
  },
  SLEEP: {
    gloss: 'Open 5-hand slides downward over the face closing into flat-O as the head tilts gently.',
    profile: { sign_type: 0, mask: 31, flexion: 2, location: 0, minor: 1, movement: 1, duration: 430 },
    phases: [
      { t: 0.22, right: { shape: '5', at: { anchor: 'forehead', out: 0.04, up: -0.02, forward: 0.14 }, fingers: 'up', palm: 'back' } },
      { t: 0.26, right: { shape: 'FLAT_O', at: { anchor: 'chin', out: 0.03, up: -0.05, forward: 0.15 }, fingers: 'up', palm: 'back' }, head: { nod: 5, tilt: 4 }, hold: 0.18 },
    ],
  },
  MONEY: {
    gloss: 'Flat-O hand taps firmly twice onto the upturned non-dominant flat palm.',
    profile: { sign_type: 3, mask: 31, flexion: 2, location: 3, minor: 1, movement: 1, duration: 410 },
    phases: [
      { t: 0.20, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.03, up: -0.09, forward: 0.26 }, fingers: 'forward', palm: 'up' }, right: { shape: 'FLAT_O', at: { anchor: 'sternum', out: 0.08, up: 0.05, forward: 0.25 }, fingers: 'in', palm: 'up' } },
      { t: 0.14, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.03, up: -0.08, forward: 0.26 }, fingers: 'forward', palm: 'up' }, right: { shape: 'FLAT_O', touch: { part: 'back', on: 'palm' }, fingers: 'forward', palm: 'up' } },
      { t: 0.14, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.03, up: -0.09, forward: 0.26 }, fingers: 'forward', palm: 'up' }, right: { shape: 'FLAT_O', at: { anchor: 'sternum', out: 0.08, up: 0.05, forward: 0.25 }, fingers: 'in', palm: 'up' } },
      { t: 0.14, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.03, up: -0.08, forward: 0.26 }, fingers: 'forward', palm: 'up' }, right: { shape: 'FLAT_O', touch: { part: 'back', on: 'palm' }, fingers: 'forward', palm: 'up' }, hold: 0.14 },
    ],
  },
  BANK: {
    gloss: 'Initialized B-hand rests behind the base flat hand and pulses upward-outward twice (distinct from MONEY).',
    profile: { sign_type: 3, mask: 30, flexion: 0, location: 3, minor: 1, movement: 2, duration: 430 },
    phases: [
      { t: 0.22, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.03, up: -0.05, forward: 0.29 }, fingers: 'in', palm: 'back' }, right: { shape: 'B', at: { anchor: 'sternum', out: 0.14, up: 0.03, forward: 0.22 }, fingers: 'up', palm: 'forward' } },
      { t: 0.18, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.03, up: -0.05, forward: 0.29 }, fingers: 'in', palm: 'back' }, right: { shape: 'B', at: { anchor: 'sternum', out: 0.08, up: -0.01, forward: 0.24 }, fingers: 'up', palm: 'forward' } },
      { t: 0.18, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.03, up: -0.05, forward: 0.29 }, fingers: 'in', palm: 'back' }, right: { shape: 'B', at: { anchor: 'sternum', out: 0.17, up: 0.05, forward: 0.21 }, fingers: 'up', palm: 'forward' }, hold: 0.16 },
    ],
  },
  DOCTOR: {
    gloss: 'D-hand taps gently twice on the inside of the non-dominant wrist like checking a pulse.',
    profile: { sign_type: 3, mask: 2, flexion: 1, location: 2, minor: 1, movement: 1, duration: 420 },
    phases: [
      { t: 0.20, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.02, up: -0.07, forward: 0.26 }, fingers: 'in', palm: 'up' }, right: { shape: 'D', at: { anchor: 'sternum', out: 0.00, up: 0.02, forward: 0.26 }, fingers: 'down', palm: 'in' } },
      { t: 0.14, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.02, up: -0.07, forward: 0.26 }, fingers: 'in', palm: 'up' }, right: { shape: 'D', touch: { part: 'indextip', on: 'wrist' }, fingers: 'down', palm: 'in' } },
      { t: 0.14, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.02, up: -0.07, forward: 0.26 }, fingers: 'in', palm: 'up' }, right: { shape: 'D', at: { anchor: 'sternum', out: 0.00, up: 0.02, forward: 0.26 }, fingers: 'down', palm: 'in' } },
      { t: 0.14, left: { shape: 'FLAT', at: { anchor: 'sternum', out: 0.02, up: -0.07, forward: 0.26 }, fingers: 'in', palm: 'up' }, right: { shape: 'D', touch: { part: 'indextip', on: 'wrist' }, fingers: 'down', palm: 'in' }, hold: 0.14 },
    ],
  },
  HOSPITAL: {
    gloss: 'H-hand draws a clean small cross on the upper non-dominant arm.',
    profile: { sign_type: 0, mask: 6, flexion: 0, location: 2, minor: 0, movement: 2, duration: 440 },
    phases: [
      { t: 0.20, right: { shape: 'H', at: { anchor: 'sternum', out: -0.15, up: 0.06, forward: 0.20 }, fingers: 'in', palm: 'back' } },
      { t: 0.16, right: { shape: 'H', at: { anchor: 'sternum', out: -0.15, up: -0.06, forward: 0.20 }, fingers: 'in', palm: 'back' } },
      { t: 0.15, right: { shape: 'H', at: { anchor: 'sternum', out: -0.20, up: 0.00, forward: 0.22 }, fingers: 'in', palm: 'back' } },
      { t: 0.16, right: { shape: 'H', at: { anchor: 'sternum', out: -0.10, up: 0.00, forward: 0.21 }, fingers: 'in', palm: 'back' }, hold: 0.14 },
    ],
  },
  CAR: {
    gloss: 'Both S-fists steer an imaginary wheel smoothly up and down in neutral space.',
    profile: { sign_type: 2, mask: 0, flexion: 4, location: 4, minor: 1, movement: 3, duration: 430 },
    phases: [
      { t: 0.20, left: { shape: 'S', at: { anchor: 'sternum', out: 0.16, up: 0.04, forward: 0.29 }, fingers: 'forward', palm: 'in' }, right: { shape: 'S', at: { anchor: 'sternum', out: 0.16, up: -0.07, forward: 0.29 }, fingers: 'forward', palm: 'in' } },
      { t: 0.16, left: { shape: 'S', at: { anchor: 'sternum', out: 0.16, up: -0.07, forward: 0.29 }, fingers: 'forward', palm: 'in' }, right: { shape: 'S', at: { anchor: 'sternum', out: 0.16, up: 0.04, forward: 0.29 }, fingers: 'forward', palm: 'in' } },
      { t: 0.16, left: { shape: 'S', at: { anchor: 'sternum', out: 0.16, up: 0.04, forward: 0.29 }, fingers: 'forward', palm: 'in' }, right: { shape: 'S', at: { anchor: 'sternum', out: 0.16, up: -0.07, forward: 0.29 }, fingers: 'forward', palm: 'in' }, hold: 0.14 },
    ],
  },
  BUS: {
    gloss: 'Both B-hands start close together and draw outward to trace the long body of a bus.',
    profile: { sign_type: 2, mask: 30, flexion: 0, location: 4, minor: 1, movement: 2, duration: 420 },
    phases: [
      { t: 0.22, both: { shape: 'B', at: { anchor: 'sternum', out: 0.06, up: -0.03, forward: 0.29 }, fingers: 'up', palm: 'in' } },
      { t: 0.24, right: { shape: 'B', at: { anchor: 'sternum', out: 0.26, up: -0.03, forward: 0.29 }, fingers: 'up', palm: 'in' }, left: { shape: 'B', at: { anchor: 'sternum', out: 0.06, up: -0.03, forward: 0.29 }, fingers: 'up', palm: 'in' }, hold: 0.16 },
    ],
  },
});

export const EVERYDAY_EXTRA_ALIASES = Object.freeze({
  BYE: 'GOODBYE',
  MOM: 'MOTHER',
  MAMA: 'MOTHER',
  DAD: 'FATHER',
  PAPA: 'FATHER',
  PARENTS: 'FAMILY',
  SIS: 'SISTER',
  BRO: 'BROTHER',
  US: 'WE',
  THEM: 'THEY',
  THEIR: 'THEY',
  SHE: 'HE',
  HER: 'HE',
  HIM: 'HE',
  HIS: 'HE',
  THAT: 'THERE',
  THIS: 'HERE',
  MEAL: 'FOOD',
  RESTROOM: 'BATHROOM',
  TOILET: 'BATHROOM',
  WASHROOM: 'BATHROOM',
  SHOP: 'STORE',
  MARKET: 'STORE',
  HOUSE: 'HOME',
  TALK: 'SPEAK',
  CHAT: 'SPEAK',
  TELL: 'SAY',
  PHONE: 'CALL',
  SIGNING: 'SIGN',
  ASL: 'SIGN',
  TONIGHT: 'NIGHT',
  SOON: 'LATER',
  QUICK: 'FAST',
  QUICKLY: 'FAST',
  SLOWLY: 'SLOW',
  SLEEPY: 'TIRED',
  EXHAUSTED: 'TIRED',
  UPSET: 'SAD',
  MAD: 'ANGRY',
  ILL: 'SICK',
  OKAY: 'FINE',
  WELL: 'GOOD',
  DONT: 'NOT',
  CANNOT: 'NOT',
  CANT: 'NOT',
  HAVE_TO: 'MUST',
  COULD: 'CAN',
  WOULD: 'WILL',
  GONNA: 'WILL',
});

function buildExtraClip(name, entry, opts = {}) {
  const timing = { ...DEFAULT_SIGN_TIMING, ...opts };
  const rate = timing.rate > 0 ? timing.rate : 1;
  const base = opts.base ?? restingPose();
  const lead = opts.lead !== false;
  const tl = new SignTimeline({ base, open: lead ? base : neutralPose(base) });
  const dominant = opts.dominant === 'Left' ? 'Left' : 'Right';
  entry.phases.forEach((phase, i) => {
    const seconds = ((phase.t ?? 0.3) + (i === 0 && lead ? timing.leadSeconds : 0)) / rate;
    const shaped = dominant === 'Left' ? mirrorPhase(phase) : phase;
    tl.to(posePhase(shaped, base), seconds, { ease: phase.ease ?? (i === 0 ? 'out' : 'smooth') });
    if (phase.hold) tl.hold(phase.hold / rate);
  });
  if (opts.settle !== false) tl.settle(timing.tailSeconds / rate);
  return tl.build({
    name: opts.name ?? `sign-${name.toLowerCase()}`,
    seed: `sign:${name}:${rate}:${lead}:${opts.settle !== false}:${dominant}`,
  });
}

export function createExtendedSignLookup(opts = {}) {
  const baseLookup = signLookup(opts);
  const extraCache = new Map();
  return (word, position = {}) => {
    const raw = String(word || '').toUpperCase().replace(/[^A-Z0-9_]/g, '');
    const aliasTarget = EVERYDAY_EXTRA_ALIASES[raw] || null;
    const mapped = EVERYDAY_EXTRA_SIGNS[raw]
      ? raw
      : aliasTarget && EVERYDAY_EXTRA_SIGNS[aliasTarget]
        ? aliasTarget
        : null;
    if (mapped) {
      const lead = position.first !== false;
      const settle = position.last !== false;
      const key = `${mapped}|${lead}|${settle}|${opts.dominant ?? 'Right'}`;
      if (!extraCache.has(key)) {
        extraCache.set(key, buildExtraClip(mapped, EVERYDAY_EXTRA_SIGNS[mapped], { ...opts, lead, settle }));
      }
      return extraCache.get(key);
    }
    if (aliasTarget) {
      return baseLookup(aliasTarget.toLowerCase(), position);
    }
    return baseLookup(word, position);
  };
}

export const EXTENDED_SIGNABLE_SET = new Set([
  ...SIGNABLE_WORDS.map((w) => w.toUpperCase()),
  ...Object.keys(EVERYDAY_EXTRA_SIGNS),
  ...Object.keys(EVERYDAY_EXTRA_ALIASES),
  'WHERE', 'APPLE', 'THANK_YOU', 'IX-1', 'IX-2',
]);

export const EXTRA_SIGN_NOTE_PROFILES = Object.freeze(
  Object.fromEntries(
    Object.entries(EVERYDAY_EXTRA_SIGNS).map(([gloss, def], idx) => [
      gloss,
      {
        gloss,
        english: gloss.charAt(0) + gloss.slice(1).toLowerCase(),
        code: `EXT_${String(idx + 1).padStart(3, '0')}`,
        sign_type: def.profile.sign_type,
        mask: def.profile.mask,
        flexion: def.profile.flexion,
        location: def.profile.location,
        minor: def.profile.minor,
        movement: def.profile.movement,
        velocity: 78,
        attack_pct: 32,
        hold_pct: 28,
        peakCC11: 108,
        duration: def.profile.duration ?? 410,
      },
    ])
  )
);
