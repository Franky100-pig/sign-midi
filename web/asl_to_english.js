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
    if (!upper || upper === '[UNKNOWN]' || upper === 'UNKNOWN') continue;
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

export function resolveFacialGrammar(options = {}, embeddedCue = null, tokens = []) {
  const explicit = options.facialCue && options.facialCue !== 'auto' ? options.facialCue : null;
  const cc20 = Number(options.cc?.cc20 ?? (options.blendshapes ? 64 + 63 * (options.blendshapes.browInnerUp || 0) : 64));
  const cc21 = Number(options.cc?.cc21 ?? (options.blendshapes ? 64 + 63 * (((options.blendshapes.browDownLeft || 0) + (options.blendshapes.browDownRight || 0)) * 0.5) : 64));
  const headShakeScore = Number(options.headShake ?? (options.cc?.cc22 ? Math.abs(options.cc.cc22 - 64) / 63 : 0));

  const hasWhWord = tokens.some((t) => WH_WORDS.has(t.gloss));
  const hasChoiceWhich = tokens.some((t, i) => t.gloss === 'WHICH' && i > 0 && i < tokens.length - 1);
  const hasManualNot = tokens.some((t) => t.gloss === 'NOT' || t.gloss === 'NONE' || t.gloss === 'NEVER');

  let cue = explicit || embeddedCue || 'neutral';
  if (!explicit) {
    if (cc21 >= 86) cue = 'brow_furrow';
    else if (cc20 >= 86) cue = 'brow_raise';
    else if (headShakeScore >= 0.45) cue = 'head_shake';
    else if (cue === 'question_auto') {
      cue = (hasWhWord && !hasChoiceWhich) ? 'brow_furrow' : 'brow_raise';
    } else if (hasWhWord && !hasChoiceWhich && cue === 'neutral') {
      cue = 'brow_furrow';
    } else if (hasManualNot && cue === 'neutral') {
      cue = 'head_shake';
    }
  }

  const labelMap = {
    neutral: 'Neutral Statement Face',
    brow_raise: 'Raised Brows (Yes/No Question · CC20)',
    brow_furrow: 'Furrowed Brows (Wh-Question · CC21)',
    head_shake: 'Head Shake (Negation · CC22)',
  };

  return {
    cue,
    label: labelMap[cue] || labelMap.neutral,
    isWhQuestion: cue === 'brow_furrow' || (hasWhWord && !hasChoiceWhich),
    isYesNoQuestion: cue === 'brow_raise' || hasChoiceWhich,
    isNegative: cue === 'head_shake' || hasManualNot,
  };
}

function splitIntoClauses(tokens) {
  if (tokens.length <= 1) return [tokens];
  const clauses = [];
  let cur = [];

  for (let i = 0; i < tokens.length; i++) {
    const g = tokens[i].gloss;
    const next = tokens[i + 1]?.gloss;
    const prev = cur[cur.length - 1]?.gloss;

    // Standalone greeting at start before a subject
    if (cur.length === 1 && (cur[0].gloss === 'HELLO' || cur[0].gloss === 'YES' || cur[0].gloss === 'NO') && g !== 'PLEASE') {
      clauses.push(cur);
      cur = [tokens[i]];
      continue;
    }

    // "NICE MEET YOU" tail clause
    if (g === 'NICE' && next === 'MEET' && cur.length > 0) {
      clauses.push(cur);
      cur = [tokens[i]];
      continue;
    }

    // Detect start of a second clause when a subject pronoun follows an adjective/adverb/intransitive completion
    const isSubjCandidate = Boolean(PRONOUN_SUBJ[g]);
    const prevTakesPronounObj = prev && (VERB_TABLE[prev] || prev === 'WITH' || prev === 'FOR' || prev === 'TO');
    const curHasPredicate = cur.some((t) => VERB_TABLE[t.gloss] || ADJECTIVE_PREDICATES.has(t.gloss) || POSSESSABLE_NOUNS.has(t.gloss));
    if (isSubjCandidate && cur.length >= 2 && curHasPredicate && !prevTakesPronounObj) {
      clauses.push(cur);
      cur = [tokens[i]];
      continue;
    }

    cur.push(tokens[i]);
  }
  if (cur.length) clauses.push(cur);
  return clauses;
}

