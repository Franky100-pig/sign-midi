// SignMIDI Live Sequence Shorthand Parser & Compiler
// Compiles human-readable sign & phoneme symbol strings directly into validated
// SignMIDI (.smid / .smid.json) multi-note scores, raising clear SyntaxErrors
// whenever any token cannot be compiled into a valid 3D signing action.

import { encodeSMID } from './core.js';
import { WORD_PROFILES } from './examples_catalog.js';
import { EVERYDAY_EXTRA_ALIASES, EXTRA_SIGN_NOTE_PROFILES } from './everyday_lexicon.js';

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

const ALL_PROFILES = { ...EXTRA_SIGN_NOTE_PROFILES, ...EXTRA_SIGN_PROFILES, ...WORD_PROFILES };

const WORD_ALIASES = {
  ...EVERYDAY_EXTRA_ALIASES,
  HI: 'HELLO',
  HEY: 'HELLO',
  THANKS: 'THANK',
  THANKYOU: 'THANK',
  THANK_YOU: 'THANK',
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
    label: 'Please Repeat',
    text: 'PLEASE -> AGAIN',
  },
  {
    label: 'Fingerspell Name',
    text: 'HELLO -> ME -> NAME -> #FRANKY [warm]',
  },
  {
    label: 'Phoneme Minimal Pair',
    text: '{1H imrp:flat @TRUNK >circle} -> {1H t:closed @TRUNK >circle} [cc21=106]',
    expertOnly: true,
  },
  {
    label: 'Tension & Arc (CC71/74)',
    text: 'WELCOME [fluid scoop] -> GO [arc] -> STOP! [tense]',
    expertOnly: true,
  },
];

function editDistance(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function suggestClosestSign(word) {
  const target = word.toUpperCase().replace(/[^A-Z]/g, '');
  if (!target) return null;
  let best = null, bestDist = 3;
  for (const cand of Object.keys(ALL_PROFILES)) {
    const d = editDistance(target, cand);
    if (d < bestDist) {
      bestDist = d;
      best = cand;
    }
  }
  return best;
}

// Tokenize top-level input into ARROW, PHONEME {...}, MOD [...], and WORD tokens
function tokenizeSequence(raw) {
  const s = String(raw ?? '').trim();
  if (!s) {
    throw new SequenceSyntaxError(
      'SyntaxError: Sequence is empty. Try "HELLO [warm] -> NICE -> MEET -> YOU" or "{1H imrp:flat @TRUNK >circle}".'
    );
  }
  const tokens = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) { i++; continue; }

    if (s.startsWith('->', i)) {
      tokens.push({ type: 'ARROW', raw: '->', pos: i });
      i += 2;
      continue;
    }
    if (ch === '→' || ch === ',' || ch === ';') {
      tokens.push({ type: 'ARROW', raw: ch, pos: i });
      i += 1;
      continue;
    }
    if (ch === '}' || ch === ']') {
      throw new SequenceSyntaxError(`SyntaxError at character ${i + 1}: Unexpected "${ch}" without a matching opening bracket.`, ch);
    }
    if (ch === '{' || ch === '[') {
      const close = ch === '{' ? '}' : ']';
      const start = i;
      i++;
      let depth = 1;
      while (i < s.length && depth > 0) {
        if (s[i] === ch) {
          throw new SequenceSyntaxError(`SyntaxError at character ${i + 1}: Nested "${ch}" is not allowed.`, ch);
        }
        if (s[i] === close) depth--;
        i++;
      }
      if (depth !== 0) {
        throw new SequenceSyntaxError(`SyntaxError at character ${start + 1}: Unclosed "${ch}" — expected "${close}".`, s.slice(start));
      }
      const body = s.slice(start + 1, i - 1).trim();
      if (!body) {
        throw new SequenceSyntaxError(
          `SyntaxError at character ${start + 1}: Empty "${ch}${close}" block.`,
          `${ch}${close}`
        );
      }
      tokens.push({ type: ch === '{' ? 'PHONEME' : 'MOD', raw: s.slice(start, i), body, pos: start });
      continue;
    }

    const start = i;
    while (i < s.length && !/\s/.test(s[i]) && !s.startsWith('->', i) && !'→,;{[]}'.includes(s[i])) {
      i++;
    }
    tokens.push({ type: 'WORD', raw: s.slice(start, i), pos: start });
  }
  return tokens;
}

