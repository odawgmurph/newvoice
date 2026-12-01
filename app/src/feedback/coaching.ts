// Coaching (decision D26): every measurement that reaches the user comes
// back as what we heard plus one concrete thing to try. Pure, so the copy
// is tested.
//
// Shape: `finding` states what the voice is doing now in plain words ("You
// have high vocal weight"), `tip` names a physical action to try next
// ("Say a light 'mm-hm?' …"), never a verdict ("not quite", "too heavy").
// Knowledge of performance, handbook §2.5; neutral words, §4.3; no
// "wrong", "fail", "push" or "harder" (design system, content fundamentals).
//
// Every tip is an exercise or cue from the handbook, cited per entry, so
// the advice is rooted in the same evidence as the curriculum.

import type { ZoneClass } from './zones.ts';

export type Coaching = {
  /** What we heard, stated plainly. */
  finding: string;
  /** One physical thing to try next; null when there is nothing to change. */
  tip: string | null;
};

// ——— Tips (each from the handbook) ———

export const TIPS = {
  // E3 "mhm" trigger (Sumian) + E1 pitch matching: seed the pitch on a light
  // hum. §1.2: raising pitch with a heavy voice strains, so the cue keeps it light.
  pitchUp: 'Hum a light “mm-hm?” on the note you want, then start the word right on that hum. Go up by lightening, not by getting louder.',
  // §1.2 base pitch settles where weight puts it; E11 resonant voice "mm-hm".
  pitchDown: 'Let it settle: say a relaxed “mm-hm”, then start the next phrase from that easier spot.',
  // §2.4 and §3.9: never reward F0 above the comfortable p90.
  pitchCeiling: 'Ease back down into your zone. Higher isn’t better here, and staying up there can strain your voice.',
  // E3 "aww puppy" / "mm-hm?" (Sumian); §1.8 loudness pulls back toward heavy weight.
  weightLighten: 'Say a soft “aww” like you’re talking to a puppy, then speak from that feeling. Keep the volume conversational: getting louder adds weight.',
  // E4 pitch slides for light weight; §1.4: don't hide weight with breathiness.
  weightSlide: 'Slide up on “ee” until your voice turns light and thin, then carry that lightness back down to speaking pitch. Keep the tone clear rather than airy.',
  // E9 tongue fronting, E10 lip spread (Carew et al. 2007; Kawitzky & McAllister 2020).
  brighten: 'Bring your tongue forward, as if you’re about to say “ee”, and spread your lips into a slight smile.',
  // E9: keep the tongue forward on back vowels.
  brightenBackVowels: 'Keep your tongue forward even on “oo” and “ah” sounds, and smile slightly instead of rounding your lips.',
  // §2.6 over-bright row: balance size with weight and pitch; §1.5 hollowness.
  soften: 'Relax the smile a little and let a bit of fullness back in, so it sounds warm rather than thin.',
  // E7 small-dog panting, E6 whisper siren (TVL): larynx height / size.
  size: 'Pant like a small dog, quick and light, and feel your throat get smaller. Then whisper “ee” from that same position.',
  // E15 intonation contours: emotionally coloured readings.
  melodyWider: 'Read it like exciting news for a friend: let the important words jump up, then fall back.',
  // E15 + §3.5 rising terminal contour.
  questionsRise: 'On a question, let the last word lift up at the end, like “really?”',
  // E1: listen, then hum along with the tone.
  matchUp: 'Play the note again and hum along with it, then slide up a little until the two sound like one.',
  matchDown: 'Play the note again and hum along with it, then let your hum settle down a little until the two sound like one.',
  matchHold: 'Take a breath first, then hold one easy hum without sliding around.',
  // §3.1: medians need enough voiced audio.
  moreVoice: 'Keep talking a little longer, at an easy, everyday volume, with the phone about an arm’s length away.',
  // E14 lock and speak: start from the held target.
  lockIn: 'Before each word, hum your target for a moment, then say the word on that hum.',
  // E18-adjacent: slow, isolated repetition of the hardest part (§2.5 KP).
  selfRate: 'Pick the one word that felt least like you and say just that word three times, slowly, in your target voice.',
} as const;

