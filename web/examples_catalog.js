// Curated Worked Examples Catalog for SignMIDI:
// 35 Common ASL Words (grouped into 6 learner-friendly families with Minimal Pairs)
// + 14 Complete Grammatical ASL Sentences (Legato coarticulation + CH2/CH3 envelopes).

// Helper to synthesize realistic DBA-like human CH2 kinematics (CC11 speed + CC71 tension + CC74 arc)
function buildNoteSpeedCC(tickOn, duration, peakCC11 = 112, attackPct = 34, holdPct = 28, tensionCC71 = 68, arcCC74 = 64) {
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
    { tick: tickOn, cc_number: 71, value: 58 },
    { tick: atkEnd, cc_number: 71, value: tensionCC71 },
    { tick: end, cc_number: 71, value: 56 },
    { tick: tickOn, cc_number: 74, value: 64 },
    { tick: Math.round((atkEnd + holdStart) / 2), cc_number: 74, value: arcCC74 },
    { tick: end, cc_number: 74, value: 64 },
  ];
}

function defaultKinematicsForSpec(spec) {
  const vel = spec.velocity ?? 78;
  const tension = spec.cc71 ?? (vel >= 88 ? 108 : vel <= 68 ? 38 : 70);
  const arc = spec.cc74 ?? (spec.gloss === 'WELCOME' ? 24 : spec.movement === 2 ? 98 : 64);
  return { tension, arc };
}

function makeSingleWordScore(spec) {
  const baseDur = spec.duration ?? 420;
  const dur = Math.round(baseDur * 1.72); // Spacious, calm human signing duration (~1.4s - 1.7s)
  const scaleT = (t) => Math.round((t / baseDur) * dur);
  const scaledExtra = spec.extraCC
    ? spec.extraCC.map((c) => ({ ...c, tick: scaleT(c.tick) }))
    : [
        { tick: 0, cc_number: 20, value: 64 },
        { tick: dur, cc_number: 20, value: 64 },
        { tick: 0, cc_number: 21, value: 64 },
        { tick: dur, cc_number: 21, value: 64 },
      ];
  const { tension, arc } = defaultKinematicsForSpec(spec);
  const cc = [
    ...buildNoteSpeedCC(0, dur, spec.peakCC11 ?? 106, spec.attack_pct ?? 34, spec.hold_pct ?? 30, tension, arc),
    ...scaledExtra,
  ];
  return {
    format_version: 1,
    language: 'ASL',
    ppqn: 480,
    lexicon: [{ lex_id: 0, asl_lex_code: spec.code, gloss: spec.gloss }],
    notes: [{
      tick_on: 0,
      duration: dur,
      channel: 0,
      lex_id: 0,
      sign_type: spec.sign_type,
      selected_fingers: spec.mask,
      flexion: spec.flexion,
      major_location: spec.location,
      minor_location: spec.minor ?? 0,
      movement_type: spec.movement,
      velocity: spec.velocity ?? 78,
      attack_pct: spec.attack_pct ?? 32,
      hold_pct: spec.hold_pct ?? 28,
    }],
    controls: cc,
  };
}