function parseFingerShape(part, blockRaw, stepIdx) {
  const [fPart, flexPart] = part.toLowerCase().split(':');
  if (part.split(':').length > 2) {
    throw new SequenceSyntaxError(`SyntaxError in step ${stepIdx} (${blockRaw}): Invalid handshape "${part}". Expected "<fingers>:<flexion>", e.g. "imrp:flat".`, part, stepIdx);
  }
  let mask = null;
  let flexion = null;

  if (fPart === 'all' || fPart === '5') mask = 31;
  else if (fPart === 'none' || fPart === '0' || fPart === 'fist') {
    mask = 0;
    if (fPart === 'fist') flexion = 4;
  } else if (/^[timrp]+$/.test(fPart)) {
    mask = 0;
    for (const c of fPart) mask |= FINGER_BITS[c];
  } else {
    throw new SequenceSyntaxError(
      `SyntaxError in step ${stepIdx} (${blockRaw}): Unknown phoneme token "${part}". Use finger letters t/i/m/r/p (e.g. "imrp:flat", "i:open"), location "@HEAD|@TRUNK|@HAND|@SPACE", movement ">straight|>curved|>circle|>wag|>twist", or hand mode "1H|2H".`,
      part,
      stepIdx
    );
  }

  if (flexPart !== undefined) {
    if (!flexPart || !(flexPart in FLEXION_MAP)) {
      throw new SequenceSyntaxError(
        `SyntaxError in step ${stepIdx} (${blockRaw}): Unknown flexion "${flexPart}". Valid flexions: open, bent, flat, curved, closed, crossed, stacked.`,
        part,
        stepIdx
      );
    }
    flexion = FLEXION_MAP[flexPart];
  }
  return { mask, flexion };
}

