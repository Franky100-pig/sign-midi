// SignMIDI Direction B (Plan A + Plan B Hook):
// Deterministic <1ms ASL Gloss + Non-Manual Facial Grammar -> Natural Everyday English
// Reverses Time-Topic-Comment fronting, Wh-rightward movement, post-verbal negation,
// and restores English copulas, do-support, tense/aspect inflections, articles, and prepositions.
// Also exposes registerPlanBRefiner() / reconstructEnglishAsync() so an optional browser
// Seq2Seq model (e.g. Transformers.js quantized Flan-T5-Small) can plug in seamlessly.

const WH_WORDS = new Set(['WHERE', 'WHAT', 'WHO', 'WHEN', 'WHY', 'HOW', 'WHICH']);
const TIME_ADVERBS = {
  YESTERDAY: { text: 'yesterday', tense: 'past' },
  TOMORROW: { text: 'tomorrow', tense: 'future' },
  LATER: { text: 'later', tense: 'future' },
  SOON: { text: 'soon', tense: 'future' },
  NOW: { text: 'right now', tense: 'present_prog' },
  TODAY: { text: 'today', tense: 'present_prog' },
  TONIGHT: { text: 'tonight', tense: 'future' },
  MORNING: { text: 'this morning', tense: 'present' },
  NIGHT: { text: 'tonight', tense: 'future' },
};

const PRONOUN_SUBJ = {
  ME: 'I', I: 'I', 'IX-1': 'I',
  YOU: 'you', 'IX-2': 'you', YALL: 'you all',
  HE: 'he', 'IX-3': 'he', SHE: 'she', IT: 'it',
  WE: 'we', US: 'we', THEY: 'they',
};

const PRONOUN_OBJ = {
  ME: 'me', I: 'me', 'IX-1': 'me',
  YOU: 'you', 'IX-2': 'you', YALL: 'you all',
  HE: 'him', 'IX-3': 'him', SHE: 'her', IT: 'it',
  WE: 'us', THEY: 'them',
};

const PRONOUN_POSS = {
  ME: 'my', I: 'my', 'IX-1': 'my', MY: 'my',
  YOU: 'your', 'IX-2': 'your', YOUR: 'your',
  HE: 'his', SHE: 'her', WE: 'our', THEY: 'their',
};

const POSSESSABLE_NOUNS = new Set([
  'NAME', 'MOTHER', 'MOM', 'FATHER', 'DAD', 'FAMILY', 'SISTER', 'BROTHER',
  'FRIEND', 'TEACHER', 'SCHOOL', 'BOOK', 'PHONE',
]);

const ADJECTIVE_PREDICATES = new Set([
  'TIRED', 'SICK', 'FINE', 'GOOD', 'BAD', 'HAPPY', 'SAD', 'DEAF', 'HEARING',
  'READY', 'SORRY', 'HUNGRY', 'THIRSTY', 'BUSY', 'SLOW', 'FAST', 'EASY', 'EARLY',
]);

const MODAL_MAP = {
  CAN: 'can',
  MUST: 'have to',
  WILL: 'will',
  SHOULD: 'should',
};