// Lookup dictionary of word phonological profiles reused when assembling multi-word sentences
export const WORD_PROFILES = {
  // 1. Greetings & Courtesy (6)
  HELLO: {
    id: 'w-hello',
    gloss: 'HELLO',
    english: 'Hello / Hi',
    subtitle: 'Greeting · Temple Salute',
    category: 'Greetings & Courtesy',
    code: 'H_01_054',
    sourceBadge: 'CC0 Optical Mocap',
    sign_type: 0, mask: 31, flexion: 2, location: 0, minor: 2, movement: 1,
    velocity: 84, attack_pct: 30, hold_pct: 26, peakCC11: 116, duration: 440,
    choreography: 'Bring a flat open hand to your right temple and sweep it outward like a friendly salute.',
    eduTip: 'Keep your fingers together in a flat palm and pair the salute with a warm, welcoming raise of your eyebrows.',
    insight: 'Anchored at MajorLocation = HEAD (0) with a crisp outward STRAIGHT (1) stroke and warm slight brow lift (CC20 = 96).',
    extraCC: [
      { tick: 0, cc_number: 20, value: 72 }, { tick: 220, cc_number: 20, value: 96 }, { tick: 440, cc_number: 20, value: 68 },
      { tick: 0, cc_number: 21, value: 64 }, { tick: 440, cc_number: 21, value: 64 },
    ],
  },
  WELCOME: {
    id: 'w-welcome',
    gloss: 'WELCOME',
    english: 'Welcome',
    subtitle: 'Courtesy · Inward Scoop',
    category: 'Greetings & Courtesy',
    code: 'W_01_021',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 0, mask: 30, flexion: 2, location: 1, minor: 4, movement: 2,
    velocity: 70, attack_pct: 36, hold_pct: 30, peakCC11: 102, duration: 440, cc71: 34, cc74: 24,
    choreography: 'Start with an open upturned palm out to the side, then sweep it smoothly inward toward your chest as if inviting someone in.',
    eduTip: 'Relax your wrist so the hand scoops gently inward rather than chopping stiffly — just like gesturing "come on in!"',
    insight: 'Demonstrates Movement = CURVED (2) with relaxed fluid tension (CC71 = 34) and concave underhand scoop (CC74 = 24).',
    extraCC: [
      { tick: 0, cc_number: 20, value: 74 }, { tick: 240, cc_number: 20, value: 98 }, { tick: 440, cc_number: 20, value: 68 },
    ],
  },
  THANK: {
    id: 'w-thank',
    gloss: 'THANK',
    english: 'Thank you',
    subtitle: 'Courtesy · Chin-to-Addressee',
    category: 'Greetings & Courtesy',
    code: 'T_01_019',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 0, mask: 30, flexion: 2, location: 0, minor: 6, movement: 1,
    velocity: 74, attack_pct: 34, hold_pct: 32, peakCC11: 104, duration: 420,
    choreography: 'Touch the fingertips of your flat open hand to your chin, then move your hand forward toward the person you are thanking.',
    eduTip: 'Start right at the chin (not over the eyes or forehead) and let your palm open warmly toward the other person.',
    insight: 'Directional politeness sign originating at the chin (HEAD = 0, minor = 6) with a warm held finish.',
    extraCC: [
      { tick: 0, cc_number: 20, value: 70 }, { tick: 200, cc_number: 20, value: 94 }, { tick: 420, cc_number: 20, value: 66 },
      { tick: 100, cc_number: 23, value: 28 }, { tick: 360, cc_number: 23, value: 0 },
    ],
  },
  PLEASE: {
    id: 'w-please',
    gloss: 'PLEASE',
    english: 'Please',
    subtitle: 'Polite Request · Chest Circle',
    category: 'Greetings & Courtesy',
    pairBadge: 'Minimal Pair ↔ SORRY',
    code: 'P_02_044',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 0, mask: 30, flexion: 2, location: 1, minor: 1, movement: 3,
    velocity: 66, attack_pct: 38, hold_pct: 24, peakCC11: 96, duration: 460,
    choreography: 'Place your flat open palm against the center of your chest and rub in a smooth circle.',
    eduTip: 'Compare with SORRY: both signs circle over the heart in the exact same spot — flat open hand means PLEASE, while a closed fist means SORRY!',
    insight: 'MINIMAL PAIR with SORRY: Location (TRUNK=1) and Movement (CIRCLE=3) are 100% identical — only Handshape changes from Flat (mask=30, flex=2) to Fist (flex=4)!',
  },
  SORRY: {
    id: 'w-sorry',
    gloss: 'SORRY',
    english: 'Sorry / Apologize',
    subtitle: 'Apology · Fist on Heart',
    category: 'Greetings & Courtesy',
    pairBadge: 'Minimal Pair ↔ PLEASE',
    code: 'S_03_081',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 0, mask: 1, flexion: 4, location: 1, minor: 1, movement: 3,
    velocity: 64, attack_pct: 38, hold_pct: 26, peakCC11: 92, duration: 460,
    choreography: 'Make a closed fist (thumb resting on the side) and rub it in a gentle circle over your heart with an apologetic expression.',
    eduTip: 'Your face carries half the meaning here: knit your eyebrows slightly to show genuine apology, otherwise the fist alone looks neutral.',
    insight: 'MINIMAL PAIR with PLEASE: Flipping just 1 byte (fingers_and_flexion: 0xF2 → 0x0C) + subtle CC21 brow knit turns "Please" into "Sorry"!',
    extraCC: [
      { tick: 0, cc_number: 21, value: 74 }, { tick: 230, cc_number: 21, value: 106 }, { tick: 460, cc_number: 21, value: 70 },
    ],
  },
  NICE: {
    id: 'w-nice',
    gloss: 'NICE',
    english: 'Nice / Clean / Glad',
    subtitle: 'Courtesy · Smooth Palm Slide',
    category: 'Greetings & Courtesy',
    code: 'N_01_038',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 3, mask: 30, flexion: 2, location: 3, minor: 1, movement: 1,
    velocity: 74, attack_pct: 34, hold_pct: 26, peakCC11: 104, duration: 400,
    choreography: 'Hold your non-dominant palm flat facing up, and slide your dominant flat palm smoothly forward across it.',
    eduTip: 'Picture wiping a table clean in one smooth stroke — this same sign means both "nice" (as in "nice to meet you") and "clean".',
    insight: 'Asymmetrical same-handshape sign (SignType = 3) anchored on the non-dominant HAND (3).',
  },

  // 2. People & Social (6)
  ME: {
    id: 'w-me',
    gloss: 'ME',
    english: 'I / Me',
    subtitle: '1st-Person Pronoun',
    category: 'People & Social',
    pairBadge: 'Minimal Pair ↔ YOU',
    code: 'IX_1',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 0, mask: 2, flexion: 0, location: 1, minor: 0, movement: 1,
    velocity: 76, attack_pct: 28, hold_pct: 36, peakCC11: 108, duration: 360,
    choreography: 'Extend your index finger and point inward to touch the center of your own chest.',
    eduTip: 'Pronouns in ASL are wonderfully intuitive: pointing to your chest is "I / me", and pointing forward is "you"!',
    insight: 'First-person pronominal index (IX-1): mask=2 (Index only), MajorLocation = TRUNK (1).',
  },
  YOU: {
    id: 'w-you',
    gloss: 'YOU',
    english: 'You',
    subtitle: '2nd-Person Pronoun',
    category: 'People & Social',
    pairBadge: 'Minimal Pair ↔ ME',
    code: 'IX_2',
    sourceBadge: 'CC0 Optical Mocap',
    sign_type: 0, mask: 2, flexion: 0, location: 4, minor: 0, movement: 1,
    velocity: 78, attack_pct: 32, hold_pct: 38, peakCC11: 114, duration: 380,
    choreography: 'Extend your index finger crisply forward toward the person you are talking to and hold briefly.',
    eduTip: 'Keep your eyes on the person you are pointing to — eye contact works together with pointing in ASL.',
    insight: 'Compare with ME: identical handshape byte (mask=2, flex=0), changing only MajorLocation from TRUNK (1) to NEUTRAL_SPACE (4)!',
  },
  YALL: {
    id: 'w-yall',
    gloss: 'YALL',
    english: 'Everyone / All of you',
    subtitle: 'Plural Pronoun · Sweeping Arc',
    category: 'People & Social',
    code: 'IX_PL',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 0, mask: 3, flexion: 0, location: 4, minor: 2, movement: 2,
    velocity: 78, attack_pct: 34, hold_pct: 28, peakCC11: 108, duration: 450, cc74: 96,
    choreography: 'Sweep your open pointing hand in a horizontal arc across the space in front of you to include the whole group.',
    eduTip: 'While a single point means "you" (one person), sweeping across an arc includes everybody in the room ("all of you").',
    insight: 'Pluralizes pronominal pointing by replacing a single point with a sweeping CURVED (2) arc (CC74 = 96) across neutral space.',
    extraCC: [
      { tick: 0, cc_number: 20, value: 72 }, { tick: 220, cc_number: 20, value: 88 }, { tick: 450, cc_number: 20, value: 68 },
    ],
  },
  FRIEND: {
    id: 'w-friend',
    gloss: 'FRIEND',
    english: 'Friend',
    subtitle: 'Social · Interlocking Index',
    category: 'People & Social',
    code: 'F_02_063',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 3, mask: 2, flexion: 1, location: 3, minor: 2, movement: 6,
    velocity: 80, attack_pct: 30, hold_pct: 24, peakCC11: 110, duration: 460,
    choreography: 'Curve both index fingers like little hooks, link them together, then flip hands and link them the other way.',
    eduTip: 'Think of two close friends linking arms together — Use 0.5× slow speed and Hand Close-up to watch the hooked index fingers!',
    insight: 'Iconic hooked-index flexion (mask=2, Flexion = BENT = 1) with two-handed interlocking contact.',
  },
  MEET: {
    id: 'w-meet',
    gloss: 'MEET',
    english: 'Meet',
    subtitle: 'Social · Two People Approaching',
    category: 'People & Social',
    code: 'M_01_052',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 2, mask: 2, flexion: 0, location: 4, minor: 0, movement: 1,
    velocity: 78, attack_pct: 34, hold_pct: 34, peakCC11: 110, duration: 400,
    choreography: 'Hold both index fingers upright facing each other (like two people standing) and bring them together in front of your chest.',
    eduTip: 'Each upright index finger represents one person walking up to meet the other face to face!',
    insight: 'Visual classifier metaphor encoded as SignType = 2 (SYMMETRICAL_SIMULTANEOUS) + upright Index (mask=2).',
  },
  NAME: {
    id: 'w-name',
    gloss: 'NAME',
    english: 'Name',
    subtitle: 'Identity · Crossed Two-Finger Tap',
    category: 'People & Social',
    code: 'N_01_014',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 3, mask: 6, flexion: 2, location: 3, minor: 3, movement: 4,
    velocity: 82, attack_pct: 28, hold_pct: 28, peakCC11: 112, duration: 420,
    choreography: 'Extend your index and middle fingers stuck together on both hands, and tap the top pair twice across the bottom pair.',
    eduTip: 'Keep your index and middle fingers pressed flat together like an "H" shape, forming a little X as they tap.',
    insight: 'Uses mask=6 (Index + Middle = 2 + 4) in FLAT adduction (flexion=2) tapping on the base hand.',
  },

  // 3. Feelings & Evaluation (5)
  HAPPY: {
    id: 'w-happy',
    gloss: 'HAPPY',
    english: 'Happy / Glad',
    subtitle: 'Emotion · Upward Chest Brush',
    category: 'Feelings & Evaluation',
    code: 'H_01_022',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 2, mask: 30, flexion: 2, location: 1, minor: 1, movement: 3,
    velocity: 80, attack_pct: 32, hold_pct: 26, peakCC11: 110, duration: 440, cc74: 92,
    choreography: 'Brush open flat hands upward over your chest twice in a light, joyful circular motion while smiling.',
    eduTip: 'Think of happiness bubbling up from your chest — always brush UPWARD (brushing downward changes the feeling completely).',
    insight: 'Upward chest brush (MajorLocation = TRUNK, Movement = CIRCLE) paired with bright CC20 brow lift (peak = 98).',
    extraCC: [
      { tick: 0, cc_number: 20, value: 76 }, { tick: 220, cc_number: 20, value: 98 }, { tick: 440, cc_number: 20, value: 72 },
    ],
  },
  LOVE: {
    id: 'w-love',
    gloss: 'LOVE',
    english: 'Love / Care',
    subtitle: 'Emotion · Crossed Arms on Heart',
    category: 'Feelings & Evaluation',
    code: 'L_02_041',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 2, mask: 0, flexion: 4, location: 1, minor: 1, movement: 0,
    velocity: 68, attack_pct: 40, hold_pct: 42, peakCC11: 94, duration: 460, cc71: 42,
    choreography: 'Cross both closed fists warmly over the center of your chest as if hugging someone close to your heart.',
    eduTip: 'Hold the crossed-arm hug gently over your heart for a beat — rushing out of LOVE makes it look abrupt.',
    insight: 'Demonstrates Movement = NONE (0, sustained postural hold = 42%, soft CC71 = 42) with warm pleasant brow contour.',
    extraCC: [
      { tick: 0, cc_number: 20, value: 74 }, { tick: 240, cc_number: 20, value: 96 }, { tick: 460, cc_number: 20, value: 72 },
    ],
  },
  GOOD: {
    id: 'w-good',
    gloss: 'GOOD',
    english: 'Good / Well',
    subtitle: 'Evaluation · Chin to Open Palm',
    category: 'Feelings & Evaluation',
    pairBadge: 'Minimal Pair ↔ BAD',
    code: 'G_01_041',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 3, mask: 30, flexion: 2, location: 0, minor: 6, movement: 1,
    velocity: 76, attack_pct: 34, hold_pct: 28, peakCC11: 106, duration: 420,
    choreography: 'Touch your flat fingers to your chin, then lower the back of your hand gently into your upturned non-dominant palm.',
    eduTip: 'Compare with BAD: GOOD keeps the palm facing up as it settles warmly into your other hand; BAD flips the palm sharply face-down!',
    insight: 'MINIMAL PAIR with BAD: Starts at chin (HEAD=0) like THANK, landing palm-up on the base hand with pleasant CC20 = 90.',
    extraCC: [
      { tick: 0, cc_number: 20, value: 70 }, { tick: 210, cc_number: 20, value: 90 }, { tick: 420, cc_number: 20, value: 68 },
    ],
  },
  BAD: {
    id: 'w-bad',
    gloss: 'BAD',
    english: 'Bad / Wrong',
    subtitle: 'Evaluation · Chin Flip-Down',
    category: 'Feelings & Evaluation',
    pairBadge: 'Minimal Pair ↔ GOOD',
    code: 'B_01_018',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 0, mask: 30, flexion: 2, location: 0, minor: 6, movement: 1,
    velocity: 86, attack_pct: 28, hold_pct: 28, peakCC11: 114, duration: 420, cc71: 96,
    choreography: 'Touch your fingertips to your chin, then flip your palm sharply downward away from your face with a slight frown.',
    eduTip: 'Notice both the crisp downward flip of the wrist and the furrowed brow — as if spitting out something that tastes bad!',
    insight: 'Contrasts with GOOD via higher crispness (CC71 = 96), wrist pronation flip, and disapproving CC21 = 102 brow furrow.',
    extraCC: [
      { tick: 0, cc_number: 21, value: 74 }, { tick: 210, cc_number: 21, value: 102 }, { tick: 420, cc_number: 21, value: 70 },
    ],
  },
  WANT: {
    id: 'w-want',
    gloss: 'WANT',
    english: 'Want / Need',
    subtitle: 'Desire · Inward Claw Pull',
    category: 'Feelings & Evaluation',
    code: 'W_01_009',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 2, mask: 31, flexion: 3, location: 4, minor: 0, movement: 1,
    velocity: 82, attack_pct: 34, hold_pct: 28, peakCC11: 112, duration: 420, cc71: 86,
    choreography: 'Hold both hands out palms-up, then curl all ten fingers into curved claws as you pull both hands toward your waist.',
    eduTip: 'The stronger you want something, the firmer your curved fingers pull inward toward yourself!',
    insight: 'Showcases Flexion = CURVED (3) across all 5 digits (mask=31) with firm muscular pull (CC71 = 86).',
  },

  // 4. Mind & Classroom (5)
  KNOW: {
    id: 'w-know',
    gloss: 'KNOW',
    english: 'Know / Aware',
    subtitle: 'Cognition · Forehead Tap',
    category: 'Mind & Classroom',
    pairBadge: 'Head Cognition Cluster',
    code: 'K_01_011',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 0, mask: 30, flexion: 1, location: 0, minor: 1, movement: 1,
    velocity: 76, attack_pct: 30, hold_pct: 32, peakCC11: 106, duration: 380,
    choreography: 'Bend your four fingers slightly and tap your fingertips gently against the side of your forehead.',
    eduTip: 'ASL groups thinking words right at the forehead: KNOW uses bent fingers, THINK uses one index finger, and LEARN pulls from your palm to your head!',
    insight: 'COGNITIVE CLUSTER: Notice KNOW, THINK, and LEARN all carry MajorLocation = HEAD (0) — ASL spatially groups mental verbs at the forehead!',
  },
  THINK: {
    id: 'w-think',
    gloss: 'THINK',
    english: 'Think / Wonder',
    subtitle: 'Cognition · Temple Index Loop',
    category: 'Mind & Classroom',
    pairBadge: 'Head Cognition Cluster',
    code: 'T_02_033',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 0, mask: 2, flexion: 0, location: 0, minor: 1, movement: 3,
    velocity: 70, attack_pct: 34, hold_pct: 32, peakCC11: 98, duration: 400,
    choreography: 'Bring your single index finger up to your temple and make a small, thoughtful circle.',
    eduTip: 'Compare with KNOW: both touch the forehead, but THINK uses just a single index finger instead of four flat fingers.',
    insight: 'Minimal contrast with KNOW: keeps MajorLocation = HEAD (0), narrowing handshape from 4 fingers (mask=30) to 1 finger (mask=2).',
  },
  LEARN: {
    id: 'w-learn',
    gloss: 'LEARN',
    english: 'Learn / Study',
    subtitle: 'Cognition · Book-to-Forehead',
    category: 'Mind & Classroom',
    pairBadge: 'Head Cognition Cluster',
    code: 'L_01_027',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 4, mask: 31, flexion: 3, location: 0, minor: 1, movement: 1,
    velocity: 80, attack_pct: 36, hold_pct: 28, peakCC11: 112, duration: 480, cc74: 90,
    choreography: 'Hold your non-dominant palm open like a book, pick up an imaginary idea from it, and place it onto your forehead.',
    eduTip: 'One of the most visual signs in ASL: literally lifting knowledge off a book page and putting it into your mind!',
    insight: 'Textbook SignType = 4 (ASYMMETRICAL_DIFF_HANDSHAPE): passive flat base hand + active closing fingertips traveling in an upward arc (CC74 = 90) to HEAD (0)!',
  },
  SEE: {
    id: 'w-see',
    gloss: 'SEE',
    english: 'See / Look',
    subtitle: 'Perception · Sightline Vector',
    category: 'Mind & Classroom',
    code: 'S_01_049',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 0, mask: 6, flexion: 0, location: 0, minor: 3, movement: 1,
    velocity: 78, attack_pct: 30, hold_pct: 30, peakCC11: 108, duration: 400,
    choreography: 'Make a V-shape with your index and middle fingers near your eyes and move it straight forward toward what you see.',
    eduTip: 'Your two fingers represent your two eyes sending a line of sight straight out in front of you.',
    insight: 'Iconic sightline trajectory: mask=6 (two eyes) + MajorLocation = HEAD (eye zone) + STRAIGHT (1) outward vector.',
  },
  AGAIN: {
    id: 'w-again',
    gloss: 'AGAIN',
    english: 'Again / Repeat',
    subtitle: 'Classroom Essential · Arc into Palm',
    category: 'Mind & Classroom',
    code: 'A_01_031',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 4, mask: 30, flexion: 1, location: 3, minor: 1, movement: 2,
    velocity: 76, attack_pct: 34, hold_pct: 30, peakCC11: 106, duration: 430, cc74: 102,
    choreography: 'Hold your base palm open sideways, and arc the bent fingers of your dominant hand up and over so your fingertips touch the center of the palm.',
    eduTip: 'Super useful for learners! Combine PLEASE + AGAIN whenever you need someone to repeat a sign more slowly.',
    insight: 'Combines SignType = 4 base hand with a clear convex arc trajectory (Movement = CURVED, CC74 = 102) landing on MajorLocation = HAND (3).',
  },

  // 5. Everyday Actions & Things (9)
  GO: {
    id: 'w-go',
    gloss: 'GO',
    english: 'Go / Attend',
    subtitle: 'Motion · Two-Handed Forward Arc',
    category: 'Everyday Actions & Things',
    code: 'G_01_012',
    sourceBadge: '2H Symmetrical Mocap',
    sign_type: 2, mask: 2, flexion: 0, location: 4, minor: 2, movement: 2,
    velocity: 86, attack_pct: 38, hold_pct: 28, peakCC11: 118, duration: 440, cc74: 104,
    choreography: 'Hold both index fingers upright in front of your chest, then arc both hands forward together toward your destination.',
    eduTip: 'Both hands move together in a smooth forward rainbow arc, pointing to where you are going.',
    insight: 'Synthesized via YZ-plane quaternion reflection from CC0 optical mocap — demonstrating SignType = 2 + convex CC74 = 104 arc.',
  },
  STOP: {
    id: 'w-stop',
    gloss: 'STOP',
    english: 'Stop / Halt',
    subtitle: 'Action · Crisp Edge Chop',
    category: 'Everyday Actions & Things',
    code: 'S_02_064',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 4, mask: 30, flexion: 2, location: 3, minor: 1, movement: 1,
    velocity: 96, attack_pct: 22, hold_pct: 38, peakCC11: 122, duration: 400, cc71: 118,
    choreography: 'Bring the pinky edge of your flat dominant hand down sharply onto your flat upturned base palm and freeze.',
    eduTip: 'Notice how crisp and sudden the stop is — your hand arrests cleanly on your palm without bouncing.',
    insight: 'Showcases peak muscular tension (CC71 = 118, velocity = 96): high joint stiffness produces a decisive, zero-overshoot arrest.',
  },
  HELP: {
    id: 'w-help',
    gloss: 'HELP',
    english: 'Help / Assist',
    subtitle: 'Action · Base-Palm Support Lift',
    category: 'Everyday Actions & Things',
    code: 'H_01_068',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 4, mask: 1, flexion: 4, location: 3, minor: 0, movement: 1,
    velocity: 84, attack_pct: 32, hold_pct: 30, peakCC11: 114, duration: 440,
    choreography: 'Rest a closed thumb-up fist on your flat open base palm, and lift both hands upward together.',
    eduTip: 'Picture your flat bottom hand literally boosting and supporting your top hand upward!',
    insight: 'Classic asymmetrical base-hand verb: SignType = 4 + MajorLocation = HAND (3) + upward STRAIGHT lift.',
  },
  WORK: {
    id: 'w-work',
    gloss: 'WORK',
    english: 'Work / Job',
    subtitle: 'Action · Rhythmic Wrist Tap',
    category: 'Everyday Actions & Things',
    code: 'W_02_045',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 3, mask: 0, flexion: 4, location: 3, minor: 4, movement: 4,
    velocity: 92, attack_pct: 26, hold_pct: 20, peakCC11: 120, duration: 420, cc71: 98,
    choreography: 'Make fists with both hands facing down, and tap the wrist of your dominant fist twice against the back of your base wrist.',
    eduTip: 'Keep both fists facing the floor and tap firmly twice like hammering steady work.',
    insight: 'High percussive Velocity (92) + crisp CC71 = 98 + Movement = BACK_AND_FORTH (4) repeated contact.',
  },
  FINISH: {
    id: 'w-finish',
    gloss: 'FINISH',
    english: 'Finish / All done',
    subtitle: 'Aspect · Crisp Outward Flick',
    category: 'Everyday Actions & Things',
    code: 'F_01_039',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 2, mask: 31, flexion: 0, location: 4, minor: 0, movement: 6,
    velocity: 96, attack_pct: 24, hold_pct: 36, peakCC11: 124, duration: 420, cc71: 110,
    choreography: 'Hold both open 5-hands in front of your chest with palms facing you, then flick both wrists sharply outward.',
    eduTip: 'Means "all done!" or marks past completed actions (like "WORK + FINISH" = "I finished working").',
    insight: 'ASL Completive Aspect marker: sharp high-velocity wrist pronation (velocity=96, CC71=110) + decisive phrase-final hold.',
  },
  MORE: {
    id: 'w-more',
    gloss: 'MORE',
    english: 'More',
    subtitle: 'Quantity · Fingertip Tap',
    category: 'Everyday Actions & Things',
    code: 'M_02_018',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 2, mask: 31, flexion: 4, location: 4, minor: 0, movement: 4,
    velocity: 78, attack_pct: 30, hold_pct: 32, peakCC11: 108, duration: 400,
    choreography: 'Pinch the fingertips and thumb of each hand together into tapered bunches, and tap the fingertips of both hands together twice.',
    eduTip: 'One of the earliest and clearest signs taught to children and adult beginners alike — bring all fingertips neatly together.',
    insight: 'Symmetrical fingertip contact (SignType = 2) marking comparative quantity.',
  },
  FALL: {
    id: 'w-fall',
    gloss: 'FALL',
    english: 'Fall / Slip',
    subtitle: 'Motion · V-Legs Tumbling',
    category: 'Everyday Actions & Things',
    code: 'F_01_019',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 3, mask: 6, flexion: 0, location: 3, minor: 1, movement: 2,
    velocity: 84, attack_pct: 30, hold_pct: 28, peakCC11: 112, duration: 430, cc74: 94,
    choreography: 'Stand two fingers (like two legs) downward on your flat base palm, then flip them over so the knuckles land face-up.',
    eduTip: 'Your index and middle fingers act like tiny legs standing on the ground and suddenly slipping onto their back!',
    insight: 'Iconic ASL legs-classifier (mask=6) flipping onto MajorLocation = HAND (3) along a curved trajectory.',
  },
  APPLE: {
    id: 'w-apple',
    gloss: 'APPLE',
    english: 'Apple',
    subtitle: 'Food · Cheek Knuckle Twist',
    category: 'Everyday Actions & Things',
    code: 'A_03_054',
    sourceBadge: 'CC0 Optical Mocap',
    sign_type: 0, mask: 2, flexion: 1, location: 0, minor: 5, movement: 6,
    velocity: 78, attack_pct: 30, hold_pct: 28, peakCC11: 110, duration: 440,
    choreography: 'Bend your index finger into a knuckle hook, press the knuckle against your cheek, and twist your wrist twice.',
    eduTip: 'Notice your hand stays in one spot on your cheek — only your wrist twists in place!',
    insight: 'Illustrates Movement = INTERNAL (6): zero wrist translation through space — pure forearm/wrist pronation-supination twist!',
  },
  THREE: {
    id: 'w-three',
    gloss: 'THREE',
    english: 'Three (3)',
    subtitle: 'Number · Thumb + Index + Middle',
    category: 'Everyday Actions & Things',
    code: 'NUM_03',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 0, mask: 7, flexion: 0, location: 4, minor: 0, movement: 1,
    velocity: 74, attack_pct: 32, hold_pct: 36, peakCC11: 102, duration: 380,
    choreography: 'Extend your THUMB, INDEX, and MIDDLE fingers while folding your ring and pinky fingers down.',
    eduTip: 'Classic ASL tip: ASL "3" uses THUMB + INDEX + MIDDLE (not index + middle + ring, which means the letter "W" or number "6"!).',
    insight: 'Crucial ASL handshape distinction: mask = 7 (0b00111 = Thumb + Index + Middle), whereas 0b01110 would be W/6!',
  },

  // 6. Questions & Yes/No (4)
  YES: {
    id: 'w-yes',
    gloss: 'YES',
    english: 'Yes / Agree',
    subtitle: 'Affirmation · Nodding Fist',
    category: 'Questions & Yes/No',
    pairBadge: 'Minimal Pair ↔ NO',
    code: 'Y_01_004',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 0, mask: 0, flexion: 4, location: 4, minor: 1, movement: 4,
    velocity: 82, attack_pct: 28, hold_pct: 24, peakCC11: 112, duration: 380,
    choreography: 'Make a closed fist at shoulder height and bob your wrist up and down twice like a nodding head.',
    eduTip: 'Think of your fist as a little head nodding "yes!" — nod your own head slightly along with it.',
    insight: 'Wrist flexion mirrors affirmative head nod, paired with slight brow elevation (CC20 = 78).',
    extraCC: [
      { tick: 0, cc_number: 20, value: 78 }, { tick: 380, cc_number: 20, value: 70 },
    ],
  },
  NO: {
    id: 'w-no',
    gloss: 'NO',
    english: 'No / Not',
    subtitle: 'Negation · Finger Snap + Headshake',
    category: 'Questions & Yes/No',
    pairBadge: 'Minimal Pair ↔ YES',
    code: 'N_01_029',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 0, mask: 7, flexion: 4, location: 4, minor: 1, movement: 6,
    velocity: 88, attack_pct: 24, hold_pct: 28, peakCC11: 118, duration: 380, cc71: 102,
    choreography: 'Snap your index and middle fingers crisply shut against your thumb while shaking your head side to side.',
    eduTip: 'Try toggling "Facial Expression" OFF and ON below the stage to see how essential the headshake is for saying "No"!',
    insight: 'Showcases CH3 CC22 (Head Yaw) + crisp CC71 = 102: toggle NMF OFF vs ON to see the grammatical negation headshake!',
    extraCC: [
      { tick: 0, cc_number: 22, value: 64 }, { tick: 105, cc_number: 22, value: 26 },
      { tick: 245, cc_number: 22, value: 102 }, { tick: 380, cc_number: 22, value: 64 },
      { tick: 0, cc_number: 21, value: 82 }, { tick: 380, cc_number: 21, value: 70 },
    ],
  },
  WHERE: {
    id: 'w-where',
    gloss: 'WHERE',
    english: 'Where?',
    subtitle: 'Wh-Question · Index Wag + Furrow',
    category: 'Questions & Yes/No',
    code: 'W_02_088',
    sourceBadge: 'CC0 Optical Mocap',
    sign_type: 0, mask: 2, flexion: 0, location: 4, minor: 1, movement: 4,
    velocity: 80, attack_pct: 29, hold_pct: 36, peakCC11: 114, duration: 460,
    choreography: 'Hold one upright index finger in front of your shoulder and wag it side to side while furrowing your eyebrows.',
    eduTip: 'Grammar rule: For Who / What / Where / Why questions in ASL, ALWAYS lower (furrow) your eyebrows and lean slightly forward!',
    insight: 'In ASL, Wh-words (WHERE, WHAT, WHO) grammatically REQUIRE CC21 Brow Furrow (>90). Without CH3, it looks ungrammatical!',
    extraCC: [
      { tick: 0, cc_number: 21, value: 92 }, { tick: 200, cc_number: 21, value: 118 }, { tick: 460, cc_number: 21, value: 96 },
      { tick: 0, cc_number: 22, value: 60 }, { tick: 230, cc_number: 22, value: 70 }, { tick: 460, cc_number: 22, value: 64 },
    ],
  },
  WHAT: {
    id: 'w-what',
    gloss: 'WHAT',
    english: 'What?',
    subtitle: 'Wh-Question · Open Palms + Furrow',
    category: 'Questions & Yes/No',
    code: 'W_02_012',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 2, mask: 31, flexion: 0, location: 4, minor: 0, movement: 4,
    velocity: 78, attack_pct: 30, hold_pct: 34, peakCC11: 110, duration: 440,
    choreography: 'Hold both open hands palms-up in front of you and shake them slightly outward while furrowing your eyebrows.',
    eduTip: 'Keep your palms open and remember to furrow your eyebrows — raised eyebrows are for Yes/No questions, furrowed brows are for Wh-questions!',
    insight: 'Pairs SignType = 2 (two open palms) with CH3 CC21 = 116 Wh-question brow furrow + slight mouth morpheme (CC23).',
    extraCC: [
      { tick: 0, cc_number: 21, value: 90 }, { tick: 210, cc_number: 21, value: 116 }, { tick: 440, cc_number: 21, value: 94 },
      { tick: 80, cc_number: 23, value: 36 }, { tick: 380, cc_number: 23, value: 10 },
    ],
  },
};