function isThirdSingular(subjEng) {
  const s = (subjEng || '').toLowerCase();
  if (!s || s === 'i' || s === 'you' || s === 'you all' || s === 'we' || s === 'they') return false;
  return true;
}

function beForm(subjEng, tense) {
  const s = (subjEng || '').toLowerCase();
  if (tense === 'past') {
    return (s === 'you' || s === 'you all' || s === 'we' || s === 'they') ? 'were' : 'was';
  }
  if (s === 'i') return 'am';
  if (s === 'you' || s === 'you all' || s === 'we' || s === 'they') return 'are';
  return 'is';
}

function renderObjectToken(g, prevVerb) {
  if (g.startsWith('#')) return formatFingerspelled(g);
  if (PRONOUN_OBJ[g]) return PRONOUN_OBJ[g];
  if (ADJECTIVE_PREDICATES.has(g)) {
    if (g === 'SLOW' && prevVerb === 'SIGN') return 'slower';
    if (g === 'FAST' && prevVerb === 'SIGN') return 'faster';
    return g.toLowerCase();
  }
  const np = NOUN_PHRASES[g];
  if (np) {
    if ((prevVerb === 'GO' || prevVerb === 'COME') && np.bareLoc) return np.bareLoc;
    return np.det || g.toLowerCase();
  }
  return g.toLowerCase();
}