const VERB_TABLE = {
  GO: { base: 'go', s3: 'goes', past: 'went', part: 'gone', prog: 'going', dynamic: true },
  COME: { base: 'come', s3: 'comes', past: 'came', part: 'come', prog: 'coming', dynamic: true },
  EAT: { base: 'eat', s3: 'eats', past: 'ate', part: 'eaten', prog: 'eating', dynamic: true },
  DRINK: { base: 'drink', s3: 'drinks', past: 'drank', part: 'drunk', prog: 'drinking', dynamic: true },
  WANT: { base: 'want', s3: 'wants', past: 'wanted', part: 'wanted', prog: 'wanting', dynamic: false, takesTo: true },
  NEED: { base: 'need', s3: 'needs', past: 'needed', part: 'needed', prog: 'needing', dynamic: false, takesTo: true },
  LIKE: { base: 'like', s3: 'likes', past: 'liked', part: 'liked', prog: 'liking', dynamic: false, takesTo: true },
  LOVE: { base: 'love', s3: 'loves', past: 'loved', part: 'loved', prog: 'loving', dynamic: false, takesTo: true },
  UNDERSTAND: { base: 'understand', s3: 'understands', past: 'understood', part: 'understood', prog: 'understanding', dynamic: false },
  KNOW: { base: 'know', s3: 'knows', past: 'knew', part: 'known', prog: 'knowing', dynamic: false },
  REMEMBER: { base: 'remember', s3: 'remembers', past: 'remembered', part: 'remembered', prog: 'remembering', dynamic: false },
  THINK: { base: 'think', s3: 'thinks', past: 'thought', part: 'thought', prog: 'thinking', dynamic: false },
  SEE: { base: 'see', s3: 'sees', past: 'saw', part: 'seen', prog: 'seeing', dynamic: false },
  LOOK: { base: 'look', s3: 'looks', past: 'looked', part: 'looked', prog: 'looking', dynamic: true },
  HELP: { base: 'help', s3: 'helps', past: 'helped', part: 'helped', prog: 'helping', dynamic: false },
  WAIT: { base: 'wait', s3: 'waits', past: 'waited', part: 'waited', prog: 'waiting', dynamic: true },
  SIGN: { base: 'sign', s3: 'signs', past: 'signed', part: 'signed', prog: 'signing', dynamic: true },
  READ: { base: 'read', s3: 'reads', past: 'read', part: 'read', prog: 'reading', dynamic: true },
  WRITE: { base: 'write', s3: 'writes', past: 'wrote', part: 'written', prog: 'writing', dynamic: true },
  BUY: { base: 'buy', s3: 'buys', past: 'bought', part: 'bought', prog: 'buying', dynamic: true },
  LIVE: { base: 'live', s3: 'lives', past: 'lived', part: 'lived', prog: 'living', dynamic: false },
  WORK: { base: 'work', s3: 'works', past: 'worked', part: 'worked', prog: 'working', dynamic: true },
  LEARN: { base: 'learn', s3: 'learns', past: 'learned', part: 'learned', prog: 'learning', dynamic: true, takesTo: true },
  STUDY: { base: 'study', s3: 'studies', past: 'studied', part: 'studied', prog: 'studying', dynamic: true },
  MEET: { base: 'meet', s3: 'meets', past: 'met', part: 'met', prog: 'meeting', dynamic: false },
  CALL: { base: 'call', s3: 'calls', past: 'called', part: 'called', prog: 'calling', dynamic: false },
  LEAVE: { base: 'leave', s3: 'leaves', past: 'left', part: 'left', prog: 'leaving', dynamic: true },
  HAVE: { base: 'have', s3: 'has', past: 'had', part: 'had', prog: 'having', dynamic: false },
  STOP: { base: 'stop', s3: 'stops', past: 'stopped', part: 'stopped', prog: 'stopping', dynamic: false },
  TEACH: { base: 'teach', s3: 'teaches', past: 'taught', part: 'taught', prog: 'teaching', dynamic: true },
  SAY: { base: 'say', s3: 'says', past: 'said', part: 'said', prog: 'saying', dynamic: false },
};