export const WORKED_WORDS = [
  // 1. Greetings & Courtesy (6)
  WORD_PROFILES.HELLO,
  WORD_PROFILES.WELCOME,
  WORD_PROFILES.THANK,
  WORD_PROFILES.PLEASE,
  WORD_PROFILES.SORRY,
  WORD_PROFILES.NICE,
  // 2. People & Social (6)
  WORD_PROFILES.ME,
  WORD_PROFILES.YOU,
  WORD_PROFILES.YALL,
  WORD_PROFILES.FRIEND,
  WORD_PROFILES.MEET,
  WORD_PROFILES.NAME,
  // 3. Feelings & Evaluation (5)
  WORD_PROFILES.HAPPY,
  WORD_PROFILES.LOVE,
  WORD_PROFILES.GOOD,
  WORD_PROFILES.BAD,
  WORD_PROFILES.WANT,
  // 4. Mind & Classroom (5)
  WORD_PROFILES.KNOW,
  WORD_PROFILES.THINK,
  WORD_PROFILES.LEARN,
  WORD_PROFILES.SEE,
  WORD_PROFILES.AGAIN,
  // 5. Everyday Actions & Things (9)
  WORD_PROFILES.GO,
  WORD_PROFILES.STOP,
  WORD_PROFILES.HELP,
  WORD_PROFILES.WORK,
  WORD_PROFILES.FINISH,
  WORD_PROFILES.MORE,
  WORD_PROFILES.FALL,
  WORD_PROFILES.APPLE,
  WORD_PROFILES.THREE,
  // 6. Questions & Yes/No (4)
  WORD_PROFILES.YES,
  WORD_PROFILES.NO,
  WORD_PROFILES.WHERE,
  WORD_PROFILES.WHAT,
].map((w) => ({ ...w, score: makeSingleWordScore(w) }));