function reconstructClause(clauseTokens, facial, notes, traceSteps, isLastClause = true) {
  const glosses = clauseTokens.map((t) => t.gloss);
  const key = glosses.join(' ');

  // 1. Direct everyday conversational idioms
  if (key === 'HELLO') return 'Hello!';
  if (key === 'THANK_YOU' || key === 'THANKS') return 'Thank you!';
  if (key === 'YES') return 'Yes.';
  if (key === 'NO') return 'No.';
  if (key === 'SORRY' || key === 'ME SORRY') return "I'm sorry.";
  if (key === 'PLEASE') return 'Please.';
  if (key === 'PLEASE AGAIN' || key === 'AGAIN PLEASE') {
    notes.push('Expanded polite repetition sign pair PLEASE + AGAIN into a natural spoken request.');
    return 'Could you please repeat that?';
  }
  if (key === 'NICE MEET YOU') {
    notes.push('Restored English greeting idiom "Nice to meet you!"');
    return 'Nice to meet you!';
  }
  if (key === 'YOU HOW' || key === 'HOW YOU') {
    notes.push('Restored English copula "are" in greeting "How are you?"');
    return 'How are you?';
  }
  if (key === 'TIME WHAT' || key === 'NOW TIME WHAT') {
    notes.push('Moved Wh-word WHAT to the front and added dummy subject "it is".');
    return 'What time is it?';
  }

  let working = [...glosses];
  let politePlease = false;
  if (working.includes('PLEASE')) {
    politePlease = true;
    working = working.filter((g) => g !== 'PLEASE');
    if (working.length === 0) return 'Please.';
  }

  // 2. Extract Time-Topic-Comment temporal frame
  let timeInfo = null;
  let hasFinish = false;
  working = working.filter((g) => {
    if (!timeInfo && TIME_ADVERBS[g]) {
      timeInfo = { gloss: g, ...TIME_ADVERBS[g] };
      return false;
    }
    if (g === 'FINISH' || g === 'DONE') {
      hasFinish = true;
      return false;
    }
    return true;
  });
  if (timeInfo) {
    notes.push(`Moved fronted ASL time topic ${timeInfo.gloss} to natural English clause end ("${timeInfo.text}") and adjusted verb tense.`);
    traceSteps.push(`TIME_SHIFT(${timeInfo.gloss}->${timeInfo.tense})`);
  }
  if (hasFinish) {
    notes.push('Converted ASL completive marker FINISH into English past/completed aspect.');
    traceSteps.push('ASPECT(FINISH->past/perfect)');
  }

  // 3. Negation extraction (manual NOT/NEVER or non-manual head shake on final/single clause)
  let hasNever = false;
  let manualNot = false;
  working = working.filter((g) => {
    if (g === 'NEVER') { hasNever = true; return false; }
    if (g === 'NOT' || g === 'NONE') { manualNot = true; return false; }
    return true;
  });
  const negated = hasNever || manualNot || (isLastClause && facial.isNegative && !facial.isWhQuestion && !facial.isYesNoQuestion);
  if (negated) {
    notes.push(
      manualNot
        ? 'Moved post-verbal ASL negation NOT before the English verb with auxiliary support.'
        : 'Applied non-manual head shake (CC22) to form a negative English sentence.'
    );
    traceSteps.push(manualNot ? 'NEG_RESTORE(post-NOT->aux+not)' : 'NMM_NEG(head_shake->not)');
  }

  // 4. Alternative choice question: X WHICH Y -> X or Y
  const whichIdx = working.indexOf('WHICH');
  let isChoiceOr = false;
  if (whichIdx > 0 && whichIdx < working.length - 1) {
    working[whichIdx] = 'OR_CONJ';
    isChoiceOr = true;
    notes.push('Converted ASL contrastive choice sign WHICH between two nouns into English "or".');
    traceSteps.push('CHOICE_BRIDGE(A WHICH B -> A or B)');
  }

  // 5. Wh-word extraction & Subject-Wh vs Object/Adjunct-Wh detection
  let whWord = null;
  let whIsSubject = false;
  const whIdx = working.findIndex((g) => WH_WORDS.has(g));
  if (whIdx !== -1) {
    whWord = working[whIdx];
    const firstVerbIdx = working.findIndex((g) => Boolean(VERB_TABLE[g]));
    // In "WHO CALL YOU", WHO precedes CALL with no subject before it -> Subject-WH!
    if (whWord === 'WHO' && whIdx === 0 && firstVerbIdx === 1) {
      whIsSubject = true;
    }
    working.splice(whIdx, 1);
    if (!whIsSubject && whIdx > 0) {
      notes.push(`Moved clause-final ASL question sign ${whWord} back to the start of the English question.`);
      traceSteps.push(`WH_FRONT(${whWord})`);
    }
  }

  // 6. Collapse possessive sequences like ME + NAME -> MY_POSS:NAME
  const collapsed = [];
  for (let i = 0; i < working.length; i++) {
    const cur = working[i];
    const nxt = working[i + 1];
    if (PRONOUN_POSS[cur] && nxt && POSSESSABLE_NOUNS.has(nxt)) {
      collapsed.push({ kind: 'np', text: `${PRONOUN_POSS[cur]} ${nxt.toLowerCase()}`, raw: nxt });
      i++;
    } else {
      collapsed.push({ kind: 'tok', raw: cur });
    }
  }

  // 7. Extract modal if present
  let modalGloss = null;
  const withoutModal = [];
  for (const item of collapsed) {
    if (item.kind === 'tok' && MODAL_MAP[item.raw] && !modalGloss) {
      modalGloss = item.raw;
    } else {
      withoutModal.push(item);
    }
  }

  // 8. Identify Subject, Main Verb, and Complements/Objects
  let subj = null;
  let verbGloss = null;
  let secondVerbGloss = null;
  const complements = [];

  if (whIsSubject) {
    subj = 'Who';
  }

  for (let i = 0; i < withoutModal.length; i++) {
    const item = withoutModal[i];
    if (!subj && i === 0) {
      if (item.kind === 'np') {
        subj = item.text;
        continue;
      }
      const g = item.raw;
      if (PRONOUN_SUBJ[g]) {
        subj = PRONOUN_SUBJ[g];
        continue;
      }
      // Imperative if starts directly with verb (e.g. PLEASE SIGN SLOW)
      if (!VERB_TABLE[g]) {
        subj = NOUN_PHRASES[g]?.det || (g.startsWith('#') ? formatFingerspelled(g) : g.toLowerCase());
        continue;
      }
    }

    if (item.kind === 'tok' && VERB_TABLE[item.raw]) {
      if (!verbGloss) {
        verbGloss = item.raw;
        continue;
      }
      if (!secondVerbGloss && VERB_TABLE[verbGloss]?.takesTo) {
        if (!(item.raw === 'HELP' && i === withoutModal.length - 1)) {
          secondVerbGloss = item.raw;
          continue;
        }
      }
    }
    complements.push(item);
  }

  const tense = timeInfo?.tense || (hasFinish ? 'past' : 'present');
  const timeSuffix = timeInfo ? ` ${timeInfo.text}` : '';
  const wantWhQuestion = Boolean(whWord) || (isLastClause && facial.isWhQuestion && Boolean(whWord));
  const wantYesNoQuestion = !whWord && (isChoiceOr || (isLastClause && facial.isYesNoQuestion) || (modalGloss === 'CAN' && politePlease));

  // Build complement phrase string
  const compParts = [];
  for (const c of complements) {
    if (c.kind === 'np') compParts.push(c.text);
    else if (c.raw === 'OR_CONJ') compParts.push('or');
    else compParts.push(renderObjectToken(c.raw, secondVerbGloss || verbGloss));
  }
  if (secondVerbGloss) {
    const v2 = VERB_TABLE[secondVerbGloss].base;
    compParts.unshift(`to ${v2}`);
  }
  const compStr = compParts.join(' ').replace(/\s+/g, ' ').trim();

  // Case A: Imperative (no subject, starts with verb, e.g. PLEASE SIGN SLOW / WAIT)
  if (!subj && verbGloss) {
    const baseV = VERB_TABLE[verbGloss].base;
    const body = [politePlease ? 'please' : '', negated ? `do not ${baseV}` : baseV, compStr, timeInfo?.text || '']
      .filter(Boolean)
      .join(' ');
    return `${capFirst(body)}.`;
  }

  // Case B: Copular clause (no lexical verb: e.g. ME TIRED, BATHROOM WHERE, ME NAME #FRANKY)
  if (!verbGloss) {
    const subjStr = subj || 'it';
    const be = beForm(subjStr, tense === 'present_prog' ? 'present' : tense);
    notes.push(`Restored omitted English linking verb "${be}" (ASL expresses state/identity without "am/is/are").`);
    traceSteps.push(`COPULA_INSERT(${be})`);

    if (whWord) {
      const whText = capFirst(whWord.toLowerCase());
      const pred = compStr ? ` ${compStr}` : '';
      return `${whText} ${be} ${subjStr}${pred}${timeSuffix}?`;
    }
    if (wantYesNoQuestion) {
      if (facial.cue === 'brow_raise') {
        notes.push('Raised eyebrows (CC20) turned this ASL statement order into an English Yes/No question.');
        traceSteps.push('NMM_YN_INVERT(CC20->Yes/No?)');
      }
      const negStr = negated ? ' not' : '';
      const pred = compStr ? ` ${compStr}` : '';
      return `${capFirst(be)} ${subjStr}${negStr}${pred}${timeSuffix}?`;
    }
    const negWord = hasNever ? 'never' : (negated ? 'not' : '');
    const pred = [negWord, compStr].filter(Boolean).join(' ');
    return `${capFirst(subjStr)} ${be}${pred ? ` ${pred}` : ''}${timeSuffix}.`;
  }

  // Case C: Verbal clause (with or without Modal)
  const vInfo = VERB_TABLE[verbGloss];
  const s3 = isThirdSingular(subj);
  const pleaseMid = politePlease ? 'please ' : '';

  // C1: Subject-WH question ("Who called you yesterday?")
  if (whIsSubject) {
    let vForm = vInfo.past;
    if (tense === 'future') vForm = `will ${vInfo.base}`;
    else if (tense === 'present') vForm = vInfo.s3;
    const body = ['Who', negated ? `did not ${vInfo.base}` : vForm, compStr].filter(Boolean).join(' ');
    return `${body}${timeSuffix}?`;
  }

  // C2: Object/Adjunct Wh-Question ("Where are you going tomorrow?", "What do you want?")
  if (whWord) {
    const whEng = capFirst(whWord.toLowerCase());
    if (modalGloss === 'CAN') {
      return `${whEng} can ${subj} ${pleaseMid}${vInfo.base}${compStr ? ` ${compStr}` : ''}${timeSuffix}?`;
    }
    if ((tense === 'future' || tense === 'present_prog') && vInfo.dynamic) {
      const be = beForm(subj, 'present');
      return `${whEng} ${be} ${subj} ${vInfo.prog}${compStr ? ` ${compStr}` : ''}${timeSuffix}?`;
    }
    if (tense === 'future') {
      return `${whEng} will ${subj} ${vInfo.base}${compStr ? ` ${compStr}` : ''}${timeSuffix}?`;
    }
    if (tense === 'past') {
      return `${whEng} did ${subj} ${vInfo.base}${compStr ? ` ${compStr}` : ''}${timeSuffix}?`;
    }
    const aux = s3 ? 'does' : 'do';
    return `${whEng} ${aux} ${subj} ${vInfo.base}${compStr ? ` ${compStr}` : ''}${timeSuffix}?`;
  }

  // C3: Yes/No Question ("Can you please sign slower?", "Do you want coffee or water?")
  if (wantYesNoQuestion) {
    if (facial.cue === 'brow_raise' && !isChoiceOr) {
      notes.push('Raised eyebrows (CC20) triggered English Yes/No auxiliary inversion.');
      traceSteps.push('NMM_YN_INVERT(CC20->Aux+Subj)');
    }
    if (modalGloss === 'CAN') {
      return `Can ${subj} ${pleaseMid}${vInfo.base}${compStr ? ` ${compStr}` : ''}${timeSuffix}?`;
    }
    if (modalGloss === 'WILL' || (tense === 'future' && !vInfo.dynamic)) {
      return `Will ${subj} ${pleaseMid}${vInfo.base}${compStr ? ` ${compStr}` : ''}${timeSuffix}?`;
    }
    if ((tense === 'future' || tense === 'present_prog') && vInfo.dynamic) {
      const be = beForm(subj, 'present');
      return `${capFirst(be)} ${subj} ${vInfo.prog}${compStr ? ` ${compStr}` : ''}${timeSuffix}?`;
    }
    if (tense === 'past') {
      return `Did ${subj} ${vInfo.base}${compStr ? ` ${compStr}` : ''}${timeSuffix}?`;
    }
    const aux = s3 ? 'Does' : 'Do';
    return `${aux} ${subj} ${vInfo.base}${compStr ? ` ${compStr}` : ''}${timeSuffix}?`;
  }

  // C4: Declarative (affirmative or negative)
  if (modalGloss) {
    const modText = MODAL_MAP[modalGloss];
    if (negated) {
      const negMod = modalGloss === 'CAN' ? 'cannot' : (modalGloss === 'WILL' ? 'will not' : `do not ${modText}`);
      return `${capFirst(subj)} ${negMod} ${pleaseMid}${vInfo.base}${compStr ? ` ${compStr}` : ''}${timeSuffix}.`;
    }
    return `${capFirst(subj)} ${modText} ${pleaseMid}${vInfo.base}${compStr ? ` ${compStr}` : ''}${timeSuffix}.`;
  }

  if (negated) {
    if (hasNever) {
      const vf = tense === 'past' ? vInfo.past : (s3 ? vInfo.s3 : vInfo.base);
      return `${capFirst(subj)} never ${vf}${compStr ? ` ${compStr}` : ''}${timeSuffix}.`;
    }
    if (tense === 'past') {
      return `${capFirst(subj)} didn't ${vInfo.base}${compStr ? ` ${compStr}` : ''}${timeSuffix}.`;
    }
    if (tense === 'future') {
      return `${capFirst(subj)} won't ${vInfo.base}${compStr ? ` ${compStr}` : ''}${timeSuffix}.`;
    }
    const dont = s3 ? "doesn't" : "don't";
    return `${capFirst(subj)} ${dont} ${vInfo.base}${compStr ? ` ${compStr}` : ''}${timeSuffix}.`;
  }

  if (hasFinish && !timeInfo) {
    const haveAux = s3 ? 'has' : 'have';
    return `${capFirst(subj)} ${haveAux} already ${vInfo.part}${compStr ? ` ${compStr}` : ''}.`;
  }
  if (tense === 'past') {
    return `${capFirst(subj)} ${vInfo.past}${compStr ? ` ${compStr}` : ''}${timeSuffix}.`;
  }
  if (tense === 'future') {
    if (vInfo.dynamic && timeInfo?.gloss === 'TOMORROW') {
      const be = beForm(subj, 'present');
      return `${capFirst(subj)} ${be} ${vInfo.prog}${compStr ? ` ${compStr}` : ''}${timeSuffix}.`;
    }
    return `${capFirst(subj)} will ${vInfo.base}${compStr ? ` ${compStr}` : ''}${timeSuffix}.`;
  }
  if (tense === 'present_prog' && vInfo.dynamic) {
    const be = beForm(subj, 'present');
    return `${capFirst(subj)} ${be} ${vInfo.prog}${compStr ? ` ${compStr}` : ''}${timeSuffix}.`;
  }

  const vf = s3 ? vInfo.s3 : vInfo.base;
  return `${capFirst(subj)} ${pleaseMid}${vf}${compStr ? ` ${compStr}` : ''}${timeSuffix}.`;
}

