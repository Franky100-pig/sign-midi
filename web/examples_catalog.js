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
    id: 'w-sorry',
    gloss: 'SORRY',
    english: 'Sorry / Apologize',
    zh: '对不起 · 抱歉',
    category: 'Greetings & Courtesy',
    pairBadge: 'Minimal Pair ↔ PLEASE',
    code: 'S_03_081',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 0, mask: 1, flexion: 4, location: 1, minor: 1, movement: 3,
    velocity: 64, attack_pct: 38, hold_pct: 26, peakCC11: 92, duration: 460,
    choreography: 'Closed A-fist circles over the heart with a slight apologetic brow knit · 握拳（A手型）在胸口画圈，配合轻微歉意蹙眉。',
    insight: 'MINIMAL PAIR with PLEASE: Flipping just 1 byte (fingers_and_flexion: 0xF2 → 0x0C) + subtle CC21 brow knit turns "Please" into "Sorry"!',
    extraCC: [
      { tick: 0, cc_number: 21, value: 74 }, { tick: 230, cc_number: 21, value: 106 }, { tick: 460, cc_number: 21, value: 70 },
    ],
  },

  ME: {
    id: 'w-me',
    gloss: 'ME',
    english: 'I / Me',
    zh: '我（第一人称）',
    category: 'People & Social',
    code: 'IX_1',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 0, mask: 2, flexion: 0, location: 1, minor: 0, movement: 1,
    velocity: 76, attack_pct: 28, hold_pct: 36, peakCC11: 108, duration: 360,
    choreography: 'Index finger (1-handshape) points inward to touch the center of the signer’s sternum · 右手伸单食指指向自己胸口。',
    insight: 'First-person pronominal index (IX-1): mask=2 (Index only), MajorLocation = TRUNK (1).',
  },
  YOU: {
    id: 'w-you',
    gloss: 'YOU',
    english: 'You',
    zh: '你（第二人称）',
    category: 'People & Social',
    code: 'IX_2',
    sourceBadge: 'CC0 Optical Mocap',
    sign_type: 0, mask: 2, flexion: 0, location: 4, minor: 0, movement: 1,
    velocity: 78, attack_pct: 32, hold_pct: 38, peakCC11: 114, duration: 380,
    choreography: 'Index finger extends crisply forward in neutral signing space toward the addressee · 食指在身前中性空间精准指向对话者。',
    insight: 'Compare with ME: identical handshape byte (mask=2, flex=0), changing only MajorLocation from TRUNK (1) to NEUTRAL_SPACE (4)!',
  },
  FRIEND: {
    id: 'w-friend',
    gloss: 'FRIEND',
    english: 'Friend',
    zh: '朋友',
    category: 'People & Social',
    code: 'F_02_063',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 3, mask: 2, flexion: 1, location: 3, minor: 2, movement: 6,
    velocity: 80, attack_pct: 30, hold_pct: 24, peakCC11: 110, duration: 460,
    choreography: 'Both hooked index fingers (X-handshape) link together, then flip over and link again · 双手弯折食指上下勾连，再反转互换勾连。',
    insight: 'Iconic hooked-index flexion (mask=2, Flexion = BENT = 1) with two-handed interlocking contact.',
  },
  NAME: {
    id: 'w-name',
    gloss: 'NAME',
    english: 'Name',
    zh: '名字 · 姓名',
    category: 'People & Social',
    code: 'N_01_014',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 3, mask: 6, flexion: 2, location: 3, minor: 3, movement: 4,
    velocity: 82, attack_pct: 28, hold_pct: 28, peakCC11: 112, duration: 420,
    choreography: 'Extended index + middle fingers (H/U handshape) of both hands tap across each other twice · 双手并拢食中指（H手型）呈十字上下轻敲。',
    insight: 'Uses mask=6 (Index + Middle = 2 + 4) in FLAT adduction (flexion=2) tapping on the base hand.',
  },
  NICE: {
    id: 'w-nice',
    gloss: 'NICE',
    english: 'Nice / Clean / Glad',
    zh: '高兴 · 美好 · 整洁',
    category: 'People & Social',
    code: 'N_01_038',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 3, mask: 30, flexion: 2, location: 3, minor: 1, movement: 1,
    velocity: 74, attack_pct: 34, hold_pct: 26, peakCC11: 104, duration: 400,
    choreography: 'Dominant flat palm slides smoothly forward across the upturned non-dominant flat palm · 右手平掌从摊开的左掌心上方干净滑过。',
    insight: 'Asymmetrical same-handshape sign (SignType = 3) anchored on the non-dominant HAND (3).',
  },
  MEET: {
    id: 'w-meet',
    gloss: 'MEET',
    english: 'Meet',
    zh: '遇见 · 认识',
    category: 'People & Social',
    code: 'M_01_052',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 2, mask: 2, flexion: 0, location: 4, minor: 0, movement: 1,
    velocity: 78, attack_pct: 34, hold_pct: 34, peakCC11: 110, duration: 400,
    choreography: 'Two upright 1-hands (representing two people standing) move toward each other and meet in front of the chest · 双手竖起食指代表两个人，面对面靠拢相遇。',
    insight: 'Visual classifier metaphor encoded as SignType = 2 (SYMMETRICAL_SIMULTANEOUS) + upright Index (mask=2).',
  },

  KNOW: {
    id: 'w-know',
    gloss: 'KNOW',
    english: 'Know / Aware',
    zh: '知道 · 了解',
    category: 'Mind & Perception',
    pairBadge: 'Head Cognition Cluster',
    code: 'K_01_011',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 0, mask: 30, flexion: 1, location: 0, minor: 1, movement: 1,
    velocity: 76, attack_pct: 30, hold_pct: 32, peakCC11: 106, duration: 380,
    choreography: 'Bent flat fingertips tap the side of the forehead · 四指并拢微弯，指尖轻点额头侧上方。',
    insight: 'COGNITIVE CLUSTER: Notice KNOW, THINK, and LEARN all carry MajorLocation = HEAD (0) — ASL spatially groups mental verbs at the forehead!',
  },
  THINK: {
    id: 'w-think',
    gloss: 'THINK',
    english: 'Think / Wonder',
    zh: '思考 · 想',
    category: 'Mind & Perception',
    pairBadge: 'Head Cognition Cluster',
    code: 'T_02_033',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 0, mask: 2, flexion: 0, location: 0, minor: 1, movement: 3,
    velocity: 70, attack_pct: 34, hold_pct: 32, peakCC11: 98, duration: 400,
    choreography: 'Single index finger touches or makes a small loop at the temple · 单根食指轻触太阳穴。',
    insight: 'Minimal contrast with KNOW: keeps MajorLocation = HEAD (0), narrowing handshape from 4 fingers (mask=30) to 1 finger (mask=2).',
  },
  LEARN: {
    id: 'w-learn',
    gloss: 'LEARN',
    english: 'Learn / Study',
    zh: '学习',
    category: 'Mind & Perception',
    pairBadge: 'Head Cognition Cluster',
    code: 'L_01_027',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 4, mask: 31, flexion: 3, location: 0, minor: 1, movement: 1,
    velocity: 80, attack_pct: 36, hold_pct: 28, peakCC11: 112, duration: 480,
    choreography: 'Dominant hand pulls information off the open non-dominant palm (a book page) and places it into the forehead · 右手从左掌心（书页）抓起知识放进额头。',
    insight: 'Textbook SignType = 4 (ASYMMETRICAL_DIFF_HANDSHAPE): passive flat base hand + active closing fingertips traveling to HEAD (0)!',
  },
  SEE: {
    id: 'w-see',
    gloss: 'SEE',
    english: 'See / Look',
    zh: '看见 · 观察',
    category: 'Mind & Perception',
    code: 'S_01_049',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 0, mask: 6, flexion: 0, location: 0, minor: 3, movement: 1,
    velocity: 78, attack_pct: 30, hold_pct: 30, peakCC11: 108, duration: 400,
    choreography: 'V-handshape (index + middle fingers pointing to the two eyes) moves straight outward from eye level · V字双指对准双眼向外平推，表视线投射。',
    insight: 'Iconic sightline trajectory: mask=6 (two eyes) + MajorLocation = HEAD (eye zone) + STRAIGHT (1) outward vector.',
  },

  GO: {
    id: 'w-go',
    gloss: 'GO',
    english: 'Go / Attend',
    zh: '去 · 前往',
    category: 'Actions, Feeling & Objects',
    code: 'G_01_012',
    sourceBadge: '2H Symmetrical Mocap',
    sign_type: 2, mask: 2, flexion: 0, location: 4, minor: 2, movement: 2,
    velocity: 86, attack_pct: 38, hold_pct: 28, peakCC11: 118, duration: 440,
    choreography: 'Both upright index fingers arc forward together from chest-front into neutral space · 双手竖食指同步向前划出弧线指向目的地。',
    insight: 'Synthesized via YZ-plane quaternion reflection from CC0 optical mocap — demonstrating SignType = 2 (SYMMETRICAL_SIMULTANEOUS).',
  },
  HELP: {
    id: 'w-help',
    gloss: 'HELP',
    english: 'Help / Assist',
    zh: '帮助 · 支援',
    category: 'Actions, Feeling & Objects',
    code: 'H_01_068',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 4, mask: 1, flexion: 4, location: 3, minor: 0, movement: 1,
    velocity: 84, attack_pct: 32, hold_pct: 30, peakCC11: 114, duration: 440,
    choreography: 'Closed thumb-up A-fist rests on the flat open base palm, and both lift upward together · 左手平掌托住右手立拳，双掌合力向上托举。',
    insight: 'Classic asymmetrical base-hand verb: SignType = 4 + MajorLocation = HAND (3) + upward STRAIGHT lift.',
  },
  WORK: {
    id: 'w-work',
    gloss: 'WORK',
    english: 'Work / Job',
    zh: '工作 · 干活',
    category: 'Actions, Feeling & Objects',
    code: 'W_02_045',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 3, mask: 0, flexion: 4, location: 3, minor: 4, movement: 4,
    velocity: 92, attack_pct: 26, hold_pct: 20, peakCC11: 120, duration: 420,
    choreography: 'Both hands in closed S-fists, dominant wrist taps rhythmically twice on the back of the base wrist · 双手握拳，右手腕在左手腕背侧干脆敲击两次。',
    insight: 'High percussive Velocity (92) + Movement = BACK_AND_FORTH (4) repeated contact.',
  },
  WANT: {
    id: 'w-want',
    gloss: 'WANT',
    english: 'Want / Need',
    zh: '想要 · 需要',
    category: 'Actions, Feeling & Objects',
    code: 'W_01_009',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 2, mask: 31, flexion: 3, location: 4, minor: 0, movement: 1,
    velocity: 82, attack_pct: 34, hold_pct: 28, peakCC11: 112, duration: 420,
    choreography: 'Both open palms-up hands curl into tense claw shapes (Flexion=CURVED) while pulling inward toward the body · 双掌朝上弯曲成爪形，用力向身体拉近。',
    insight: 'Showcases Flexion = CURVED (3) across all 5 digits (mask=31) in symmetrical inward pull.',
  },
  LOVE: {
    id: 'w-love',
    gloss: 'LOVE',
    english: 'Love / Care',
    zh: '爱 · 热爱',
    category: 'Actions, Feeling & Objects',
    code: 'L_02_041',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 2, mask: 0, flexion: 4, location: 1, minor: 1, movement: 0,
    velocity: 68, attack_pct: 40, hold_pct: 42, peakCC11: 94, duration: 460,
    choreography: 'Both fists cross warmly over the center of the chest/heart and hold · 双臂抱胸交叉贴于心口驻留。',
    insight: 'Demonstrates Movement = NONE (0, sustained postural hold = 42%) with warm pleasant brow contour.',
    extraCC: [
      { tick: 0, cc_number: 20, value: 74 }, { tick: 240, cc_number: 20, value: 96 }, { tick: 460, cc_number: 20, value: 72 },
    ],
  },
  APPLE: {
    id: 'w-apple',
    gloss: 'APPLE',
    english: 'Apple',
    zh: '苹果',
    category: 'Actions, Feeling & Objects',
    code: 'A_03_054',
    sourceBadge: 'CC0 Optical Mocap',
    sign_type: 0, mask: 2, flexion: 1, location: 0, minor: 5, movement: 6,
    velocity: 78, attack_pct: 30, hold_pct: 28, peakCC11: 110, duration: 440,
    choreography: 'Knuckle of bent index finger (X-handshape) presses against the cheek and twists twice · 弯折食指关节抵住脸颊原地扭转两次。',
    insight: 'Illustrates Movement = INTERNAL (6): zero wrist translation through space — pure forearm/wrist pronation-supination twist!',
  },

  YES: {
    id: 'w-yes',
    gloss: 'YES',
    english: 'Yes / Agree',
    zh: '是 · 没错',
    category: 'Questions & Polarity',
    code: 'Y_01_004',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 0, mask: 0, flexion: 4, location: 4, minor: 1, movement: 4,
    velocity: 82, attack_pct: 28, hold_pct: 24, peakCC11: 112, duration: 380,
    choreography: 'Closed S-fist bobs up and down at the wrist like a nodding head · 握拳在胸前上下点头摆动，伴随头部微点。',
    insight: 'Wrist flexion mirrors affirmative head nod, paired with slight brow elevation (CC20 = 78).',
    extraCC: [
      { tick: 0, cc_number: 20, value: 78 }, { tick: 380, cc_number: 20, value: 70 },
    ],
  },
  NO: {
    id: 'w-no',
    gloss: 'NO',
    english: 'No / Not',
    zh: '不 · 没有（带摇头通道）',
    category: 'Questions & Polarity',
    code: 'N_01_029',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 0, mask: 7, flexion: 4, location: 4, minor: 1, movement: 6,
    velocity: 88, attack_pct: 24, hold_pct: 28, peakCC11: 118, duration: 380,
    choreography: 'Index + middle fingers snap shut crisp against the thumb while the head shakes side-to-side (CC22) · 食中指与拇指快速捏合，同时触发 CC22 否定摇头。',
    insight: 'Showcases CH3 CC22 (Head Yaw): toggle NMF OFF vs ON to see the grammatical negation headshake!',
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
    zh: '哪里？（带特殊疑问皱眉）',
    category: 'Questions & Polarity',
    code: 'W_02_088',
    sourceBadge: 'CC0 Optical Mocap',
    sign_type: 0, mask: 2, flexion: 0, location: 4, minor: 1, movement: 4,
    velocity: 80, attack_pct: 29, hold_pct: 36, peakCC11: 114, duration: 460,
    choreography: 'Upright index finger wags side-to-side in front of the right shoulder with deeply furrowed brows (CC21 = 118) · 右手竖食指左右摆动，配合 CC21 浓眉下压询问。',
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
    zh: '什么？（双手摊掌 + 压眉）',
    category: 'Questions & Polarity',
    code: 'W_02_012',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 2, mask: 31, flexion: 0, location: 4, minor: 0, movement: 4,
    velocity: 78, attack_pct: 30, hold_pct: 34, peakCC11: 110, duration: 440,
    choreography: 'Both open 5-hands turn palms-up and shake slightly outward while brows furrow in a Wh-question · 双手五指张开掌心朝上轻晃，配合 CC21 特殊疑问压眉。',
    insight: 'Pairs SignType = 2 (two open palms) with CH3 CC21 = 116 Wh-question brow furrow + slight mouth morpheme (CC23).',
    extraCC: [
      { tick: 0, cc_number: 21, value: 90 }, { tick: 210, cc_number: 21, value: 116 }, { tick: 440, cc_number: 21, value: 94 },
      { tick: 80, cc_number: 23, value: 36 }, { tick: 380, cc_number: 23, value: 10 },
    ],
  },

  // Supporting profiles used in Worked Sentences
  MORE: {
    id: 'w-more',
    gloss: 'MORE',
    english: 'More',
    zh: '更多',
    category: 'Actions, Feeling & Objects',
    code: 'M_02_018',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 2, mask: 31, flexion: 4, location: 4, minor: 0, movement: 4,
    velocity: 78, attack_pct: 30, hold_pct: 32, peakCC11: 108, duration: 400,
    choreography: 'Both tapered flat-O hands bring fingertips together twice in front of the chest · 双手五指捏拢成扁O形，指尖在胸前轻碰两次。',
    insight: 'Symmetrical fingertip contact (SignType = 2) marking comparative quantity.',
  },
  FINISH: {
    id: 'w-finish',
    gloss: 'FINISH',
    english: 'Finish / Already done',
    zh: '完成 · 结束体标记',
    category: 'Questions & Polarity',
    code: 'F_01_039',
    sourceBadge: 'Anatomical ASL Template',
    sign_type: 2, mask: 31, flexion: 0, location: 4, minor: 0, movement: 6,
    velocity: 96, attack_pct: 24, hold_pct: 36, peakCC11: 124, duration: 420,
    choreography: 'Both open 5-hands flick crisply outward at the wrists from palms-in to palms-down · 双手五指张开，手腕干脆向外一甩定格，表“彻底完工”。',
    insight: 'ASL Completive Aspect marker: sharp high-velocity wrist pronation (velocity=96) + decisive phrase-final hold.',
  },
};