// Helper to assemble a multi-word Legato sentence SignScore from WORD_PROFILES
function buildSentenceScore(items, customCCFn) {
  const lexicon = [];
  const lexMap = new Map();
  const notes = [];
  const controls = [];
  let cursor = 0;

  items.forEach((item, idx) => {
    const prof = WORD_PROFILES[item.gloss === 'IX-2' ? 'YOU' : item.gloss];
    const gloss = item.gloss;
    const code = item.code ?? prof.code;
    if (!lexMap.has(gloss)) {
      const lid = lexicon.length;
      lexMap.set(gloss, lid);
      lexicon.push({ lex_id: lid, asl_lex_code: code, gloss });
    }
    const dur = Math.round((item.duration ?? prof.duration ?? 380) * 1.65);
    const vel = item.velocity ?? prof.velocity ?? 78;
    const atk = item.attack_pct ?? prof.attack_pct ?? 34;
    const hold = item.hold_pct ?? (idx === items.length - 1 ? 40 : 26);
    notes.push({
      tick_on: cursor,
      duration: dur,
      channel: 0,
      lex_id: lexMap.get(gloss),
      sign_type: prof.sign_type,
      selected_fingers: prof.mask,
      flexion: prof.flexion,
      major_location: prof.location,
      minor_location: prof.minor ?? 0,
      movement_type: prof.movement,
      velocity: vel,
      attack_pct: atk,
      hold_pct: hold,
    });
    const { tension, arc } = defaultKinematicsForSpec({ ...prof, ...item });
    controls.push(...buildNoteSpeedCC(cursor, dur, item.peakCC11 ?? prof.peakCC11 ?? 110, atk, hold, tension, arc));
    cursor += dur + Math.round((item.gapAfter ?? 56) * 1.55);
  });

  const endTick = notes[notes.length - 1].tick_on + notes[notes.length - 1].duration;
  if (customCCFn) {
    controls.push(...customCCFn(notes, endTick));
  }
  return {
    format_version: 1,
    language: 'ASL',
    ppqn: 480,
    lexicon,
    notes,
    controls,
  };
}