// ——— Pitch ———

export function pitchCoaching(cls: ZoneClass): Coaching {
  switch (cls) {
    case 'in':
      return { finding: 'Your pitch is in your target zone.', tip: null };
    case 'below':
      return { finding: 'Your pitch is under your target zone.', tip: TIPS.pitchUp };
    case 'above':
      return { finding: 'Your pitch is a little over your target zone.', tip: TIPS.pitchDown };
    case 'above-comfortable':
      return { finding: 'Your pitch went above your comfortable range.', tip: TIPS.pitchCeiling };
  }
}

/** A short cue for under the live trace (external focus, §2.5). */
export function livePitchCue(cls: ZoneClass | null): { state: string; cue: string | null } {
  switch (cls) {
    case null:
      return { state: 'Listening…', cue: null };
    case 'in':
      return { state: 'In your zone', cue: 'Keep it right there.' };
    case 'below':
      return { state: 'Under your zone', cue: 'Lift on a light “mm-hm?”' };
    case 'above':
      return { state: 'Over your zone', cue: 'Let it settle down a little.' };
    case 'above-comfortable':
      return { state: 'Above your comfortable range', cue: 'Ease down. No need to go this high.' };
  }
}

// ——— Vocal weight ———

/**
 * Weight, from the weight index (baseline SDs; positive = heavier, D10).
 * `aimSd` is the lesson's lightness target (Unit 3: 0.5 SD lighter), or
 * null outside a weight lesson, where only clearly heavier speech gets a tip.
 */
export function weightCoaching(index: number, opts: { aimSd: number | null; steady?: number }): Coaching {
  const steady = opts.steady ?? 0.5;
  if (index >= steady) {
    return { finding: 'You have high vocal weight right now: heavier than your starting point.', tip: TIPS.weightLighten };
  }
  if (opts.aimSd == null) {
    if (index <= -steady) return { finding: 'Your voice is lighter than your starting point.', tip: null };
    return { finding: 'Your vocal weight is about where you started.', tip: null };
  }
  if (index > -steady / 5) {
    return { finding: 'Your vocal weight is about where you started, which is still on the heavy side for this lesson.', tip: TIPS.weightSlide };
  }
  if (index > -opts.aimSd) {
    return {
      finding: `Your voice is lighter than your starting point by ${(-index).toFixed(1)}, but this lesson is aiming for ${opts.aimSd.toFixed(1)}.`,
      tip: TIPS.weightSlide,
    };
  }
  return { finding: `Your voice is lighter than your starting point by ${(-index).toFixed(1)}.`, tip: null };
}

// ——— Brightness (resonance) ———

/** Brightness against an F2 or resonance target: below = darker than the target. */
export function brightnessCoaching(cls: 'below' | 'in' | 'above'): Coaching {
  switch (cls) {
    case 'in':
      return { finding: 'Your brightness is in your target zone.', tip: null };
    case 'below':
      return { finding: 'Your resonance is on the dark side of your target.', tip: TIPS.brighten };
    case 'above':
      return { finding: 'Your resonance is brighter than your target.', tip: TIPS.soften };
  }
}

/** Vowel codes whose tongue position is back (Hillenbrand codes). */
const BACK_VOWELS = new Set(['uw', 'oo', 'oa', 'ah', 'aw', 'uh']);

/** Unit 5's vowel ladder: which vowels came out darker than the target. */
export function vowelCoaching(darker: { code: string; word: string }[], unmeasured: number): Coaching {
  if (darker.length === 0) {
    return {
      finding: unmeasured ? 'Every vowel we could measure was bright enough.' : 'Every vowel was bright enough.',
      tip: null,
    };
  }
  const words = darker.map((d) => `“${d.word}”`);
  const list = words.length === 1 ? words[0] : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
  const back = darker.some((d) => BACK_VOWELS.has(d.code));
  return {
    finding: `${list} came out darker than your target.`,
    tip: back ? TIPS.brightenBackVowels : TIPS.brighten,
  };
}

