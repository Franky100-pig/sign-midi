// Everyday English -> ASL Sequence & Non-Manual Grammar Translator
// Implements conservative, linguistically grounded English-to-ASL reordering
// and omission rules adapted from MIT-licensed `spoken-to-signed-translation`
// (ZurichNLP: `asl.py`, `rules.py`, `rewrites.json`) + UPenn TEAM / Neidle et al.,
// paired with SignMIDI CH2/CH3 prosody & facial grammar mapping.

import { EXTENDED_SIGNABLE_SET, EVERYDAY_EXTRA_ALIASES } from './everyday_lexicon.js';
import { compileSequenceText } from './sequence_parser.js';

export const EVERYDAY_ENGLISH_SAMPLES = Object.freeze([
  { label: 'Where are you going tomorrow?', text: 'Where are you going tomorrow?' },
  { label: 'Nice to meet you!', text: 'Hello! Nice to meet you.' },
  { label: 'Please repeat slowly', text: 'Please say that again slowly.' },
  { label: 'Do you need help?', text: 'Do you need help?' },
  { label: "I don't understand", text: "I'm sorry, I don't understand." },
  { label: 'My name is Franky', text: 'My name is Franky. What is your name?' },
  { label: 'Are you hungry or tired?', text: 'Are you hungry or tired?' },
  { label: 'Who is your teacher?', text: 'Who is your teacher?' },
]);