function parsePhonemeBlock(body, rawBlock, stepIdx) {
  const parts = body.split(/\s+/).filter(Boolean);
  let sign_type = 0;
  let mask = 2;
  let flexion = 0;
  let location = 4;
  let movement = 1;
  const inlineMods = [];
  let hasActionableField = false;

  for (const part of parts) {
    const low = part.toLowerCase();
    if (low in SIGN_TYPE_MAP) {
      sign_type = SIGN_TYPE_MAP[low];
      hasActionableField = true;
    } else if (part.startsWith('@')) {
      const locName = low.slice(1);
      if (!(locName in LOCATION_MAP)) {
        throw new SequenceSyntaxError(
          `SyntaxError in step ${stepIdx} (${rawBlock}): Unknown body location "${part}". Valid locations: @HEAD, @TRUNK (or @CHEST), @ARM, @HAND, @SPACE.`,
          part,
          stepIdx
        );
      }
      location = LOCATION_MAP[locName];
      hasActionableField = true;
    } else if (part.startsWith('>')) {
      const movName = low.slice(1);
      if (!(movName in MOVEMENT_MAP)) {
        throw new SequenceSyntaxError(
          `SyntaxError in step ${stepIdx} (${rawBlock}): Unknown trajectory "${part}". Valid movements: >hold, >straight, >curved, >circle, >wag, >zigzag, >twist.`,
          part,
          stepIdx
        );
      }
      movement = MOVEMENT_MAP[movName];
      hasActionableField = true;
    } else if (low.startsWith('mask=')) {
      const [mPart, flPart] = low.slice(5).split(':');
      const v = Number(mPart);
      if (mPart === '' || !Number.isInteger(v) || v < 0 || v > 31) {
        throw new SequenceSyntaxError(
          `SyntaxError in step ${stepIdx} (${rawBlock}): "mask=" must be an integer 0..31 (got "${part}").`,
          part,
          stepIdx
        );
      }
      mask = v;
      if (flPart !== undefined) {
        if (!flPart || !(flPart in FLEXION_MAP)) {
          throw new SequenceSyntaxError(
            `SyntaxError in step ${stepIdx} (${rawBlock}): Unknown flexion "${flPart}" in "${part}". Valid flexions: open, bent, flat, curved, closed, crossed, stacked.`,
            part,
            stepIdx
          );
        }
        flexion = FLEXION_MAP[flPart];
      }
      hasActionableField = true;
    } else if (low.startsWith('flex=')) {
      const fVal = low.slice(5);
      if (fVal in FLEXION_MAP) {
        flexion = FLEXION_MAP[fVal];
      } else {
        const fv = Number(fVal);
        if (fVal === '' || !Number.isInteger(fv) || fv < 0 || fv > 7) {
          throw new SequenceSyntaxError(
            `SyntaxError in step ${stepIdx} (${rawBlock}): "flex=" must be 0..7 or open|bent|flat|curved|closed|crossed|stacked (got "${part}").`,
            part,
            stepIdx
          );
        }
        flexion = fv;
      }
      hasActionableField = true;
    } else if (/^(cc\d+|vel)=/i.test(part)) {
      inlineMods.push(part);
    } else {
      const parsed = parseFingerShape(part, rawBlock, stepIdx);
      if (parsed.mask !== null) mask = parsed.mask;
      if (parsed.flexion !== null) flexion = parsed.flexion;
      hasActionableField = true;
    }
  }

  if (!hasActionableField) {
    throw new SequenceSyntaxError(
      `SyntaxError in step ${stepIdx} (${rawBlock}): Phoneme block contains no handshape, location, or movement symbols.`,
      rawBlock,
      stepIdx
    );
  }

  const fLetters = ['t', 'i', 'm', 'r', 'p'].filter((_, idx) => (mask & (1 << idx)) !== 0).join('') || 'fist';
  const flexName = ['open', 'bent', 'flat', 'curved', 'closed', 'crossed', 'stacked', 'other'][flexion];
  const locName = ['HEAD', 'TRUNK', 'ARM', 'HAND', 'SPACE', 'OTHER'][location];
  const movName = ['hold', 'straight', 'curved', 'circle', 'wag', 'zigzag', 'twist', 'other'][movement];
  const shortLabel = `{${fLetters}:${flexName} @${locName} >${movName}}`;

  return {
    kind: 'phoneme',
    gloss: shortLabel,
    english: `Custom Phoneme (${fLetters}:${flexName} at ${locName}, ${movName})`,
    code: 'CUSTOM',
    lex_id: 0xffff,
    sign_type,
    mask,
    flexion,
    location,
    minor: 0,
    movement,
    velocity: 76,
    attack_pct: 32,
    hold_pct: 28,
    peakCC11: 104,
    duration: 720,
    inlineMods,
  };
}

