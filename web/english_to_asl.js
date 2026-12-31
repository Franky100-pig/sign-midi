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
  'go', 'come', 'eat', 'drink', 'see', 'know', 'think', 'buy', 'teach', 'write', 'read',
  'speak', 'say', 'talk', 'tell', 'have', 'finish', 'fall', 'meet', 'understand', 'wait',
  'work', 'learn', 'study', 'live', 'help', 'want', 'need', 'like', 'love', 'stop', 'sign',
  'call', 'visit', 'open', 'prepare', 'arrive', 'leave', 'deposit', 'remember',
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
    const isMocap = ['HELLO', 'YOU', 'WHERE', 'APPLE', 'GO'].includes(syn);
    return { gloss: syn, display: syn, sourceType: isMocap ? 'mocap' : 'lexicon' };
  }
  const up = lemma.toUpperCase();
  if (EVERYDAY_EXTRA_ALIASES[up]) {
    const target = EVERYDAY_EXTRA_ALIASES[up];
    return { gloss: target, display: target, sourceType: 'lexicon' };
  }
  if (EXTENDED_SIGNABLE_SET.has(up)) {
    const isMocap = ['HELLO', 'YOU', 'WHERE', 'APPLE', 'GO'].includes(up);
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