/**
 * Synchronous (<1ms) Plan A deterministic ASL Gloss + Facial Grammar -> Natural English engine.
 */
export function reconstructEnglishFromASL(input, options = {}) {
  const { tokens, embeddedCue } = parseInputTokens(input);
  if (!tokens.length) {
    return {
      tokens: [],
      english: '',
      facialCue: 'Neutral Statement Face',
      facialKey: 'neutral',
      eduNotes: ['Sign in front of the camera, play a library clip, or tap sign tokens above to reconstruct English.'],
      ruleTrace: 'Plan A: awaiting sign tokens',
      engine: 'Plan A (Deterministic Inverse Grammar)',
    };
  }

  const facial = resolveFacialGrammar(options, embeddedCue, tokens);
  const clauses = splitIntoClauses(tokens);
  const notes = [];
  const traceSteps = [];

  const sentences = clauses.map((cl, idx) =>
    reconstructClause(cl, facial, notes, traceSteps, idx === clauses.length - 1)
  );

  const dedupNotes = [...new Set(notes)];
  if (!dedupNotes.length) {
    dedupNotes.push('Direct SVO everyday clause — restored natural English capitalization and punctuation.');
  }

  const english = sentences.join(' ').replace(/\s+/g, ' ').trim();
  const avgConf = tokens.reduce((s, t) => s + (t.confidence ?? 0.95), 0) / tokens.length;

  return {
    tokens,
    english,
    facialCue: facial.label,
    facialKey: facial.cue,
    confidence: Number(avgConf.toFixed(2)),
    eduNotes: dedupNotes,
    ruleTrace: `Plan A Inverse Grammar [${tokens.map((t) => t.gloss).join(' -> ')} | face=${facial.cue}] => ${traceSteps.length ? traceSteps.join(' -> ') : 'SVO_DIRECT'} => "${english}"`,
    engine: 'Plan A (Deterministic Inverse Grammar)',
  };
}

/**
 * Async wrapper that runs Plan A immediately and optionally delegates to a registered
 * Plan B neural refiner (e.g. Transformers.js quantized T5/Flan-T5 worker) when enabled.
 */
export async function reconstructEnglishAsync(input, options = {}) {
  const base = reconstructEnglishFromASL(input, options);
  if (options.usePlanB && planBRefiner && base.tokens.length > 0) {
    const refined = await planBRefiner(base);
    if (typeof refined === 'string' && refined.trim()) {
      return {
        ...base,
        planAEnglish: base.english,
        english: refined.trim(),
        engine: 'Plan A + Plan B Neural Refiner',
      };
    }
  }
  return base;
}
