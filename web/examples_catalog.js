// Curated Worked Examples Catalog for SignMIDI:
// 24 Common ASL Words (grouped into 5 phonological/semantic families with Minimal Pairs)
// + 7 Complete Grammatical ASL Sentences (Legato coarticulation + CH2/CH3 envelopes).

// Helper to synthesize realistic DBA-like human bell-curve CC11 speed envelope per note
function buildNoteSpeedCC(tickOn, duration, peakCC11 = 112, attackPct = 34, holdPct = 28) {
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
  const cc = [
    ...buildNoteSpeedCC(0, dur, spec.peakCC11 ?? 106, spec.attack_pct ?? 34, spec.hold_pct ?? 30),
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
  HELLO: {
    id: 'w-hello',
    gloss: 'HELLO',
    english: 'Hello / Hi',
    zh: '你好 · 问候',
    category: 'Greetings & Courtesy',
    code: 'H_01_054',
    sourceBadge: 'CC0 Optical Mocap',
    sign_type: 0, mask: 31, flexion: 2, location: 0, minor: 2, movement: 1,
    velocity: 84, attack_pct: 30, hold_pct: 26, peakCC11: 116, duration: 440,
    choreography: 'Flat open B-hand touches the right temple/forehead and sweeps outward in a crisp salute · 平伸手掌轻触右侧太阳穴后向外挥出。',
    insight: 'Anchored at MajorLocation = HEAD (0) with a crisp outward STRAIGHT (1) stroke and warm slight brow lift.',
    extraCC: [
      { tick: 0, cc_number: 20, value: 72 }, { tick: 220, cc_number: 20, value: 96 }, { tick: 440, cc_number: 20, value: 68 },
      { tick: 0, cc_number: 21, value: 64 }, { tick: 440, cc_number: 21, value: 64 },
    ],
  },
  WELCOME: {
    id: 'w-welcome',
    gloss: 'WELCOME',
    english: 'Welcome',
    zh: '欢迎',
    category: 'Greetings & Courtesy',
    code: 'W_01_021',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 0, mask: 30, flexion: 2, location: 1, minor: 4, movement: 2,
    velocity: 72, attack_pct: 36, hold_pct: 30, peakCC11: 102, duration: 440,
    choreography: 'Open palm sweeps in a smooth inward arc from neutral space toward the chest · 掌心朝上由外向胸前划出柔和弧线邀入。',
    insight: 'Demonstrates Movement = CURVED (2) with a gentle, inviting attack envelope (attack_pct = 36%).',
    extraCC: [
      { tick: 0, cc_number: 20, value: 74 }, { tick: 240, cc_number: 20, value: 98 }, { tick: 440, cc_number: 20, value: 68 },
    ],
  },
  THANK: {
    id: 'w-thank',
    gloss: 'THANK',
    english: 'Thank you',
    zh: '谢谢',
    category: 'Greetings & Courtesy',
    code: 'T_01_019',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 0, mask: 30, flexion: 2, location: 0, minor: 6, movement: 1,
    velocity: 74, attack_pct: 34, hold_pct: 32, peakCC11: 104, duration: 420,
    choreography: 'Fingertips of flat open hand touch the chin and move forward/downward toward the addressee · 平掌指尖贴下巴向对方柔和落下。',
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
    zh: '请 · 劳驾',
    category: 'Greetings & Courtesy',
    pairBadge: 'Minimal Pair ↔ SORRY',
    code: 'P_02_044',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 0, mask: 30, flexion: 2, location: 1, minor: 1, movement: 3,
    velocity: 66, attack_pct: 38, hold_pct: 24, peakCC11: 96, duration: 460,
    choreography: 'Open FLAT palm rubs in a smooth clockwise circle over the center of the chest · 平伸手掌贴在胸口顺时针画圈。',
    insight: 'MINIMAL PAIR with SORRY: Location (TRUNK=1) and Movement (CIRCLE=3) are 100% identical — only Handshape changes from Flat (mask=30, flex=2) to Fist (flex=4)!',
  },
  SORRY: {