// Multi-word conversational idioms & phrase rewrites (applied before word-level rules)
const PHRASE_REWRITES = [
  { re: /\bnice\s+to\s+meet\s+you\b/gi, replacement: 'nice meet you', note: 'Idiom: "nice to meet you" → NICE MEET YOU' },
  { re: /\bpleased\s+to\s+meet\s+you\b/gi, replacement: 'happy meet you', note: 'Idiom: "pleased to meet you" → HAPPY MEET YOU' },
  { re: /\bwhat\s+time\s+is\s+it\b/gi, replacement: 'what time', forceQuestion: 'wh', note: 'Time idiom: "what time is it" → TIME WHAT?' },
  { re: /\bthank\s+you\s+(?:so|very)\s+much\b/gi, replacement: 'thank_you very', note: 'Phrase: "thank you very much" → THANK_YOU [emphasis]' },
  { re: /\bthanks\s+(?:so\s+much|a\s+lot)\b/gi, replacement: 'thank_you very', note: 'Phrase: "thanks a lot" → THANK_YOU [emphasis]' },
  { re: /\bthank\s+you\b/gi, replacement: 'thank_you', note: 'Compound sign: "thank you" → single sign THANK_YOU' },
  { re: /\byou\s*(?:'re|are)\s+welcome\b/gi, replacement: 'welcome', note: 'Idiom: "you\'re welcome" → WELCOME' },
  { re: /\bhow\s*(?:'s|is)\s+it\s+going\b/gi, replacement: 'how you', forceQuestion: 'wh', note: 'Greeting idiom: "how\'s it going" → HOW YOU?' },
  { re: /\bwhat\s*(?:'s|is)\s+up\b/gi, replacement: 'how you', forceQuestion: 'wh', note: 'Greeting idiom: "what\'s up" → HOW YOU?' },
  { re: /\bhow\s+are\s+you\s+doing\b/gi, replacement: 'how you', forceQuestion: 'wh', note: 'Greeting: "how are you doing" → HOW YOU?' },
  { re: /\bsay\s+that\s+again\b/gi, replacement: 'again', note: 'Classroom phrase: "say that again" → AGAIN' },
  { re: /\brepeat\s+that\b/gi, replacement: 'again', note: 'Classroom phrase: "repeat that" → AGAIN' },
  { re: /\bone\s+more\s+time\b/gi, replacement: 'again', note: 'Classroom phrase: "one more time" → AGAIN' },
  { re: /\bslow\s+down\b/gi, replacement: 'slow', note: 'Classroom phrase: "slow down" → SLOW' },
  { re: /\bi\s*(?:'m|am)\s+(?:so\s+|very\s+)?sorry\b/gi, replacement: 'sorry', note: 'Idiom: "I\'m sorry" → SORRY' },
  { re: /\bexcuse\s+me\b/gi, replacement: 'sorry', note: 'Polite phrase: "excuse me" → SORRY' },
  { re: /\bpardon\s+me\b/gi, replacement: 'again', note: 'Polite repair: "pardon me" → AGAIN' },
  { re: /\ball\s+of\s+you\b/gi, replacement: 'yall', note: 'Plural pronoun: "all of you" → YALL' },
  { re: /\byou\s+(?:all|guys)\b/gi, replacement: 'yall', note: 'Plural pronoun: "you all / you guys" → YALL' },
  { re: /\bright\s+now\b/gi, replacement: 'now', note: 'Time phrase: "right now" → NOW' },
  { re: /\brest\s+room\b/gi, replacement: 'bathroom', note: 'Compound noun: "rest room" → BATHROOM' },
  { re: /\bsign\s+language\b/gi, replacement: 'sign', note: 'Compound noun: "sign language" → SIGN' },
  { re: /\b(?:have|has|got)\s+to\b/gi, replacement: 'must', note: 'Obligation rewrite: "have to" → MUST' },
  { re: /\bgotta\b/gi, replacement: 'must', note: 'Colloquial rewrite: "gotta" → MUST' },
  { re: /\bwanna\b/gi, replacement: 'want to', note: 'Colloquial expansion: "wanna" → "want to"' },
  { re: /\bgonna\b/gi, replacement: 'will', note: 'Colloquial future: "gonna" → WILL' },
  { re: /\bgoing\s+to\s+(?=[a-z]+\b)/gi, checkNextVerb: true, replacement: 'will', note: 'Future construction: "going to + verb" → WILL' },
  { re: /\ba\s+little(?:\s+bit)?\b/gi, replacement: 'slow', note: 'Degree phrase mapped to gentle pacing' },
];

const CONTRACTIONS = [
  [/\bcan't\b/gi, 'can not'],
  [/\bcannot\b/gi, 'can not'],
  [/\bwon't\b/gi, 'will not'],
  [/\bdon't\b/gi, 'do not'],
  [/\bdoesn't\b/gi, 'does not'],
  [/\bdidn't\b/gi, 'did not'],
  [/\bisn't\b/gi, 'is not'],
  [/\baren't\b/gi, 'are not'],
  [/\bwasn't\b/gi, 'was not'],
  [/\bweren't\b/gi, 'were not'],
  [/\bhaven't\b/gi, 'have not'],
  [/\bhasn't\b/gi, 'has not'],
  [/\bshouldn't\b/gi, 'should not'],
  [/\bwouldn't\b/gi, 'would not'],
  [/\bcouldn't\b/gi, 'could not'],
  [/\bi'm\b/gi, 'i am'],
  [/\byou're\b/gi, 'you are'],
  [/\bwe're\b/gi, 'we are'],
  [/\bthey're\b/gi, 'they are'],
  [/\bi've\b/gi, 'i have'],
  [/\byou've\b/gi, 'you have'],
  [/\bwe've\b/gi, 'we have'],
  [/\bi'll\b/gi, 'i will'],
  [/\byou'll\b/gi, 'you will'],
  [/\bwe'll\b/gi, 'we will'],
  [/\bi'd\b/gi, 'i would'],
  [/\byou'd\b/gi, 'you would'],
  [/\blet's\b/gi, 'we'],
  [/\bwhat's\b/gi, 'what is'],
  [/\bwhere's\b/gi, 'where is'],
  [/\bwho's\b/gi, 'who is'],
  [/\bwhen's\b/gi, 'when is'],
  [/\bwhy's\b/gi, 'why is'],
  [/\bhow's\b/gi, 'how is'],
  [/\bthat's\b/gi, 'that is'],
  [/\bthere's\b/gi, 'there is'],
  [/\bhe's\b/gi, 'he is'],
  [/\bshe's\b/gi, 'she is'],
  [/\bit's\b/gi, 'it is'],
];

const IRREGULAR_LEMMAS = {
  went: 'go', gone: 'go', going: 'go', goes: 'go',
  stayed: 'stay', staying: 'stay', stays: 'stay',
  left: 'leave', leaving: 'leave', leaves: 'leave',
  called: 'call', calling: 'call', calls: 'call',
  remembered: 'remember', remembering: 'remember', remembers: 'remember',
  forgot: 'forget', forgotten: 'forget', forgetting: 'forget', forgets: 'forget',
  felt: 'feel', feeling: 'feel', feels: 'feel',
  missed: 'miss', missing: 'miss', misses: 'miss',
  asked: 'ask', asking: 'ask', asks: 'ask',
  tried: 'try', trying: 'try', tries: 'try',
  started: 'start', starting: 'start', starts: 'start',
  played: 'play', playing: 'play', plays: 'play',
  opened: 'open', opening: 'open', opens: 'open',
  closed: 'close', closing: 'close', closes: 'close',
  gave: 'give', given: 'give', giving: 'give', gives: 'give',
  took: 'take', taken: 'take', taking: 'take', takes: 'take',
  made: 'make', making: 'make', makes: 'make',
  slept: 'sleep', sleeping: 'sleep', sleeps: 'sleep',
  cars: 'car', buses: 'bus', banks: 'bank', doctors: 'doctor', hospitals: 'hospital',
  came: 'come', coming: 'come', comes: 'come',
  ate: 'eat', eaten: 'eat', eating: 'eat', eats: 'eat',
  drank: 'drink', drunk: 'drink', drinking: 'drink', drinks: 'drink',
  saw: 'see', seen: 'see', seeing: 'see', sees: 'see',
  knew: 'know', known: 'know', knowing: 'know', knows: 'know',
  thought: 'think', thinking: 'think', thinks: 'think',
  bought: 'buy', buying: 'buy', buys: 'buy',
  taught: 'teach', teaching: 'teach', teaches: 'teach',
  wrote: 'write', written: 'write', writing: 'write', writes: 'write',
  reading: 'read', reads: 'read',
  spoke: 'speak', spoken: 'speak', speaking: 'speak', speaks: 'speak',
  said: 'say', saying: 'say', says: 'say',
  talked: 'talk', talking: 'talk', talks: 'talk',
  told: 'tell', telling: 'tell', tells: 'tell',
  had: 'have', has: 'have', having: 'have',
  did: 'do', does: 'do', doing: 'do', done: 'finish',
  finished: 'finish', finishing: 'finish', finishes: 'finish',
  fell: 'fall', fallen: 'fall', falling: 'fall', falls: 'fall',
  met: 'meet', meeting: 'meet', meets: 'meet',
  understood: 'understand', understanding: 'understand', understands: 'understand',
  waited: 'wait', waiting: 'wait', waits: 'wait',
  worked: 'work', working: 'work', works: 'work',
  learned: 'learn', learnt: 'learn', learning: 'learn', learns: 'learn',
  studied: 'study', studying: 'study', studies: 'study',
  lived: 'live', living: 'live', lives: 'live',
  helped: 'help', helping: 'help', helps: 'help',
  wanted: 'want', wanting: 'want', wants: 'want',
  needed: 'need', needing: 'need', needs: 'need',
  liked: 'like', liking: 'like', likes: 'like',
  loved: 'love', loving: 'love', loves: 'love',
  stopped: 'stop', stopping: 'stop', stops: 'stop',
  signed: 'sign', signing: 'sign', signs: 'sign',
  slower: 'slow', slowest: 'slow', faster: 'fast', fastest: 'fast',
  better: 'good', best: 'good', worse: 'bad', worst: 'bad',
  children: 'child', kids: 'child', people: 'yall',
  men: 'man', women: 'woman', parents: 'family',
  friends: 'friend', books: 'book', teachers: 'teacher', students: 'student',
  apples: 'apple',
  days: 'day', nights: 'night', mornings: 'morning', hours: 'time',
  numbers: {
    '1': 'one', '2': 'two', '3': 'three', '4': 'four', '5': 'five',
  },
};

const SYNONYM_TO_LEXICON = {
  hi: 'HELLO',
  hey: 'HELLO',
  greetings: 'HELLO',
  goodbye: 'GOODBYE',
  bye: 'GOODBYE',
  farewell: 'GOODBYE',
  thank_you: 'THANK_YOU',
  thank: 'THANK_YOU',
  thanks: 'THANK_YOU',
  glad: 'HAPPY',
  joyful: 'HAPPY',
  excited: 'HAPPY',
  cheerful: 'HAPPY',
  great: 'GREAT',
  well: 'GOOD',
  awesome: 'GOOD',
  wonderful: 'GOOD',
  alright: 'FINE',
  ok: 'OK',
  okay: 'OK',
  wrong: 'BAD',
  terrible: 'BAD',
  awful: 'BAD',
  sad: 'SAD',
  unhappy: 'SAD',
  upset: 'SAD',
  angry: 'ANGRY',
  mad: 'ANGRY',
  furious: 'ANGRY',
  hungry: 'HUNGRY',
  starving: 'HUNGRY',
  thirsty: 'THIRSTY',
  parched: 'THIRSTY',
  food: 'FOOD',
  meal: 'FOOD',
  lunch: 'LUNCH',
  dinner: 'DINNER',
  breakfast: 'BREAKFAST',
  beverage: 'DRINK',
  tea: 'TEA',
  milk: 'MILK',
  sleepy: 'TIRED',
  exhausted: 'TIRED',
  ill: 'SICK',
  hurt: 'SICK',
  pain: 'SICK',
  assist: 'HELP',
  aid: 'HELP',
  require: 'NEED',
  wish: 'WANT',
  desire: 'WANT',
  adore: 'LOVE',
  enjoy: 'LIKE',
  comprehend: 'UNDERSTAND',
  get: 'HAVE',
  got: 'HAVE',
  possess: 'HAVE',
  halt: 'STOP',
  pause: 'WAIT',
  hold: 'WAIT',
  stay: 'STAY',
  remain: 'STAY',
  repeat: 'AGAIN',
  retry: 'AGAIN',
  complete: 'FINISH',
  already: 'FINISH',
  done: 'FINISH',
  instructor: 'TEACHER',
  professor: 'TEACHER',
  teach: 'TEACH',
  study: 'STUDY',
  pupil: 'STUDENT',
  learner: 'STUDENT',
  mom: 'MOTHER',
  mama: 'MOTHER',
  dad: 'FATHER',
  papa: 'FATHER',
  folks: 'FAMILY',
  house: 'HOME',
  apartment: 'HOME',
  residence: 'HOME',
  classroom: 'CLASS',
  college: 'SCHOOL',
  university: 'SCHOOL',
  shop: 'STORE',
  market: 'STORE',
  supermarket: 'STORE',
  restroom: 'BATHROOM',
  toilet: 'BATHROOM',
  washroom: 'BATHROOM',
  purchase: 'BUY',
  pay: 'PAY',
  reside: 'LIVE',
  dwell: 'LIVE',
  look: 'LOOK',
  watch: 'WATCH',
  view: 'SEE',
  chat: 'SPEAK',
  speak: 'SPEAK',
  talk: 'SPEAK',
  say: 'SAY',
  tell: 'SAY',
  asl: 'SIGN',
  everyone: 'YALL',
  everybody: 'YALL',
  i: 'ME',
  me: 'ME',
  my: 'MY',
  mine: 'MY',
  myself: 'ME',
  you: 'YOU',
  your: 'YOUR',
  yours: 'YOUR',
  yourself: 'YOU',
  we: 'WE',
  us: 'WE',
  our: 'OUR',
  ours: 'OUR',
  they: 'THEY',
  them: 'THEY',
  their: 'THEY',
  he: 'HE',
  him: 'HE',
  his: 'HE',
  she: 'HE',
  her: 'HE',
  hers: 'HE',
  it: 'THERE',
  that: 'THERE',
  this: 'HERE',
};

const ARTICLES = new Set(['a', 'an', 'the']);
const PRESENT_BE = new Set(['am', 'is', 'are']);
const PAST_BE = new Set(['was', 'were']);
const DO_AUX = new Set(['do', 'does', 'did']);
const MODALS = new Set(['can', 'could', 'will', 'would', 'must', 'should']);
const WH_WORDS = new Set(['where', 'what', 'who', 'when', 'why', 'how', 'which']);
const TIME_WORDS = new Set(['today', 'tomorrow', 'yesterday', 'now', 'tonight', 'morning', 'night', 'later', 'soon', 'day']);
const MEMORY_VERBS = new Set(['remember', 'forget', 'miss']);
const DESIRE_INTENT_VERBS = new Set(['want', 'need', 'like', 'love', 'try', 'plan', 'hope', 'wish', 'learn', 'start', 'begin', 'happy', 'glad', 'nice', 'ready', 'sorry']);
const PLACE_COMPLEMENTS = new Set(['home', 'school', 'store', 'shop', 'work', 'bathroom', 'restroom', 'class', 'here', 'there', 'college']);
const INTENSIFIERS = new Set(['very', 'really', 'so', 'super', 'truly', 'extremely']);
const CALM_ADVERBS = new Set(['slowly', 'gently', 'calmly', 'quietly', 'softly']);
const FILLER_INTERJECTIONS = new Set(['um', 'uh', 'er', 'well_uh']);

const COMMON_VERBS = new Set([
  'go', 'stay', 'come', 'eat', 'drink', 'see', 'know', 'think', 'buy', 'teach', 'write', 'read',
  'speak', 'say', 'talk', 'tell', 'have', 'finish', 'fall', 'meet', 'understand', 'wait',
  'work', 'learn', 'study', 'live', 'help', 'want', 'need', 'like', 'love', 'stop', 'sign',
  'call', 'visit', 'open', 'close', 'prepare', 'arrive', 'leave', 'deposit', 'remember', 'forget', 'feel', 'miss', 'ask', 'try', 'start', 'play', 'give', 'take', 'make', 'sleep',
]);

function lemmatizeWord(lower) {
  if (IRREGULAR_LEMMAS.numbers[lower]) return IRREGULAR_LEMMAS.numbers[lower];
  if (IRREGULAR_LEMMAS[lower]) return IRREGULAR_LEMMAS[lower];
  if (EXTENDED_SIGNABLE_SET.has(lower.toUpperCase()) || SYNONYM_TO_LEXICON[lower]) return lower;
  if (lower.length > 5 && lower.endsWith('ing')) {
    const stem = lower.slice(0, -3);
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2] && !'aeiou'.includes(stem[stem.length - 1])) {
      const dedup = stem.slice(0, -1);
      if (COMMON_VERBS.has(dedup) || EXTENDED_SIGNABLE_SET.has(dedup.toUpperCase())) return dedup;
    }
    if (COMMON_VERBS.has(stem + 'e') || EXTENDED_SIGNABLE_SET.has((stem + 'e').toUpperCase())) return stem + 'e';
    if (COMMON_VERBS.has(stem) || EXTENDED_SIGNABLE_SET.has(stem.toUpperCase())) return stem;
  }
  if (lower.length > 4 && lower.endsWith('ied')) {
    return lower.slice(0, -3) + 'y';
  }
  if (lower.length > 4 && lower.endsWith('ed')) {
    const stem = lower.slice(0, -2);
    if (COMMON_VERBS.has(stem) || EXTENDED_SIGNABLE_SET.has(stem.toUpperCase())) return stem;
    if (lower.endsWith('ed') && (COMMON_VERBS.has(lower.slice(0, -1)) || EXTENDED_SIGNABLE_SET.has(lower.slice(0, -1).toUpperCase()))) {
      return lower.slice(0, -1);
    }
  }
  if (lower.length > 4 && lower.endsWith('ies')) {
    return lower.slice(0, -3) + 'y';
  }
  if (lower.length > 3 && lower.endsWith('s') && !lower.endsWith('ss') && !['yes', 'this', 'us', 'his', 'always'].includes(lower)) {
    const noEs = lower.endsWith('es') ? lower.slice(0, -2) : null;
    const noS = lower.slice(0, -1);
    if (noEs && (COMMON_VERBS.has(noEs) || EXTENDED_SIGNABLE_SET.has(noEs.toUpperCase()) || SYNONYM_TO_LEXICON[noEs])) return noEs;
    if (COMMON_VERBS.has(noS) || EXTENDED_SIGNABLE_SET.has(noS.toUpperCase()) || SYNONYM_TO_LEXICON[noS]) return noS;
  }
  return lower;
}

function resolveGlossAndSource(lemma, originalWord, isProperName) {
  if (isProperName) {
    const cleanAlpha = originalWord.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    return { gloss: `#${cleanAlpha}`, display: `#${cleanAlpha}`, sourceType: 'fingerspell' };
  }
  const syn = SYNONYM_TO_LEXICON[lemma];
  if (syn) {
    const isMocap = ['HELLO', 'YOU', 'WHERE', 'APPLE'].includes(syn);
    return { gloss: syn, display: syn, sourceType: isMocap ? 'mocap' : 'lexicon' };
  }
  const up = lemma.toUpperCase();
  if (EVERYDAY_EXTRA_ALIASES[up]) {
    const target = EVERYDAY_EXTRA_ALIASES[up];
    return { gloss: target, display: target, sourceType: 'lexicon' };
  }
  if (EXTENDED_SIGNABLE_SET.has(up)) {
    const isMocap = ['HELLO', 'YOU', 'WHERE', 'APPLE'].includes(up);
    return { gloss: up, display: up, sourceType: isMocap ? 'mocap' : 'lexicon' };
  }
  const baseSpell = isProperName ? originalWord : lemma;
  const cleanAlpha = baseSpell.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return { gloss: `#${cleanAlpha}`, display: `#${cleanAlpha}`, sourceType: 'fingerspell' };
}

function splitSentences(rawText) {
  const parts = [];
  const regex = /[^.!?]+[.!?]*/g;
  let match;
  while ((match = regex.exec(rawText)) !== null) {
    const chunk = match[0].trim();
    if (chunk) parts.push(chunk);
  }
  return parts.length ? parts : [rawText.trim()];
}

function translateSingleClause(rawClause, clauseIdx) {
  let working = rawClause.trim();
  const hasQuestionMark = /\?\s*$/.test(working);
  const hasExclamation = /!\s*$/.test(working) && !hasQuestionMark;

  const appliedRules = [];
  const eduNotes = [];
  let forcedQuestionMode = null;

  // Preserve original surface tokens for visual strikethrough alignment
  const surfaceWords = working.match(/[A-Za-z0-9']+[.!?]?/g) || [];

  // Apply multi-word conversational idioms
  for (const rule of PHRASE_REWRITES) {
    if (rule.re.test(working)) {
      if (rule.checkNextVerb) {
        // Distinguish "going to learn" (future WILL) vs "going to school" (place GO SCHOOL)
        working = working.replace(/\bgoing\s+to\s+([a-z]+)\b/gi, (full, nextW) => {
          const nextLower = nextW.toLowerCase();
          if (PLACE_COMPLEMENTS.has(nextLower) || ARTICLES.has(nextLower)) return full;
          appliedRules.push(rule.note);
          return `will ${nextW}`;
        });
      } else {
        working = working.replace(rule.re, rule.replacement);
        appliedRules.push(rule.note);
        if (rule.forceQuestion) forcedQuestionMode = rule.forceQuestion;
      }
    }
    rule.re.lastIndex = 0;
  }

  // Expand contractions
  for (const [re, exp] of CONTRACTIONS) {
    if (re.test(working)) {
      working = working.replace(re, exp);
    }
    re.lastIndex = 0;
  }

  const rawTokens = working
    .replace(/[.!?]+$/g, '')
    .replace(/[^\w\s'-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  if (rawTokens.length === 0) {
    return null;
  }

  // Analyze tokens
  const items = rawTokens.map((tok, i) => {
    const lower = tok.toLowerCase();
    const lemma = lemmatizeWord(lower);
    // Detect proper name: capitalized mid-sentence or immediately after "name is" / "name"
    const prevLower = i > 0 ? rawTokens[i - 1].toLowerCase() : '';
    const prev2Lower = i > 1 ? rawTokens[i - 2].toLowerCase() : '';
    const afterNameIntro =
      (prevLower === 'name' || (prev2Lower === 'name' && PRESENT_BE.has(prevLower))) ||
      (clauseIdx >= 0 && i >= 2 && rawTokens[i - 2].toLowerCase() === 'i' && rawTokens[i - 1].toLowerCase() === 'am' && /^[A-Z][a-z]+$/.test(tok) && !EXTENDED_SIGNABLE_SET.has(lemma.toUpperCase()) && !SYNONYM_TO_LEXICON[lemma]);
    const midSentenceCap =
      i > 0 &&
      /^[A-Z][a-z]{1,18}$/.test(tok) &&
      !WH_WORDS.has(lower) &&
      !TIME_WORDS.has(lower) &&
      lower !== 'i' &&
      !EXTENDED_SIGNABLE_SET.has(lemma.toUpperCase()) &&
      !SYNONYM_TO_LEXICON[lemma];

    return {
      index: i,
      raw: tok,
      lower,
      lemma,
      isProperName: Boolean(afterNameIntro || midSentenceCap),
    };
  });

  // Detect question structure even if user forgot trailing '?'
  const firstLower = items[0].lower;
  const startsWithWh = WH_WORDS.has(firstLower);
  const startsWithAuxQuestion =
    items.length >= 2 &&
    (DO_AUX.has(firstLower) || PRESENT_BE.has(firstLower) || PAST_BE.has(firstLower) || MODALS.has(firstLower)) &&
    ['you', 'he', 'she', 'they', 'we', 'i', 'your', 'my', 'there', 'anyone', 'everybody'].includes(items[1].lower);

  const isQuestion = Boolean(hasQuestionMark || forcedQuestionMode || startsWithWh || startsWithAuxQuestion);
  let questionKind = null;
  if (isQuestion) {
    const hasWhAnywhere = forcedQuestionMode === 'wh' || items.some((it) => WH_WORDS.has(it.lower));
    questionKind = hasWhAnywhere ? 'wh' : 'yn';
  }

  // Detect existential "There is / There are ..." -> HAVE
  let existentialReplaced = false;
  if (items.length >= 3 && items[0].lower === 'there' && (PRESENT_BE.has(items[1].lower) || PAST_BE.has(items[1].lower))) {
    items[0] = { ...items[0], lower: 'have', lemma: 'have', isProperName: false };
    items.splice(1, 1);
    existentialReplaced = true;
    appliedRules.push('existential-there-be -> HAVE');
  }

  // Detect passive voice ("The book is read by the teacher") — guard against blind copula deletion
  const hasByAgent = items.some((it, idx) => it.lower === 'by' && idx >= 2);

  const droppedWords = [];
  const kept = [];
  let hasNegation = false;
  let pendingIntensifier = false;
  let pendingCalm = false;
  let hasPerfectFinish = false;

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const next = items[i + 1] || null;
    const prev = items[i - 1] || null;

    if (FILLER_INTERJECTIONS.has(it.lower)) {
      droppedWords.push(it.raw);
      continue;
    }

    // Omit pleonastic / dummy "it" in time, weather, and copular state clauses ("What time is it?", "It is late")
    if (it.lower === 'it') {
      const clauseHasTime = items.some((x) => TIME_WORDS.has(x.lemma) || x.lemma === 'time');
      const isDummySubject = i === 0 && next && (PRESENT_BE.has(next.lower) || PAST_BE.has(next.lower));
      const isInvertedDummy = prev && (PRESENT_BE.has(prev.lower) || PAST_BE.has(prev.lower));
      if (clauseHasTime || isDummySubject || isInvertedDummy) {
        droppedWords.push(it.raw);
        appliedRules.push('omit-pleonastic-it');
        continue;
      }
    }

    // 1. Article omission (a / an / the)
    if (ARTICLES.has(it.lower) && !it.isProperName) {
      droppedWords.push(it.raw);
      appliedRules.push(`omit-article(${it.lower})`);
      continue;
    }

    // 2. Present/progressive copula omission (am / is / are / was / were before adj/noun/-ing)
    if ((PRESENT_BE.has(it.lower) || PAST_BE.has(it.lower)) && !existentialReplaced) {
      // Keep passive auxiliary note only if passive construction; for everyday active speech omit empty be
      if (!hasByAgent) {
        droppedWords.push(it.raw);
        appliedRules.push(`omit-copula(${it.lower})`);
        if (PAST_BE.has(it.lower) && !items.some((x) => TIME_WORDS.has(x.lemma))) {
          // Preserve past sense gently without signed 'was'
        }
        continue;
      }
    }

    // 3. Do-support omission vs. emphatic affirmative DO
    if (DO_AUX.has(it.lower)) {
      const nextIsNot = next && (next.lower === 'not' || next.lower === 'no' || next.lower === 'never');
      if (isQuestion || nextIsNot || i === 0) {
        droppedWords.push(it.raw);
        appliedRules.push(`omit-do-support(${it.lower})`);
        continue;
      }
      // Emphatic affirmative "I do like coffee" / "We do need help" -> boost tension on next verb!
      pendingIntensifier = true;
      appliedRules.push('emphatic-do -> [tense]');
      eduNotes.push(`Expressed emphatic "${it.raw}" through firmer signing tension rather than a separate helper word.`);
      continue;
    }

    // Coordinating "and" is normally omitted in everyday ASL (handled via slight pause/shift), while "or" signs as WHICH
    if (it.lower === 'and') {
      droppedWords.push(it.raw);
      appliedRules.push('omit-conjunction(and)');
      continue;
    }
    if (it.lower === 'or') {
      kept.push({ ...it, lower: 'which', lemma: 'which', isProperName: false, role: 'content', mod: null });
      appliedRules.push('disjunction(or -> WHICH)');
      continue;
    }

    // 4. Perfect auxiliary "have/has + participle" -> FINISH aspect at end
    if ((it.lower === 'have' || it.lower === 'has' || it.lower === 'had') && next && (next.raw.endsWith('ed') || next.raw.endsWith('en') || ['done', 'finished', 'eaten', 'gone', 'seen', 'been', 'met'].includes(next.lower))) {
      droppedWords.push(it.raw);
      hasPerfectFinish = true;
      appliedRules.push(`perfect-have(${it.lower}) -> FINISH`);
      continue;
    }

    // 5. Infinitival "to" & directional "go to <place>" omission
    if (it.lower === 'to') {
      const prevIsDesireOrVerb = prev && (DESIRE_INTENT_VERBS.has(prev.lemma) || COMMON_VERBS.has(prev.lemma));
      const nextIsVerb = next && COMMON_VERBS.has(next.lemma);
      const nextIsPlaceAfterGo = prev && ['go', 'come'].includes(prev.lemma) && next && (PLACE_COMPLEMENTS.has(next.lemma) || ARTICLES.has(next.lower));
      if ((prevIsDesireOrVerb && nextIsVerb) || nextIsPlaceAfterGo) {
        droppedWords.push(it.raw);
        appliedRules.push('omit-infinitive-or-locative-to');
        continue;
      }
      // Also omit empty prepositions in everyday short phrases like "at the store" -> STORE or keep if needed
      droppedWords.push(it.raw);
      continue;
    }

    // Drop lightweight grammatical prepositions in simple everyday phrases ("in the morning", "at home", "with me")
    if (['of', 'at', 'in', 'on', 'for'].includes(it.lower) && next && (TIME_WORDS.has(next.lemma) || PLACE_COMPLEMENTS.has(next.lemma) || ARTICLES.has(next.lower))) {
      droppedWords.push(it.raw);
      appliedRules.push(`omit-preposition(${it.lower})`);
      continue;
    }

    // Intensifier adverbs ("very", "really", "so") -> attach [tense] modifier
    if (INTENSIFIERS.has(it.lower)) {
      pendingIntensifier = true;
      appliedRules.push(`intensifier(${it.lower}) -> [tense] (CC71 boost)`);
      eduNotes.push(`Expressed "${it.raw}" through crisper, more emphatic signing tension rather than a separate filler sign.`);
      continue;
    }

    // Calm/slow manner adverbs ("slowly", "gently") -> attach [slow] modifier unless standalone verb
    if (CALM_ADVERBS.has(it.lower) && kept.length > 0) {
      pendingCalm = true;
      appliedRules.push(`manner(${it.lower}) -> [slow]`);
      eduNotes.push(`Expressed "${it.raw}" directly through a slower, calmer movement pace.`);
      continue;
    }

    // Track negation (preserve NEVER as its own distinct sign while keeping post-verbal negation + head shake)
    if (it.lower === 'not' || it.lower === 'never') {
      hasNegation = true;
      kept.push({ ...it, role: 'neg', lemma: it.lower, mod: null });
      continue;
    }
    if (it.lower === 'no' && items.length > 1) {
      hasNegation = true;
    }

    const mod = pendingIntensifier ? 'tense' : pendingCalm ? 'slow' : null;
    pendingIntensifier = false;
    pendingCalm = false;

    kept.push({ ...it, role: 'content', mod });
  }

  // Apply pending manner/intensifier to last content token if trailing (e.g. "Please repeat slowly")
  if (kept.length > 0 && (pendingIntensifier || pendingCalm)) {
    kept[kept.length - 1].mod = pendingIntensifier ? 'tense' : 'slow';
  }

  if (hasPerfectFinish && !kept.some((k) => k.lemma === 'finish')) {
    kept.push({ index: 999, raw: 'already', lower: 'finish', lemma: 'finish', isProperName: false, role: 'aspect', mod: null });
  }

  // --- Syntactic Reordering Stage (ZurichNLP guarded rules) ---

  // Rule A: Modal question subject-before-auxiliary ("Can you help me?" -> "YOU CAN HELP ME?")
  if (
    isQuestion &&
    kept.length >= 2 &&
    MODALS.has(kept[0].lower) &&
    ['you', 'i', 'we', 'they', 'he', 'she', 'me'].includes(kept[1].lower)
  ) {
    const modalTok = kept[0];
    const subjTok = kept[1];
    kept[0] = subjTok;
    kept[1] = modalTok;
    appliedRules.push(`subject-before-modal(${subjTok.raw} before ${modalTok.raw})`);
    eduNotes.push(`Placed subject ${subjTok.raw.toUpperCase()} before modal ${modalTok.raw.toUpperCase()} (ASL does not invert modals for questions).`);
  }

  // Rule B: Wh-Rightward Movement FIRST (before time fronting shifts index 0!), with Subject-WH & Embedded-Clause Guards
  let ordered = [...kept];
  const whIndex = ordered.findIndex((k) => WH_WORDS.has(k.lower));
  if (isQuestion && whIndex === 0 && ordered.length >= 2) {
    const origSecondLower = items[1]?.lower || '';
    const hadAuxAfterWh =
      PRESENT_BE.has(origSecondLower) ||
      PAST_BE.has(origSecondLower) ||
      DO_AUX.has(origSecondLower) ||
      MODALS.has(origSecondLower) ||
      origSecondLower === 'have' ||
      origSecondLower === 'has';

    const verbCount = ordered.filter((k) => COMMON_VERBS.has(k.lemma)).length;
    const isSubjectWh = (items[0].lower === 'who' || items[0].lower === 'what' || items[0].lower === 'which') && !hadAuxAfterWh && COMMON_VERBS.has(items[1]?.lemma || '');

    if (isSubjectWh) {
      appliedRules.push(`guard:wh-subject-in-situ(${ordered[0].lower.toUpperCase()})`);
      eduNotes.push(`Kept ${ordered[0].lower.toUpperCase()} at the start because it is the subject doing the action, while furrowing the eyebrows.`);
    } else if (verbCount <= 1 || forcedQuestionMode === 'wh') {
      const whBlock = ordered.slice(0, 1);
      const remainder = ordered.slice(1);
      if (remainder.length > 0) {
        ordered = [...remainder, ...whBlock];
        const movedLabel = whBlock[0].lower.toUpperCase();
        appliedRules.push(`wh-final(${movedLabel}) + CC21_BROW_FURROW`);
        eduNotes.push(`Moved question word ${movedLabel} to the end of the sentence and furrowed the eyebrows.`);
      }
    } else {
      appliedRules.push('guard:complex-clause-wh-preserved');
    }
  }

  // Rule C: Temporal Frame Fronting (Time-Topic-Comment), with mental-verb object guard ("I remember yesterday" stays SVO!)
  const hasMemoryVerbWithoutOtherObj =
    ordered.some((k) => MEMORY_VERBS.has(k.lemma)) &&
    ordered.filter((k) => !TIME_WORDS.has(k.lemma) && !['i', 'me', 'you', 'we', 'they', 'he', 'she'].includes(k.lower) && !MEMORY_VERBS.has(k.lemma)).length === 0;

  if (!hasMemoryVerbWithoutOtherObj) {
    const timeTokens = [];
    const restTokens = [];
    for (const k of ordered) {
      if (TIME_WORDS.has(k.lemma) && !k.isProperName) {
        timeTokens.push(k);
      } else {
        restTokens.push(k);
      }
    }
    if (timeTokens.length > 0 && ordered[0] !== timeTokens[0]) {
      ordered = [...timeTokens, ...restTokens];
      appliedRules.push(`temporal-frame-first(${timeTokens.map((t) => t.lemma.toUpperCase()).join(' ')})`);
      eduNotes.push(`Moved time word ${timeTokens.map((t) => t.lemma.toUpperCase()).join(' ')} to the start so the time frame is established first.`);
    }
    // If an explicit future time topic (TOMORROW, TONIGHT, LATER, SOON) already establishes future tense, drop redundant WILL
    const hasExplicitFutureTopic = timeTokens.some((t) => ['tomorrow', 'tonight', 'later', 'soon'].includes(t.lemma));
    if (hasExplicitFutureTopic && ordered.length > 2) {
      ordered = ordered.filter((k) => k.lemma !== 'will');
    }
  } else {
    appliedRules.push('guard:preserved-temporal-object-after-memory-verb');
  }

  // Rule D: Post-verbal Negation ("I do not like coffee" / "I don't understand" -> place NOT/NO after predicate with head shake)
  const negTokens = ordered.filter((k) => k.role === 'neg');
  if (negTokens.length > 0) {
    const nonNeg = ordered.filter((k) => k.role !== 'neg');
    ordered = [...nonNeg, negTokens[0]];
    appliedRules.push('post-verbal-negation + CC22_HEAD_YAW');
    eduNotes.push(`Placed negation ${negTokens[0].lemma.toUpperCase()} at the end of the action with a synchronized head shake.`);
  }

  // Deduplicate adjacent identical glosses and EAT+FOOD mouth-tap cognate doublets
  const resolvedTokens = [];
  const hasEatVerb = ordered.some((k) => k.lemma === 'eat');
  for (const k of ordered) {
    const res = resolveGlossAndSource(k.lemma, k.raw, k.isProperName);
    if (hasEatVerb && res.gloss === 'FOOD') {
      continue;
    }
    const prev = resolvedTokens[resolvedTokens.length - 1];
    if (prev && prev.gloss === res.gloss && !res.gloss.startsWith('#')) {
      if (k.mod && !prev.mod) prev.mod = k.mod;
      continue;
    }
    resolvedTokens.push({
      ...res,
      rawWord: k.raw,
      lemma: k.lemma,
      mod: k.mod,
    });
  }

  if (resolvedTokens.length === 0) {
    resolvedTokens.push({ gloss: 'HELLO', display: 'HELLO', sourceType: 'mocap', rawWord: rawClause, lemma: 'hello', mod: null });
  }

  // Attach sentence-level punctuation & non-manual modifiers to final token for sequence_parser.js
  const lastTok = resolvedTokens[resolvedTokens.length - 1];
  const mods = [];
  if (lastTok.mod) mods.push(lastTok.mod);

  let facialType = 'statement';
  if (questionKind === 'wh') {
    lastTok.punct = '?';
    if (!WH_WORDS.has(lastTok.lemma)) mods.push('wh?');
    facialType = 'wh';
  } else if (questionKind === 'yn') {
    lastTok.punct = '?';
    mods.push('yn?');
    facialType = 'yn';
  } else if (hasNegation) {
    if (!['NO', 'NOT'].includes(lastTok.gloss)) mods.push('shake');
    else mods.push('shake');
    facialType = 'neg';
  } else if (hasExclamation) {
    lastTok.punct = '!';
    facialType = 'emphasis';
  } else if (resolvedTokens.some((t) => ['HELLO', 'WELCOME', 'THANK_YOU', 'NICE', 'HAPPY'].includes(t.gloss))) {
    if (!resolvedTokens[0].mod) resolvedTokens[0].mod = 'warm';
    facialType = 'warm';
  }
  lastTok.finalMods = mods;

  if (droppedWords.length > 0) {
    const previewDropped = droppedWords.slice(0, 4).map((w) => `"${w}"`).join(', ');
    eduNotes.unshift(`Skipped English helper ${droppedWords.length === 1 ? 'word' : 'words'} (${previewDropped}) — ASL signs core meaning directly.`);
  }
  if (questionKind === 'yn') {
    eduNotes.push('Kept Subject-Verb-Object order and raised the eyebrows to ask a Yes/No question.');
  }

  return {
    surfaceWords,
    droppedWords,
    resolvedTokens,
    appliedRules,
    eduNotes,
    facialType,
  };
}

const FACIAL_LABELS = {
  wh: { label: 'Furrowed Brows (Wh-Question)', cc: 'CH3 CC21_BROW_FURROW=118 · Inquisitive Gaze' },
  yn: { label: 'Raised Brows (Yes/No Question)', cc: 'CH3 CC20_BROW_RAISE=114 · Forward Head Nod' },
  neg: { label: 'Head Shake (Negation)', cc: 'CH3 CC22_HEAD_YAW Oscillation · Negation Cue' },
  emphasis: { label: 'Crisp Emphatic Expression', cc: 'CH2 CC71_TENSION=108 · Crisp Muscular Arrest' },
  warm: { label: 'Warm Friendly Expression', cc: 'CH3 CC20_BROW_RAISE=84 + Pleasant Mouth Curve' },
  statement: { label: 'Calm Statement Expression', cc: 'CH3 Neutral Baseline (64) · Natural Blink & Gaze' },
};

export function translateEnglishToASL(inputText) {
  const cleanedInput = String(inputText ?? '').trim();
  if (!cleanedInput) {
    throw new Error('Please type or speak an English word or everyday sentence first.');
  }
  if (cleanedInput.length > 260) {
    throw new Error('Keep everyday sentences concise (under 260 characters) for clear signing.');
  }
  if (!/[a-zA-Z0-9]/.test(cleanedInput)) {
    throw new Error('Include at least one English word or number to translate into ASL.');
  }

  const clauses = splitSentences(cleanedInput);
  const clauseResults = clauses
    .map((c, idx) => translateSingleClause(c, idx))
    .filter(Boolean);

  if (clauseResults.length === 0) {
    throw new Error('No signable English words were found in that input.');
  }

  const allTokens = [];
  const allDropped = [];
  const allRules = [];
  const allEduNotes = [];
  let dominantFace = 'statement';

  for (const cr of clauseResults) {
    allDropped.push(...cr.droppedWords);
    allRules.push(...cr.appliedRules);
    for (const n of cr.eduNotes) {
      if (!allEduNotes.includes(n)) allEduNotes.push(n);
    }
    if (cr.facialType !== 'statement') dominantFace = cr.facialType;

    cr.resolvedTokens.forEach((tok, idx) => {
      const isLast = idx === cr.resolvedTokens.length - 1;
      const punct = isLast && tok.punct ? tok.punct : '';
      const modList = isLast && tok.finalMods ? tok.finalMods : (tok.mod ? [tok.mod] : []);
      const modSuffix = modList.length ? ` [${modList.join(' ')}]` : '';
      allTokens.push({
        gloss: tok.gloss,
        display: `${tok.display}${punct}`,
        rawWord: tok.rawWord,
        sourceType: tok.sourceType,
        stepExpr: `${tok.gloss}${punct}${modSuffix}`,
      });
    });
  }

  if (allEduNotes.length === 0) {
    allEduNotes.push('Direct Subject-Verb-Object mapping: English and ASL share the same natural word order here!');
  }

  const sequenceText = allTokens.map((t) => t.stepExpr).join(' -> ');
  const compiled = compileSequenceText(sequenceText);
  const faceMeta = FACIAL_LABELS[dominantFace] || FACIAL_LABELS.statement;

  const signedCount = allTokens.filter((t) => t.sourceType !== 'fingerspell').length;
  const spelledCount = allTokens.filter((t) => t.sourceType === 'fingerspell').length;

  return {
    english: cleanedInput,
    sequenceText,
    compiled,
    tokens: allTokens,
    droppedWords: allDropped,
    eduNotes: allEduNotes.slice(0, 4),
    facialCue: faceMeta.label,
    facialCC: faceMeta.cc,
    signedCount,
    spelledCount,
    ruleTrace: allRules.length
      ? `${allRules.join(' → ')} | ${faceMeta.cc} | .smid=${compiled.byteLen} B`
      : `SVO direct mapping | ${faceMeta.cc} | .smid=${compiled.byteLen} B`,
  };
}