export const WORKED_WORDS = [
  // 1. Greetings & Courtesy (5)
  WORD_PROFILES.HELLO,
  WORD_PROFILES.WELCOME,
  WORD_PROFILES.THANK,
  WORD_PROFILES.PLEASE,
  WORD_PROFILES.SORRY,
  // 2. People & Social (6)
  WORD_PROFILES.ME,
  WORD_PROFILES.YOU,
  WORD_PROFILES.FRIEND,
  WORD_PROFILES.NAME,
  WORD_PROFILES.NICE,
  WORD_PROFILES.MEET,
  // 3. Mind & Perception (4)
  WORD_PROFILES.KNOW,
  WORD_PROFILES.THINK,
  WORD_PROFILES.LEARN,
  WORD_PROFILES.SEE,
  // 4. Actions, Feeling & Objects (5)
  WORD_PROFILES.GO,
  WORD_PROFILES.HELP,
  WORD_PROFILES.WORK,
  WORD_PROFILES.LOVE,
  WORD_PROFILES.APPLE,
  // 5. Questions & Polarity (4)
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
    controls.push(...buildNoteSpeedCC(cursor, dur, item.peakCC11 ?? prof.peakCC11 ?? 110, atk, hold));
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
    zh: '你好，很高兴认识你！',
    glossTitle: 'HELLO → NICE → MEET → YOU',
    grammarTag: '4-Word Legato Greeting',
    choreography: 'Salutes from the temple (HELLO) → glides into chest space as flat palm slides across base palm (NICE) → raises two upright index fingers together (MEET) → points warmly to the addressee (YOU).',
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
    id: 's-you-go-where',
    english: 'Where are you going?',
    zh: '你要去哪儿？（特殊疑问句）',
    glossTitle: 'IX-2 → GO → WHERE?',
    grammarTag: 'Wh-Question · CC21 Brow Furrow',
    choreography: 'Points to addressee (IX-2) → sweeps both index fingers forward in symmetrical arc (GO) → wags upright index finger with deep Wh-question brow furrow (WHERE?).',
    insight: 'Flagship ASL Wh-question syntax: question word moves to clause-final position while CH3 CC21 ramps to 118 (furrowed brows + slight forward head tilt). Toggle NMF OFF to see how flat Gen-1 loses the question!',
    score: buildSentenceScore(
      [
        { gloss: 'IX-2', code: 'IX_2', duration: 330, gapAfter: 50, velocity: 68 },
        { gloss: 'GO', duration: 360, gapAfter: 50, velocity: 86 },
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
    zh: '你需要帮忙吗？（一般疑问句）',
    glossTitle: 'YOU → WANT → HELP?',
    grammarTag: 'Yes/No Question · CC20 Brow Raise',
    choreography: 'Points to addressee (YOU) → draws both claw hands inward (WANT) → lifts thumb-up A-fist on flat palm while raising eyebrows high (HELP?).',
    insight: 'Minimal grammatical contrast with Wh-questions: ASL polar Yes/No questions have ZERO auxiliary verb ("do") — the entire difference between "You want help." and "Do you want help?" lives in CH3 CC20 = 114 (Raised Brows)!',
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
    zh: '你叫什么名字？（话题扬眉 → 疑问压眉）',
    glossTitle: 'YOU → NAME → WHAT?',
    grammarTag: 'Topic CC20 → Wh-Focus CC21',
    choreography: 'Establishes topic "your name" (YOU → NAME) with slight topic brow raise (CC20), then drops brows sharply into a Wh-furrow (CC21 = 116) on open-palms WHAT?.',
    insight: 'Showcases dynamic multi-CC choreography on a single timeline: CC20 rises to mark the Topic ("YOUR NAME"), then crosses over into CC21 furrow on the clause-final Wh-word ("WHAT?")!',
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
    id: 's-want-learn-more',
    english: 'I want to learn more.',
    zh: '我想学习更多知识。',
    glossTitle: 'ME → WANT → LEARN → MORE',
    grammarTag: '4-Word Two-Handed Chain',
    choreography: 'Touches chest (ME) → pulls claw hands in (WANT) → lifts knowledge from left palm to forehead (LEARN) → taps tapered fingertips together in front of chest (MORE).',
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
    id: 's-no-work-finish',
    english: "No, I've finished working.",
    zh: '不，我已经忙完工作了。（摇头否定 + 完成体）',
    glossTitle: 'NO → ME → WORK → FINISH',
    grammarTag: 'Negation CC22 + Completive FINISH',
    choreography: 'Snaps fingers shut with negation headshake (NO) → points to chest (ME) → taps fists twice (WORK) → flicks both open 5-hands decisively outward (FINISH).',
    insight: 'Combines CH3 CC22 headshake negation at onset with ASL post-verbal completive aspect marker FINISH (high velocity = 96, crisp wrist flick + phrase-final hold).',
    score: buildSentenceScore(
      [
        { gloss: 'NO', duration: 340, gapAfter: 52, velocity: 88 },
        { gloss: 'ME', duration: 290, gapAfter: 44 },
        { gloss: 'WORK', duration: 360, gapAfter: 48, velocity: 90 },
        { gloss: 'FINISH', duration: 400, hold_pct: 42, velocity: 96, peakCC11: 124 },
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
    zh: '谢谢你，我的朋友！',
    glossTitle: 'THANK → YOU → FRIEND',
    grammarTag: 'Warm Rubato Appreciation',
    choreography: 'Touches chin and lowers open hand forward (THANK) → extends warm index point (YOU) → hooks and swaps index fingers in front of chest (FRIEND).',
    insight: 'Soft, expressive rubato speed envelope (gentle onset + warm lingering holds) paired with a friendly brow lift (CC20 = 84).',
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
