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
    else if (headShakeScore >= 0.32) cue = 'head_shake';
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
    isNegative: cue === 'head_shake' || headShakeScore >= 0.32 || hasManualNot,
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

