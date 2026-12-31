function reconstructClause(clauseTokens, facial, notes, traceSteps, isLastClause = true) {
  const glosses = clauseTokens.map((t) => t.gloss);
  const key = glosses.join(' ');

  // 1. Direct everyday conversational idioms
  if (key === 'HELLO') return 'Hello!';
  if (key === 'THANK_YOU' || key === 'THANKS') return 'Thank you!';
  if (key === 'YES') return 'Yes.';
  if (key === 'NO') return 'No.';
  if (key === 'SORRY' || key === 'ME SORRY') return "I'm sorry.";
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
