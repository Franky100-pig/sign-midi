// SignMIDI Live Sequence Shorthand Parser & Compiler
// Compiles human-readable sign & phoneme symbol strings directly into validated
// SignMIDI (.smid / .smid.json) multi-note scores, raising clear SyntaxErrors
// whenever any token cannot be compiled into a valid 3D signing action.

import { encodeSMID } from './core.js';
import { WORD_PROFILES } from './examples_catalog.js';

export class SequenceSyntaxError extends Error {
  constructor(message, token = null, stepIndex = null) {
    super(message);
    this.name = 'SyntaxError';
    this.token = token;
    this.stepIndex = stepIndex;
  }
}

// Additional built-in @three-ws/sign-language signs beyond the 24 curated cards
const EXTRA_SIGN_PROFILES = {
  HAPPY: {
    gloss: 'HAPPY', english: 'Happy / Glad', code: 'H_01_022',
    sign_type: 2, mask: 30, flexion: 2, location: 1, minor: 1, movement: 3,
    velocity: 80, attack_pct: 32, hold_pct: 26, peakCC11: 110, duration: 440,
    extraCC: [{ tick: 0, cc_number: 20, value: 76 }, { tick: 220, cc_number: 20, value: 98 }, { tick: 440, cc_number: 20, value: 72 }],
  },
  GOOD: {
    gloss: 'GOOD', english: 'Good / Well', code: 'G_01_041',
    sign_type: 3, mask: 30, flexion: 2, location: 0, minor: 6, movement: 1,
    velocity: 76, attack_pct: 34, hold_pct: 28, peakCC11: 106, duration: 420,
    extraCC: [{ tick: 0, cc_number: 20, value: 70 }, { tick: 210, cc_number: 20, value: 90 }, { tick: 420, cc_number: 20, value: 68 }],
  },
  BAD: {
    gloss: 'BAD', english: 'Bad / Wrong', code: 'B_01_018',
    sign_type: 0, mask: 30, flexion: 2, location: 0, minor: 6, movement: 1,
    velocity: 84, attack_pct: 28, hold_pct: 28, peakCC11: 114, duration: 420,
    extraCC: [{ tick: 0, cc_number: 21, value: 74 }, { tick: 210, cc_number: 21, value: 102 }, { tick: 420, cc_number: 21, value: 70 }],
  },
  STOP: {
    gloss: 'STOP', english: 'Stop / Halt', code: 'S_02_064',
    sign_type: 4, mask: 30, flexion: 2, location: 3, minor: 1, movement: 1,
    velocity: 94, attack_pct: 24, hold_pct: 36, peakCC11: 122, duration: 400,
  },
  AGAIN: {
    gloss: 'AGAIN', english: 'Again / Repeat', code: 'A_01_031',
    sign_type: 4, mask: 30, flexion: 1, location: 3, minor: 1, movement: 2,
    velocity: 76, attack_pct: 34, hold_pct: 30, peakCC11: 106, duration: 430,
  },
  THREE: {
    gloss: 'THREE', english: 'Three (3)', code: 'NUM_03',
    sign_type: 0, mask: 7, flexion: 0, location: 4, minor: 0, movement: 1,
    velocity: 74, attack_pct: 32, hold_pct: 36, peakCC11: 102, duration: 380,
  },
  YALL: {
    gloss: 'YALL', english: 'Everyone / All of you', code: 'IX_PL',
    sign_type: 0, mask: 3, flexion: 0, location: 4, minor: 2, movement: 2,
    velocity: 78, attack_pct: 34, hold_pct: 28, peakCC11: 108, duration: 450,
  },
  FALL: {
    gloss: 'FALL', english: 'Fall / Drop', code: 'F_01_019',
    sign_type: 3, mask: 6, flexion: 0, location: 3, minor: 1, movement: 2,
    velocity: 82, attack_pct: 30, hold_pct: 28, peakCC11: 112, duration: 430,
  },
};

const ALL_PROFILES = { ...EXTRA_SIGN_PROFILES, ...WORD_PROFILES };