/** Unit 4: whispered size, as a percentage change from the ordinary whisper. */
export function whisperCoaching(pct: number, aimPct: number): Coaching {
  if (pct >= aimPct) return { finding: `Your whisper got ${pct}% brighter than your ordinary one.`, tip: null };
  if (pct < 0) return { finding: `Your whisper came out ${-pct}% darker than your ordinary one.`, tip: TIPS.size };
  return { finding: `Your whisper is ${pct}% brighter than your ordinary one; this step is aiming for ${aimPct}%.`, tip: TIPS.size };
}

// ——— Melody ———

export function melodyCoaching(
  gainSt: number,
  aimSt: number,
  rising: { share: number; aim: number } | null,
): Coaching {
  const range = `${gainSt >= 0 ? '+' : ''}${gainSt.toFixed(1)} semitones`;
  if (gainSt < aimSt) {
    return { finding: `Your melody is fairly flat: ${range} over your everyday reading, and this lesson is aiming for +${aimSt}.`, tip: TIPS.melodyWider };
  }
  if (rising && rising.share < rising.aim) {
    return {
      finding: `Your melody has good range (${range}), but only ${Math.round(rising.share * 100)}% of your questions rose at the end.`,
      tip: TIPS.questionsRise,
    };
  }
  return { finding: `Your melody moved ${range} more than your everyday reading.`, tip: null };
}

// ——— Pitch matching ———

/**
 * One matched note. `offsetCents` is the median of the attempt minus the
 * target (null when there was no voice); `heldMs` vs `holdMs` says whether
 * it held long enough.
 */
export function matchCoaching(offsetCents: number | null, heldMs: number, holdMs: number, toleranceCents: number): Coaching {
  if (heldMs >= holdMs) return { finding: `You held the note for ${(heldMs / 1000).toFixed(1)} s.`, tip: null };
  if (offsetCents == null) return { finding: 'We didn’t hear enough of a hum to measure.', tip: TIPS.moreVoice };
  const off = Math.round(Math.abs(offsetCents));
  if (offsetCents < -toleranceCents) return { finding: `You were about ${off} cents under the note.`, tip: TIPS.matchUp };
  if (offsetCents > toleranceCents) return { finding: `You were about ${off} cents over the note.`, tip: TIPS.matchDown };
  return {
    finding: `You found the note, but held it for ${(heldMs / 1000).toFixed(1)} s of ${(holdMs / 1000).toFixed(1)} s.`,
    tip: TIPS.matchHold,
  };
}

/** Across a set of notes: which way the misses leaned. */
export function matchSetCoaching(offsets: (number | null)[], toleranceCents: number): string | null {
  const under = offsets.filter((o) => o != null && o < -toleranceCents).length;
  const over = offsets.filter((o) => o != null && o > toleranceCents).length;
  if (under === 0 && over === 0) return offsets.some((o) => o != null) ? TIPS.matchHold : TIPS.moreVoice;
  return under >= over ? TIPS.matchUp : TIPS.matchDown;
}

// ——— Ear training ———

export type EarDimension = 'pitch' | 'brightness' | 'weight';

/** What to listen for, per dimension (§2.3; descriptions from §1.3–§1.4). */
export const LISTEN_FOR: Record<EarDimension, string> = {
  pitch: 'Listen for which one sits further up, like the next step on a staircase.',
  brightness: 'Brighter sounds smaller and more like “ee”; darker sounds bigger and hollow, more like “oo”.',
  weight: 'Lighter has less buzz; heavier has a low rumble you could almost feel in your chest.',
};

export function listenCoaching(dimension: EarDimension, correct: boolean, answer: string): Coaching {
  return correct
    ? { finding: `Yes, it was ${answer}.`, tip: null }
    : { finding: `It was ${answer}.`, tip: LISTEN_FOR[dimension] };
}

export function staircaseCoaching(dimension: EarDimension | null, accuracy: number, aim: number): string | null {
  if (accuracy >= aim) return null;
  return dimension ? LISTEN_FOR[dimension] : 'Play each pair twice before you answer, and listen for one thing at a time.';
}

// ——— Shared ———

export const NOT_ENOUGH_VOICE: Coaching = { finding: 'There wasn’t enough voice to measure yet.', tip: TIPS.moreVoice };