export const WORKED_SENTENCES = [
  {
    id: 's-nice-meet-you',
    english: 'Hello, nice to meet you!',
    subtitle: 'Everyday Greeting · 4 Signs',
    glossTitle: 'HELLO → NICE → MEET → YOU',
    grammarTag: '4-Word Legato Greeting',
    choreography: 'Salute from your temple (HELLO) → slide your flat palm smoothly across your base palm (NICE) → bring two upright index fingers together (MEET) → point warmly to the other person (YOU).',
    eduTip: 'Watch how the hands flow smoothly from one sign directly into the next without dropping down to the sides between words!',
    insight: 'Demonstrates airborne legato coarticulation across 4 consecutive signs (switching 1-handed → 2H asymmetrical → 2H symmetrical → 1-handed) without ever dropping the hands to the hips!',
    score: buildSentenceScore(
      [
        { gloss: 'HELLO', duration: 360, gapAfter: 52 },
        { gloss: 'NICE', duration: 340, gapAfter: 48 },
        { gloss: 'MEET', duration: 360, gapAfter: 48 },
        { gloss: 'YOU', duration: 360, hold_pct: 40 },
      ],
      (notes, end) => [
        { tick: 0, cc_number: 20, value: 72 },
        { tick: notes[1].tick_on + 120, cc_number: 20, value: 88 },
        { tick: end, cc_number: 20, value: 74 },
        { tick: 0, cc_number: 21, value: 64 },
        { tick: end, cc_number: 21, value: 64 },
      ]
    ),
  },
  {
    id: 's-please-again',
    english: 'Please sign that again.',
    subtitle: 'Beginner Survival Phrase · 2 Signs',
    glossTitle: 'PLEASE → AGAIN',
    grammarTag: 'Polite Classroom Request',
    choreography: 'Rub your flat open palm gently in a circle over your chest (PLEASE) → arc your bent hand over into your upturned base palm (AGAIN).',
    eduTip: 'The #1 most helpful phrase when learning ASL! Raising your eyebrows slightly makes the request polite and friendly.',
    insight: 'Essential learner survival request pairing circular chest contact (PLEASE) with convex arc-to-palm (AGAIN, CC74 = 102) and polite CC20 = 92.',
    score: buildSentenceScore(
      [
        { gloss: 'PLEASE', duration: 380, gapAfter: 50, velocity: 68 },
        { gloss: 'AGAIN', duration: 420, hold_pct: 40, velocity: 76, cc74: 104 },
      ],
      (notes, end) => [
        { tick: 0, cc_number: 20, value: 74 },
        { tick: notes[1].tick_on + 160, cc_number: 20, value: 94 },
        { tick: end, cc_number: 20, value: 78 },
      ]
    ),
  },
  {
    id: 's-you-go-where',
    english: 'Where are you going?',
    subtitle: 'Wh-Question · Furrowed Eyebrows',
    glossTitle: 'IX-2 → GO → WHERE?',
    grammarTag: 'Wh-Question · CC21 Brow Furrow',
    choreography: 'Point to the listener (YOU) → arc both index fingers forward together (GO) → wag one upright index finger while furrowing your eyebrows (WHERE?).',
    eduTip: 'Notice the word order ("YOU GO WHERE?") — in ASL, question words like WHERE or WHAT often come at the end with furrowed eyebrows!',
    insight: 'Flagship ASL Wh-question syntax: question word moves to clause-final position while CH3 CC21 ramps to 118 (furrowed brows + slight forward head tilt).',
    score: buildSentenceScore(
      [
        { gloss: 'IX-2', code: 'IX_2', duration: 330, gapAfter: 50, velocity: 68 },
        { gloss: 'GO', duration: 360, gapAfter: 50, velocity: 86, cc74: 104 },
        { gloss: 'WHERE', duration: 400, hold_pct: 40, velocity: 80 },
      ],
      (notes, end) => [
        { tick: 0, cc_number: 21, value: 64 },
        { tick: notes[1].tick_on + 180, cc_number: 21, value: 78 },
        { tick: notes[2].tick_on + 40, cc_number: 21, value: 116 },
        { tick: notes[2].tick_on + 240, cc_number: 21, value: 118 },
        { tick: end, cc_number: 21, value: 92 },
        { tick: notes[2].tick_on, cc_number: 22, value: 60 },
        { tick: notes[2].tick_on + 220, cc_number: 22, value: 70 },
        { tick: end, cc_number: 22, value: 64 },
      ]
    ),
  },
  {
    id: 's-you-want-help',
    english: 'Do you want help?',
    subtitle: 'Yes/No Question · Raised Eyebrows',
    glossTitle: 'YOU → WANT → HELP?',
    grammarTag: 'Yes/No Question · CC20 Brow Raise',
    choreography: 'Point forward (YOU) → pull both curved claw hands toward yourself (WANT) → lift your thumb-up fist on your flat palm while raising your eyebrows (HELP?).',
    eduTip: 'ASL doesn\'t need the word "do" to ask a Yes/No question — raising your eyebrows turns "You want help" into "Do you want help?"!',
    insight: 'Minimal grammatical contrast with Wh-questions: ASL polar Yes/No questions have ZERO auxiliary verb ("do") — carried by CH3 CC20 = 116 (Raised Brows)!',
    score: buildSentenceScore(
      [
        { gloss: 'YOU', duration: 320, gapAfter: 48 },
        { gloss: 'WANT', duration: 360, gapAfter: 48 },
        { gloss: 'HELP', duration: 420, hold_pct: 42, velocity: 84 },
      ],
      (notes, end) => [
        { tick: 0, cc_number: 20, value: 68 },
        { tick: notes[1].tick_on + 120, cc_number: 20, value: 94 },
        { tick: notes[2].tick_on + 160, cc_number: 20, value: 116 },
        { tick: end, cc_number: 20, value: 104 },
        { tick: 0, cc_number: 21, value: 64 },
        { tick: end, cc_number: 21, value: 64 },
      ]
    ),
  },
  {
    id: 's-your-name-what',
    english: 'What is your name?',
    subtitle: 'Self-Introduction Question · 3 Signs',
    glossTitle: 'YOU → NAME → WHAT?',
    grammarTag: 'Topic CC20 → Wh-Focus CC21',
    choreography: 'Point to the listener (YOU) → tap crossed two-finger hands twice (NAME) → open both palms upward with furrowed eyebrows (WHAT?).',
    eduTip: 'Watch the eyebrows carefully: they lift slightly on "YOU NAME" (setting the topic) and then drop into a furrow on "WHAT?"!',
    insight: 'Showcases dynamic multi-CC choreography on a single timeline: CC20 rises to mark the Topic ("YOUR NAME"), then crosses over into CC21 furrow on "WHAT?"!',
    score: buildSentenceScore(
      [
        { gloss: 'YOU', duration: 310, gapAfter: 46 },
        { gloss: 'NAME', duration: 360, gapAfter: 54 },
        { gloss: 'WHAT', duration: 420, hold_pct: 40 },
      ],
      (notes, end) => [
        { tick: 0, cc_number: 20, value: 84 },
        { tick: notes[1].tick_on + 200, cc_number: 20, value: 96 },
        { tick: notes[2].tick_on, cc_number: 20, value: 64 },
        { tick: end, cc_number: 20, value: 64 },
        { tick: 0, cc_number: 21, value: 64 },
        { tick: notes[1].tick_on + 300, cc_number: 21, value: 68 },
        { tick: notes[2].tick_on + 140, cc_number: 21, value: 116 },
        { tick: end, cc_number: 21, value: 96 },
        { tick: notes[2].tick_on + 80, cc_number: 23, value: 38 },
        { tick: end, cc_number: 23, value: 8 },
      ]
    ),
  },
  {
    id: 's-are-you-happy',
    english: 'Are you happy?',
    subtitle: 'Friendly Check-In · Yes/No Question',
    glossTitle: 'YOU → HAPPY?',
    grammarTag: 'Polar Question · CC20 Brow Raise',
    choreography: 'Point to your friend (YOU) → brush both flat palms upward over your chest while raising your eyebrows warmly (HAPPY?).',
    eduTip: 'Short, warm, and super common in daily conversation — remember to keep your eyebrows raised at the end so they know you are asking!',
    insight: 'Compact 2-sign polar question combining upward chest brush (HAPPY) with sustained CC20 = 114 polar question brow elevation.',
    score: buildSentenceScore(
      [
        { gloss: 'YOU', duration: 320, gapAfter: 48 },
        { gloss: 'HAPPY', duration: 430, hold_pct: 40, velocity: 80 },
      ],
      (notes, end) => [
        { tick: 0, cc_number: 20, value: 74 },
        { tick: notes[1].tick_on + 120, cc_number: 20, value: 114 },
        { tick: end, cc_number: 20, value: 102 },
      ]
    ),
  },
  {
    id: 's-welcome-everyone',
    english: 'Welcome, everyone!',
    subtitle: 'Group Greeting · Scoop into Arc',
    glossTitle: 'WELCOME → YALL',
    grammarTag: 'Scoop CC74=22 → Sweep Arc CC74=104',
    choreography: 'Scoop your open hand gently inward toward your chest (WELCOME) → sweep outward in a wide arc across the group (EVERYONE).',
    eduTip: 'Feel the graceful contrast: WELCOME scoops inward toward you, and EVERYONE sweeps outward to embrace the whole room!',
    insight: 'Contrasts negative concave scoop curvature (WELCOME, CC74 = 22) immediately followed by positive wide arc curvature (YALL, CC74 = 104).',
    score: buildSentenceScore(
      [
        { gloss: 'WELCOME', duration: 390, gapAfter: 50, cc71: 34, cc74: 22 },
        { gloss: 'YALL', duration: 430, hold_pct: 38, cc71: 68, cc74: 104 },
      ],
      (notes, end) => [
        { tick: 0, cc_number: 20, value: 78 },
        { tick: notes[0].tick_on + 200, cc_number: 20, value: 98 },
        { tick: end, cc_number: 20, value: 76 },
      ]
    ),
  },
  {
    id: 's-love-learn',
    english: 'I love learning!',
    subtitle: 'Positive Expression · 3 Signs',
    glossTitle: 'ME → LOVE → LEARN',
    grammarTag: 'Heart-to-Forehead Flow',
    choreography: 'Point to your chest (ME) → cross both arms warmly over your heart (LOVE) → lift imaginary knowledge from your open palm to your forehead (LEARN).',
    eduTip: 'Watch how naturally the signs travel upward along the body: chest → heart → forehead!',
    insight: 'Smooth vertical anchor progression from TRUNK (1) on ME/LOVE up to HEAD (0) on LEARN with warm CC20 = 92.',
    score: buildSentenceScore(
      [
        { gloss: 'ME', duration: 300, gapAfter: 46 },
        { gloss: 'LOVE', duration: 400, gapAfter: 50, cc71: 42 },
        { gloss: 'LEARN', duration: 440, hold_pct: 38, cc74: 92 },
      ],
      (notes, end) => [
        { tick: 0, cc_number: 20, value: 72 },
        { tick: notes[1].tick_on + 180, cc_number: 20, value: 94 },
        { tick: end, cc_number: 20, value: 76 },
      ]
    ),
  },
  {
    id: 's-want-learn-more',
    english: 'I want to learn more.',
    subtitle: 'Motivation & Study · 4 Signs',
    glossTitle: 'ME → WANT → LEARN → MORE',
    grammarTag: '4-Word Two-Handed Chain',
    choreography: 'Touch your chest (ME) → pull curved claw hands inward (WANT) → lift from open palm to forehead (LEARN) → tap bunched fingertips together (MORE).',
    eduTip: 'Use 0.5× slow speed here to practice switching smoothly between three different two-handed shapes!',
    insight: 'Seamless transitions across three different two-handed modes: Symmetrical Claw (WANT) → Asymmetrical Base-Palm-to-Forehead (LEARN) → Symmetrical Flat-O Tap (MORE).',
    score: buildSentenceScore(
      [
        { gloss: 'ME', duration: 300, gapAfter: 46 },
        { gloss: 'WANT', duration: 350, gapAfter: 48 },
        { gloss: 'LEARN', duration: 420, gapAfter: 50 },
        { gloss: 'MORE', duration: 380, hold_pct: 38 },
      ],
      (notes, end) => [
        { tick: 0, cc_number: 20, value: 68 },
        { tick: notes[2].tick_on + 200, cc_number: 20, value: 82 },
        { tick: end, cc_number: 20, value: 70 },
      ]
    ),
  },
  {
    id: 's-good-work-friend',
    english: 'Good work, my friend!',
    subtitle: 'Encouragement & Praise · 3 Signs',
    glossTitle: 'GOOD → WORK → FRIEND',
    grammarTag: 'Encouraging Praise',
    choreography: 'Move flat hand from chin into base palm (GOOD) → tap fists steadily twice (WORK) → link hooked index fingers together (FRIEND).',
    eduTip: 'A wonderful phrase to encourage study partners — pair GOOD with an approving nod and warm smile!',
    insight: 'Transitions cleanly across three hand-to-hand configurations (chin-to-palm GOOD → wrist-tap WORK → hooked-finger FRIEND).',
    score: buildSentenceScore(
      [
        { gloss: 'GOOD', duration: 360, gapAfter: 48, velocity: 78 },
        { gloss: 'WORK', duration: 360, gapAfter: 48, velocity: 88 },
        { gloss: 'FRIEND', duration: 420, hold_pct: 40, velocity: 78 },
      ],
      (notes, end) => [
        { tick: 0, cc_number: 20, value: 80 },
        { tick: notes[0].tick_on + 180, cc_number: 20, value: 94 },
        { tick: end, cc_number: 20, value: 76 },
      ]
    ),
  },
  {
    id: 's-stop-think-again',
    english: 'Stop and think again!',
    subtitle: 'Sharp Stop vs. Calm Reflection',
    glossTitle: 'STOP! → THINK → AGAIN',
    grammarTag: 'Crisp CC71=118 → Calm CC71=48',
    choreography: 'Chop your flat hand sharply onto your open palm and freeze (STOP!) → circle one index finger calmly at your temple (THINK) → arc fingers gently into your palm (AGAIN).',
    eduTip: 'Feel the rhythm change: STOP is crisp and sudden, then your shoulders and hands relax as you pause to THINK.',
    insight: 'Showcases intra-sentence CC71_TENSION contrast: crisp high-jerk arrest on STOP (CC71 = 118) relaxing into calm cognitive reflection on THINK (CC71 = 48).',
    score: buildSentenceScore(
      [
        { gloss: 'STOP', duration: 360, gapAfter: 68, velocity: 98, cc71: 118 },
        { gloss: 'THINK', duration: 390, gapAfter: 48, velocity: 66, cc71: 48 },
        { gloss: 'AGAIN', duration: 410, hold_pct: 40, velocity: 74, cc74: 102 },
      ],
      (notes, end) => [
        { tick: 0, cc_number: 21, value: 92 },
        { tick: notes[0].duration, cc_number: 21, value: 80 },
        { tick: notes[1].tick_on + 160, cc_number: 21, value: 68 },
        { tick: end, cc_number: 21, value: 64 },
      ]
    ),
  },
  {
    id: 's-me-know-no',
    english: "I don't know.",
    subtitle: 'Everyday Negation + Headshake',
    glossTitle: 'ME → KNOW → NO',
    grammarTag: 'Clause Negation · CC22 Headshake',
    choreography: 'Point to your chest (ME) → tap bent fingertips at your forehead (KNOW) → snap fingers shut while shaking your head side to side (NO).',
    eduTip: 'Beginners use this all the time! Start shaking your head gently as you finish KNOW and sign NO.',
    insight: 'Demonstrates grammatical scope of CH3 CC22 headshake spreading across the negated predicate (KNOW → NO).',
    score: buildSentenceScore(
      [
        { gloss: 'ME', duration: 300, gapAfter: 46 },
        { gloss: 'KNOW', duration: 360, gapAfter: 46 },
        { gloss: 'NO', duration: 380, hold_pct: 40, velocity: 86, cc71: 98 },
      ],
      (notes, end) => [
        { tick: 0, cc_number: 22, value: 64 },
        { tick: notes[1].tick_on + 220, cc_number: 22, value: 44 },
        { tick: notes[2].tick_on + 100, cc_number: 22, value: 26 },
        { tick: notes[2].tick_on + 260, cc_number: 22, value: 100 },
        { tick: end, cc_number: 22, value: 64 },
        { tick: notes[1].tick_on, cc_number: 21, value: 78 },
        { tick: end, cc_number: 21, value: 68 },
      ]
    ),
  },
  {
    id: 's-no-work-finish',
    english: "No, I've finished working.",
    subtitle: 'Negation + Completed Action',
    glossTitle: 'NO → ME → WORK → FINISH',
    grammarTag: 'Negation CC22 + Completive FINISH',
    choreography: 'Snap fingers shut with a headshake (NO) → point to your chest (ME) → tap fists twice (WORK) → flick both open 5-hands crisply outward (FINISH).',
    eduTip: 'Adding FINISH right after a verb like WORK is how ASL says "have already finished doing it"!',
    insight: 'Combines CH3 CC22 headshake negation at onset with ASL post-verbal completive aspect marker FINISH (velocity = 96, CC71 = 112).',
    score: buildSentenceScore(
      [
        { gloss: 'NO', duration: 340, gapAfter: 52, velocity: 88, cc71: 102 },
        { gloss: 'ME', duration: 290, gapAfter: 44 },
        { gloss: 'WORK', duration: 360, gapAfter: 48, velocity: 90, cc71: 96 },
        { gloss: 'FINISH', duration: 400, hold_pct: 42, velocity: 96, peakCC11: 124, cc71: 112 },
      ],
      (notes, end) => [
        { tick: 0, cc_number: 22, value: 64 },
        { tick: Math.round(notes[0].duration * 0.25), cc_number: 22, value: 28 },
        { tick: Math.round(notes[0].duration * 0.62), cc_number: 22, value: 100 },
        { tick: notes[0].duration, cc_number: 22, value: 64 },
        { tick: end, cc_number: 22, value: 64 },
        { tick: 0, cc_number: 21, value: 92 },
        { tick: notes[0].duration, cc_number: 21, value: 64 },
        { tick: notes[3].tick_on + 120, cc_number: 23, value: 42 },
        { tick: end, cc_number: 23, value: 0 },
      ]
    ),
  },
  {
    id: 's-thank-you-friend',
    english: 'Thank you, my friend!',
    subtitle: 'Warm Appreciation · 3 Signs',
    glossTitle: 'THANK → YOU → FRIEND',
    grammarTag: 'Warm Rubato Appreciation',
    choreography: 'Touch your chin and move your flat hand forward (THANK) → point warmly (YOU) → link your hooked index fingers twice (FRIEND).',
    eduTip: 'Keep your shoulders relaxed and let each sign flow warmly into the next with a gentle smile.',
    insight: 'Soft, expressive rubato speed envelope (gentle onset + warm lingering holds) paired with a friendly brow lift (CC20 = 86).',
    score: buildSentenceScore(
      [
        { gloss: 'THANK', duration: 380, gapAfter: 48, velocity: 72 },
        { gloss: 'YOU', duration: 330, gapAfter: 48, velocity: 72 },
        { gloss: 'FRIEND', duration: 430, hold_pct: 42, velocity: 78 },
      ],
      (notes, end) => [
        { tick: 0, cc_number: 20, value: 74 },
        { tick: notes[0].tick_on + 200, cc_number: 20, value: 86 },
        { tick: end, cc_number: 20, value: 74 },
      ]
    ),
  },
];