function applyModifierToken(modStr, stepObj, rawBracket, stepIdx) {
  const parts = modStr.split(/[\s,]+/).filter(Boolean);
  for (const p of parts) {
    const low = p.toLowerCase();
    if (low === 'warm' || low === 'smile' || low === 'friendly') {
      stepObj.ccOverrides.set(20, 94);
    } else if (low === 'yn?' || low === 'yn' || low === 'raise' || low === 'polar') {
      stepObj.ccOverrides.set(20, 108);
    } else if (low === 'wh?' || low === 'wh' || low === 'furrow') {
      stepObj.ccOverrides.set(21, 112);
    } else if (low === 'shake' || low === 'neg' || low === 'no') {
      stepObj.headshake = true;
    } else if (low === 'nod' || low === 'affirm') {
      stepObj.ccOverrides.set(20, 86);
    } else if (low === 'mouth' || low === 'open') {
      stepObj.ccOverrides.set(23, 68);
    } else if (low === 'tense' || low === 'sharp' || low === 'crisp' || low === 'emphasis') {
      stepObj.ccOverrides.set(71, 116);
      stepObj.velocity = Math.max(stepObj.velocity, 96);
      stepObj.peakCC11 = Math.max(stepObj.peakCC11, 120);
    } else if (low === 'fluid' || low === 'relaxed' || low === 'legato') {
      stepObj.ccOverrides.set(71, 22);
      stepObj.velocity = Math.min(stepObj.velocity, 60);
      stepObj.peakCC11 = Math.min(stepObj.peakCC11, 86);
    } else if (low === 'arc' || low === 'convex' || low === 'high-arc') {
      stepObj.ccOverrides.set(74, 114);
    } else if (low === 'scoop' || low === 'concave' || low === 'dip') {
      stepObj.ccOverrides.set(74, 16);
    } else if (low === 'straight') {
      stepObj.ccOverrides.set(74, 64);
    } else if (low === 'fast' || low === 'energetic') {
      stepObj.velocity = 102;
      stepObj.peakCC11 = 124;
      stepObj.duration = Math.round(stepObj.duration * 0.82);
    } else if (low === 'calm' || low === 'soft' || low === 'gentle' || low === 'slow') {
      stepObj.velocity = 58;
      stepObj.peakCC11 = 84;
      stepObj.ccOverrides.set(71, 32);
      stepObj.duration = Math.round(stepObj.duration * 1.18);
    } else if (low.includes('=')) {
      const [k, vStr] = low.split('=');
      const val = Number(vStr);
      if (k === 'vel' || k === 'velocity') {
        if (!Number.isInteger(val) || val < 1 || val > 127) {
          throw new SequenceSyntaxError(`SyntaxError in step ${stepIdx} (${rawBracket}): "${p}" must be an integer 1..127.`, p, stepIdx);
        }
        stepObj.velocity = val;
      } else if (k.startsWith('cc')) {
        const ccNum = Number(k.slice(2));
        if (!VALID_CCS.has(ccNum)) {
          throw new SequenceSyntaxError(
            `SyntaxError in step ${stepIdx} (${rawBracket}): Unsupported controller "${k.toUpperCase()}". Valid SignMIDI controllers are CC11, CC20, CC21, CC22, CC23, CC71, CC74.`,
            p,
            stepIdx
          );
        }
        if (!Number.isInteger(val) || val < 0 || val > 127) {
          throw new SequenceSyntaxError(
            `SyntaxError in step ${stepIdx} (${rawBracket}): Controller value in "${p}" must be an integer 0..127.`,
            p,
            stepIdx
          );
        }
        if (ccNum === 11) stepObj.peakCC11 = val;
        else stepObj.ccOverrides.set(ccNum, val);
      } else {
        throw new SequenceSyntaxError(
          `SyntaxError in step ${stepIdx} (${rawBracket}): Unknown parameter "${k}" in "${p}". Expected cc11/20/21/22/23/71/74=<0..127> or vel=<1..127>.`,
          p,
          stepIdx
        );
      }
    } else {
      throw new SequenceSyntaxError(
        `SyntaxError in step ${stepIdx} (${rawBracket}): Unknown modifier "${p}". Supported modifiers: [warm], [yn?], [wh?], [shake], [nod], [mouth], [tense], [fluid], [arc], [scoop], [fast], [slow], [calm], or [cc71=110 cc74=100].`,
        p,
        stepIdx
      );
    }
  }
}