const NOUN_PHRASES = {
  BATHROOM: { det: 'the bathroom', bareLoc: 'to the bathroom' },
  RESTROOM: { det: 'the restroom', bareLoc: 'to the restroom' },
  STORE: { det: 'the store', bareLoc: 'to the store' },
  SCHOOL: { det: 'school', bareLoc: 'to school' },
  HOME: { det: 'home', bareLoc: 'home' },
  HERE: { det: 'here', bareLoc: 'here' },
  THERE: { det: 'there', bareLoc: 'there' },
  COFFEE: { det: 'coffee' },
  WATER: { det: 'water' },
  APPLE: { det: 'an apple' },
  BOOK: { det: 'a book' },
  TIME: { det: 'time' },
  NAME: { det: 'name' },
  MOTHER: { det: 'mother' },
  FATHER: { det: 'father' },
  FAMILY: { det: 'family' },
  SISTER: { det: 'sister' },
  BROTHER: { det: 'brother' },
  FRIEND: { det: 'a friend', bare: 'friend' },
  TEACHER: { det: 'the teacher', bare: 'teacher' },
  ONE: { det: 'one' },
  TWO: { det: 'two' },
  THREE: { det: 'three' },
  FOUR: { det: 'four' },
  FIVE: { det: 'five' },
};

let planBRefiner = null;

/**
 * Register an optional Plan B neural seq2seq refiner (e.g. Transformers.js T5/Flan-T5 worker).
 */
export function registerPlanBRefiner(fn) {
  planBRefiner = typeof fn === 'function' ? fn : null;
}

export function hasPlanBRefiner() {
  return Boolean(planBRefiner);
}

function capFirst(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function formatFingerspelled(raw) {
  const letters = raw.replace(/^#/, '').replace(/-/g, '').toLowerCase();
  if (!letters) return '';
  return letters.charAt(0).toUpperCase() + letters.slice(1);
}

function parseInputTokens(input) {
  let rawItems = [];
  if (typeof input === 'string') {
    rawItems = input
      .split(/\s*(?:->|→|,|\s+)\s*/)
      .filter(Boolean)
      .map((s) => ({ gloss: s }));
  } else if (Array.isArray(input)) {
    rawItems = input.map((item) => (typeof item === 'string' ? { gloss: item } : { ...item }));
  }

  let embeddedCue = null;
  const cleaned = [];

  for (const item of rawItems) {
    let g = String(item.gloss || '').trim();
    if (!g) continue;
    if (/^\[(.+)\]$/.test(g)) {
      const tag = g.slice(1, -1).toLowerCase();
      if (tag === 'wh?') embeddedCue = 'brow_furrow';
      else if (tag === 'yn?') embeddedCue = embeddedCue || 'brow_raise';
      else if (tag === 'shake') embeddedCue = 'head_shake';
      continue;
    }
    if (g.endsWith('?')) {
      g = g.slice(0, -1);
      embeddedCue = embeddedCue || 'question_auto';
    } else if (g.endsWith('!')) {
      g = g.slice(0, -1);
    }
    const upper = g.toUpperCase();
    if (!upper) continue;
    cleaned.push({
      gloss: upper,
      confidence: Number.isFinite(item.confidence) ? item.confidence : 0.95,
    });
  }

  // Coalesce consecutive single-letter fingerspelled tokens (#F, #R, #A -> #FRA)
  const merged = [];
  for (const tok of cleaned) {
    const isSingleSpell = /^#[A-Z]$/.test(tok.gloss) || (/^[A-Z]$/.test(tok.gloss) && tok.gloss !== 'I');
    const prev = merged[merged.length - 1];
    if (isSingleSpell && prev && prev.isSpelled) {
      prev.gloss = '#' + prev.gloss.replace(/^#/, '') + tok.gloss.replace(/^#/, '');
      prev.confidence = Math.min(prev.confidence, tok.confidence);
    } else if (isSingleSpell) {
      merged.push({
        gloss: '#' + tok.gloss.replace(/^#/, ''),
        confidence: tok.confidence,
        isSpelled: true,
      });
    } else if (tok.gloss.startsWith('#')) {
      merged.push({
        gloss: '#' + tok.gloss.slice(1).replace(/[^A-Z0-9]/g, ''),
        confidence: tok.confidence,
        isSpelled: true,
      });
    } else {
      merged.push({ ...tok, isSpelled: false });
    }
  }

  return { tokens: merged, embeddedCue };
}