const WORD_ALIASES = {
  HI: 'HELLO',
  HEY: 'HELLO',
  THANKS: 'THANK',
  THANKYOU: 'THANK',
  I: 'ME',
  IM: 'ME',
  MY: 'ME',
  MINE: 'ME',
  'IX-1': 'ME',
  IX1: 'ME',
  YOUR: 'YOU',
  YOURE: 'YOU',
  'IX-2': 'IX-2',
  IX2: 'IX-2',
  DONE: 'FINISH',
  FINISHED: 'FINISH',
  FRIENDS: 'FRIEND',
  GLAD: 'HAPPY',
  GREAT: 'GOOD',
  HELPING: 'HELP',
  HELPS: 'HELP',
  KNOWS: 'KNOW',
  LEARNING: 'LEARN',
  LOOK: 'SEE',
  WATCH: 'SEE',
  MEETS: 'MEET',
  NAMED: 'NAME',
  NEED: 'WANT',
  WANTS: 'WANT',
  NICELY: 'NICE',
  NOPE: 'NO',
  OK: 'YES',
  YEAH: 'YES',
  YEP: 'YES',
  REPEAT: 'AGAIN',
  WORKING: 'WORK',
  WORKS: 'WORK',
  THINKS: 'THINK',
  EVERYONE: 'YALL',
  EVERYBODY: 'YALL',
  FALLS: 'FALL',
  FELL: 'FALL',
};

const KNOWN_VOCAB = new Set([
  ...Object.keys(ALL_PROFILES),
  ...Object.keys(WORD_ALIASES),
]);

const SIGN_TYPE_MAP = {
  '1h': 0, 'one': 0, 'one_handed': 0,
  '2h_alt': 1, 'alt': 1, 'alternating': 1,
  '2h': 2, '2h_sym': 2, '2h_sim': 2, 'sym': 2, 'symmetrical': 2,
  '2h_same': 3, 'asym_same': 3,
  '2h_base': 4, 'asym_diff': 4, 'base': 4,
};

const FLEXION_MAP = {
  open: 0, fully_open: 0, extended: 0,
  bent: 1, hooked: 1,
  flat: 2, adducted: 2,
  curved: 3, claw: 3,
  closed: 4, fist: 4,
  crossed: 5,
  stacked: 6,
};

const LOCATION_MAP = {
  head: 0, face: 0, forehead: 0, temple: 0, chin: 0,
  trunk: 1, chest: 1, body: 1, heart: 1,
  arm: 2,
  hand: 3, palm: 3,
  space: 4, neutral: 4, neutral_space: 4,
  other: 5,
};

const MOVEMENT_MAP = {
  none: 0, hold: 0, static: 0,
  straight: 1, push: 1, line: 1,
  curved: 2, arc: 2, sweep: 2,
  circle: 3, circular: 3, loop: 3,
  wag: 4, tap: 4, backforth: 4, back_and_forth: 4, shake: 4,
  zigzag: 5,
  twist: 6, internal: 6, wrist: 6,
};

const FINGER_BITS = { t: 1, i: 2, m: 4, r: 8, p: 16 };
const VALID_CCS = new Set([11, 20, 21, 22, 23, 71, 74]);

export const SEQUENCE_PRESETS = [
  {
    label: 'Friendly Intro',
    text: 'HELLO [warm] -> NICE -> MEET -> YOU',
  },
  {
    label: 'Wh-Question',
    text: 'YOU -> GO -> WHERE?',
  },
  {
    label: 'Fingerspell Name',
    text: 'HELLO -> ME -> NAME -> #FRANKY [warm]',
  },
  {
    label: 'Phoneme Minimal Pair',
    text: '{1H imrp:flat @TRUNK >circle} -> {1H t:closed @TRUNK >circle} [cc21=106]',
  },
  {
    label: 'Tension & Arc (CC71/74)',
    text: 'WELCOME [fluid scoop] -> GO [arc] -> STOP! [tense]',
  },
];

function editDistance(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
