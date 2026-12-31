export const EVERYDAY_EXTRA_ALIASES = Object.freeze({
  MOM: 'MOTHER',
  MAMA: 'MOTHER',
  DAD: 'FATHER',
  PAPA: 'FATHER',
  PARENTS: 'FAMILY',
  SIS: 'SISTER',
  BRO: 'BROTHER',
  US: 'WE',
  OUR: 'WE',
  OURS: 'WE',
  THEM: 'THEY',
  THEIR: 'THEY',
  SHE: 'HE',
  HER: 'HE',
  HIM: 'HE',
  HIS: 'HE',
  THAT: 'THERE',
  THIS: 'HERE',
  FOOD: 'EAT',
  MEAL: 'EAT',
  LUNCH: 'EAT',
  DINNER: 'EAT',
  BREAKFAST: 'EAT',
  RESTROOM: 'BATHROOM',
  TOILET: 'BATHROOM',
  WASHROOM: 'BATHROOM',
  SHOP: 'STORE',
  MARKET: 'STORE',
  HOUSE: 'HOME',
  CLASS: 'SCHOOL',
  STUDENT: 'LEARN',
  STUDY: 'LEARN',
  SPEAK: 'HEARING',
  TALK: 'HEARING',
  SAY: 'HEARING',
  SIGNING: 'SIGN',
  ASL: 'SIGN',
  TONIGHT: 'NIGHT',
  SOON: 'LATER',
  QUICK: 'FAST',
  QUICKLY: 'FAST',
  SLOWLY: 'SLOW',
  SLEEPY: 'TIRED',
  EXHAUSTED: 'TIRED',
  ILL: 'SICK',
  OKAY: 'FINE',
  WELL: 'GOOD',
  DONT: 'NOT',
  NEVER: 'NOT',
  CANNOT: 'NOT',
  CANT: 'NOT',
  HAVE_TO: 'MUST',
  SHOULD: 'MUST',
  COULD: 'CAN',
  WOULD: 'WILL',
  GONNA: 'WILL',
});

function buildExtraClip(name, entry, opts = {}) {
  const timing = { ...DEFAULT_SIGN_TIMING, ...opts };
  const rate = timing.rate > 0 ? timing.rate : 1;
  const base = opts.base ?? restingPose();
  const lead = opts.lead !== false;
  const tl = new SignTimeline({ base, open: lead ? base : neutralPose(base) });
  const dominant = opts.dominant === 'Left' ? 'Left' : 'Right';
  entry.phases.forEach((phase, i) => {
    const seconds = ((phase.t ?? 0.3) + (i === 0 && lead ? timing.leadSeconds : 0)) / rate;
    const shaped = dominant === 'Left' ? mirrorPhase(phase) : phase;
    tl.to(posePhase(shaped, base), seconds, { ease: phase.ease ?? (i === 0 ? 'out' : 'smooth') });
    if (phase.hold) tl.hold(phase.hold / rate);
  });
  if (opts.settle !== false) tl.settle(timing.tailSeconds / rate);
  return tl.build({
    name: opts.name ?? `sign-${name.toLowerCase()}`,
    seed: `sign:${name}:${rate}:${lead}:${opts.settle !== false}:${dominant}`,
  });
}

export function createExtendedSignLookup(opts = {}) {
  const baseLookup = signLookup(opts);
  const extraCache = new Map();
  return (word, position = {}) => {
    const raw = String(word || '').toUpperCase().replace(/[^A-Z0-9_]/g, '');
    const aliasTarget = EVERYDAY_EXTRA_ALIASES[raw] || null;
    const mapped = EVERYDAY_EXTRA_SIGNS[raw]
      ? raw
      : aliasTarget && EVERYDAY_EXTRA_SIGNS[aliasTarget]
        ? aliasTarget
        : null;
    if (mapped) {
      const lead = position.first !== false;
      const settle = position.last !== false;
      const key = `${mapped}|${lead}|${settle}|${opts.dominant ?? 'Right'}`;
      if (!extraCache.has(key)) {
        extraCache.set(key, buildExtraClip(mapped, EVERYDAY_EXTRA_SIGNS[mapped], { ...opts, lead, settle }));
      }
      return extraCache.get(key);
    }
    if (aliasTarget) {
      return baseLookup(aliasTarget.toLowerCase(), position);
    }
    return baseLookup(word, position);
  };
}

export const EXTENDED_SIGNABLE_SET = new Set([
  ...SIGNABLE_WORDS.map((w) => w.toUpperCase()),
  ...Object.keys(EVERYDAY_EXTRA_SIGNS),
  ...Object.keys(EVERYDAY_EXTRA_ALIASES),
  'GO', 'WHERE', 'APPLE', 'THANK_YOU', 'IX-1', 'IX-2',
]);

export const EXTRA_SIGN_NOTE_PROFILES = Object.freeze(
  Object.fromEntries(
    Object.entries(EVERYDAY_EXTRA_SIGNS).map(([gloss, def], idx) => [
      gloss,
      {
        gloss,
        english: gloss.charAt(0) + gloss.slice(1).toLowerCase(),
        code: `EXT_${String(idx + 1).padStart(3, '0')}`,
        sign_type: def.profile.sign_type,
        mask: def.profile.mask,
        flexion: def.profile.flexion,
        location: def.profile.location,
        minor: def.profile.minor,
        movement: def.profile.movement,
        velocity: 78,
        attack_pct: 32,
        hold_pct: 28,
        peakCC11: 108,
        duration: def.profile.duration ?? 430,
      },
    ])
  )
);