function buildSpeedEnvelope(tickOn, duration, peakCC11 = 106, attackPct = 34, holdPct = 28) {
  const atkEnd = Math.round(tickOn + (duration * attackPct) / 100);
  const holdStart = Math.round(tickOn + (duration * (100 - holdPct)) / 100);
  const end = tickOn + duration;
  return [
    { tick: tickOn, cc_number: 11, value: 38 },
    { tick: Math.round((tickOn + atkEnd) / 2), cc_number: 11, value: Math.min(127, Math.round(peakCC11 * 0.86)) },
    { tick: atkEnd, cc_number: 11, value: peakCC11 },
    { tick: Math.round((atkEnd + holdStart) / 2), cc_number: 11, value: Math.round(peakCC11 * 0.56) },
    { tick: holdStart, cc_number: 11, value: 18 },
    { tick: end, cc_number: 11, value: 14 },
  ];
}

export function compileSequenceText(rawInput) {
  const tokens = tokenizeSequence(rawInput);

  if (tokens[0].type === 'ARROW') {
    throw new SequenceSyntaxError(`SyntaxError: Sequence cannot start with "${tokens[0].raw}". Put a sign before "${tokens[0].raw}".`, tokens[0].raw, 1);
  }
  const lastTok = tokens[tokens.length - 1];
  if (lastTok.type === 'ARROW') {
    throw new SequenceSyntaxError(`SyntaxError: Missing sign action after trailing "${lastTok.raw}".`, lastTok.raw, tokens.length);
  }

  const steps = [];
  let prevWasArrow = false;

  for (let idx = 0; idx < tokens.length; idx++) {
    const tok = tokens[idx];
    if (tok.type === 'ARROW') {
      if (prevWasArrow) {
        throw new SequenceSyntaxError(`SyntaxError: Empty step between consecutive "${tok.raw}" separators.`, tok.raw, steps.length + 1);
      }
      prevWasArrow = true;
      continue;
    }

    if (tok.type === 'MOD') {
      if (prevWasArrow || steps.length === 0) {
        throw new SequenceSyntaxError(
          `SyntaxError: Modifier "${tok.raw}" must come right after a sign or {phoneme} block (e.g. "HELLO ${tok.raw}").`,
          tok.raw,
          steps.length + 1
        );
      }
      applyModifierToken(tok.body, steps[steps.length - 1], tok.raw, steps.length);
      continue;
    }

    prevWasArrow = false;
    const stepNumber = steps.length + 1;
    if (stepNumber > 16) {
      throw new SequenceSyntaxError('SyntaxError: Sequence exceeds maximum of 16 signs per phrase.', tok.raw, stepNumber);
    }

    if (tok.type === 'PHONEME') {
      const pStep = parsePhonemeBlock(tok.body, tok.raw, stepNumber);
      const stepObj = {
        ...pStep,
        ccOverrides: new Map(),
        headshake: false,
      };
      for (const m of pStep.inlineMods) applyModifierToken(m, stepObj, tok.raw, stepNumber);
      steps.push(stepObj);
      continue;
    }

    // WORD token
    let w = tok.raw;
    if (w.startsWith('@') || w.startsWith('>') || w.includes(':')) {
      throw new SequenceSyntaxError(
        `SyntaxError in step ${stepNumber} ("${w}"): Phoneme symbols must be wrapped in curly braces, e.g. "{1H imrp:flat @TRUNK >circle}".`,
        w,
        stepNumber
      );
    }

    let hasQuestionSuffix = false;
    let hasExclaimSuffix = false;
    const punctMatch = w.match(/^(.+?)([?!]+)$/);
    if (punctMatch) {
      w = punctMatch[1];
      hasQuestionSuffix = punctMatch[2].includes('?');
      hasExclaimSuffix = punctMatch[2].includes('!');
    }

    if (w.startsWith('#')) {
      const letters = w.slice(1).toUpperCase();
      if (!/^[A-Z]{1,12}$/.test(letters)) {
        throw new SequenceSyntaxError(
          `SyntaxError in step ${stepNumber} ("${tok.raw}"): Fingerspelling token after "#" must be 1–12 English letters A–Z (e.g. "#FRANKY").`,
          tok.raw,
          stepNumber
        );
      }
      const stepObj = {
        kind: 'fingerspell',
        gloss: `#${letters}`,
        english: `Fingerspell ${letters.split('').join('-')}`,
        code: '0xFFFF',
        lex_id: null,
        sign_type: 0,
        mask: 31,
        flexion: 0,
        location: 4,
        minor: 0,
        movement: 6,
        velocity: hasExclaimSuffix ? 92 : 76,
        attack_pct: 28,
        hold_pct: 24,
        peakCC11: 102,
        duration: Math.max(640, letters.length * 240),
        ccOverrides: new Map(),
        headshake: false,
      };
      if (hasQuestionSuffix) stepObj.ccOverrides.set(20, 104);
      steps.push(stepObj);
      continue;
    }

    const upper = w.toUpperCase();
    if (!KNOWN_VOCAB.has(upper)) {
      const suggestion = suggestClosestSign(upper);
      const didYouMean = suggestion ? ` Did you mean "${suggestion}"?` : '';
      throw new SequenceSyntaxError(
        `SyntaxError in step ${stepNumber} ("${tok.raw}"): "${tok.raw}" cannot be compiled into a known 3D ASL sign.${didYouMean} (Use "#${upper.replace(/[^A-Z]/g, '') || 'NAME'}" to fingerspell, or "{1H imrp:flat @SPACE >straight}" for custom phoneme motion.)`,
        tok.raw,
        stepNumber
      );
    }

    const canonical = WORD_ALIASES[upper] || upper;
    const prof = ALL_PROFILES[canonical === 'IX-2' ? 'YOU' : canonical];
    const stepObj = {
      kind: 'gloss',
      gloss: canonical,
      english: prof.english,
      code: canonical === 'IX-2' ? 'IX_2' : prof.code,
      lex_id: null,
      sign_type: prof.sign_type,
      mask: prof.mask,
      flexion: prof.flexion,
      location: prof.location,
      minor: prof.minor ?? 0,
      movement: prof.movement,
      velocity: hasExclaimSuffix ? Math.min(127, (prof.velocity ?? 78) + 14) : (prof.velocity ?? 78),
      attack_pct: prof.attack_pct ?? 32,
      hold_pct: prof.hold_pct ?? 28,
      peakCC11: prof.peakCC11 ?? 106,
      duration: Math.round((prof.duration ?? 420) * (tokens.length === 1 ? 1.72 : 1.62)),
      defaultExtraCC: prof.extraCC ?? null,
      baseProfDur: prof.duration ?? 420,
      ccOverrides: new Map(),
      headshake: canonical === 'NO',
    };

    if (hasQuestionSuffix) {
      if (canonical === 'WHERE' || canonical === 'WHAT') stepObj.ccOverrides.set(21, 114);
      else stepObj.ccOverrides.set(20, 108);
    }
    steps.push(stepObj);
  }

  // Assemble SignScore (.smid.json) + binary .smid
  const lexicon = [];
  const lexIndexByKey = new Map();
  const notes = [];
  const controls = [
    { tick: 0, cc_number: 20, value: 64 },
    { tick: 0, cc_number: 21, value: 64 },
    { tick: 0, cc_number: 22, value: 64 },
    { tick: 0, cc_number: 23, value: 0 },
    { tick: 0, cc_number: 71, value: 64 },
    { tick: 0, cc_number: 74, value: 64 },
  ];

  let cursor = 0;
  const gapTicks = 76;

  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    let lexId = 0xffff;
    if (s.kind !== 'phoneme') {
      const lKey = `${s.code}|${s.gloss}`;
      if (!lexIndexByKey.has(lKey)) {
        const nextId = lexicon.length;
        lexicon.push({ lex_id: nextId, asl_lex_code: s.code, gloss: s.gloss });
        lexIndexByKey.set(lKey, nextId);
      }
      lexId = lexIndexByKey.get(lKey);
    } else {
      const nextId = lexicon.length;
      lexicon.push({ lex_id: nextId, asl_lex_code: 'CUSTOM', gloss: s.gloss });
      lexId = nextId;
    }

    const dur = s.duration;
    const note = {
      tick_on: cursor,
      duration: dur,
      channel: 0,
      lex_id: lexId,
      sign_type: s.sign_type,
      selected_fingers: s.mask,
      flexion: s.flexion,
      major_location: s.location,
      minor_location: s.minor,
      movement_type: s.movement,
      velocity: s.velocity,
      attack_pct: s.attack_pct,
      hold_pct: s.hold_pct,
    };
    notes.push(note);

    controls.push(...buildSpeedEnvelope(cursor, dur, s.peakCC11, s.attack_pct, s.hold_pct));

    // Default CH2 CC71 (tension) and CC74 (arc) when not explicitly overridden
    if (!s.ccOverrides.has(71)) {
      const defTension = s.velocity >= 90 ? 104 : s.velocity <= 68 ? 38 : 68;
      controls.push(
        { tick: cursor, cc_number: 71, value: 60 },
        { tick: cursor + Math.round(dur * 0.42), cc_number: 71, value: defTension },
        { tick: cursor + dur, cc_number: 71, value: 58 }
      );
    }
    if (!s.ccOverrides.has(74)) {
      const defArc = s.gloss === 'WELCOME' ? 24 : s.movement === 2 ? 98 : 64;
      controls.push(
        { tick: cursor, cc_number: 74, value: 64 },
        { tick: cursor + Math.round(dur * 0.48), cc_number: 74, value: defArc },
        { tick: cursor + dur, cc_number: 74, value: 64 }
      );
    }

    // Default word-level facial contour (if not overridden)
    if (s.defaultExtraCC && s.ccOverrides.size === 0 && !s.headshake) {
      for (const c of s.defaultExtraCC) {
        const scaledTick = cursor + Math.round((c.tick / s.baseProfDur) * dur);
        controls.push({ tick: scaledTick, cc_number: c.cc_number, value: c.value });
      }
    }

    if (s.headshake) {
      controls.push(
        { tick: Math.max(0, cursor - 10), cc_number: 22, value: 64 },
        { tick: cursor + Math.round(dur * 0.26), cc_number: 22, value: 26 },
        { tick: cursor + Math.round(dur * 0.64), cc_number: 22, value: 102 },
        { tick: cursor + dur, cc_number: 22, value: 64 }
      );
    }

    for (const [ccNum, val] of s.ccOverrides.entries()) {
      const neutral = ccNum === 23 ? 0 : 64;
      controls.push(
        { tick: Math.max(0, cursor - 16), cc_number: ccNum, value: neutral },
        { tick: cursor + Math.round(dur * 0.35), cc_number: ccNum, value: val },
        { tick: cursor + Math.round(dur * 0.80), cc_number: ccNum, value: val },
        { tick: cursor + dur + 20, cc_number: ccNum, value: neutral }
      );
    }

    cursor += dur + (i < steps.length - 1 ? gapTicks : 0);
  }

  const score = {
    format_version: 1,
    language: 'ASL',
    ppqn: 480,
    lexicon,
    notes,
    controls,
  };
  const smidBytes = encodeSMID(score);
  const glossTitle = steps.map((s) => s.gloss).join(' → ');
  const englishSummary = steps.map((s) => s.english).join(' → ');

  return {
    id: 'custom-seq',
    score,
    smidBytes,
    byteLen: smidBytes.byteLength,
    glossTitle,
    english: `Custom Sequence (${steps.length} ${steps.length === 1 ? 'action' : 'actions'})`,
    subtitle: englishSummary,
    grammarTag: 'Live Compiled Sequence',
    choreography: steps.map((s, idx) => `${idx + 1}. ${s.gloss}: ${s.english}`).join(' · '),
    eduTip: 'Click any word above the controls to jump straight to that sign, or choose 0.25× / 0.5× slow speed to practice each transition step by step!',
    insight: 'Compiled live from your shorthand string into discrete 9-byte SignNotes + CH2/CH3 envelopes with legato SLERP transitions.',
    steps,
  };
}
