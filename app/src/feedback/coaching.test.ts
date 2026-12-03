import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  brightnessCoaching,
  LISTEN_FOR,
  listenCoaching,
  livePitchCue,
  matchCoaching,
  matchSetCoaching,
  melodyCoaching,
  pitchCoaching,
  TIPS,
  vowelCoaching,
  weightCoaching,
  whisperCoaching,
  type Coaching,
} from './coaching.ts';

// D26: feedback is a finding plus something to try, never a verdict.
// Verdict words the owner ruled out ("not quite", "too heavy") and the
// design system's words to avoid (wrong, failed, fix, push, harder).
const VERDICT = /\b(not quite|too heavy|too dark|too low|too high|wrong|fail\w*|fix|push\w*|harder|bad|incorrect)\b/i;

const all: Coaching[] = [
  ...(['in', 'below', 'above', 'above-comfortable'] as const).map(pitchCoaching),
  ...(['in', 'below', 'above'] as const).map(brightnessCoaching),
  weightCoaching(1.2, { aimSd: null }),
  weightCoaching(0, { aimSd: 0.5 }),
  weightCoaching(-0.3, { aimSd: 0.5 }),
  weightCoaching(-0.8, { aimSd: 0.5 }),
  whisperCoaching(3, 8),
  whisperCoaching(-4, 8),
  melodyCoaching(1, 3, null),
  melodyCoaching(4, 3, { share: 0.2, aim: 0.6 }),
  matchCoaching(-80, 0, 600, 50),
  matchCoaching(90, 0, 600, 50),
  matchCoaching(10, 300, 600, 50),
  matchCoaching(null, 0, 600, 50),
  vowelCoaching([{ code: 'uw', word: "who'd" }], 0),
  listenCoaching('weight', false, 'the second one'),
];

test('no coaching line reads as a verdict', () => {
  for (const c of all) {
    assert.doesNotMatch(c.finding, VERDICT, c.finding);
    if (c.tip) assert.doesNotMatch(c.tip, VERDICT, c.tip);
  }
  for (const t of Object.values(TIPS)) assert.doesNotMatch(t, VERDICT, t);
  for (const t of Object.values(LISTEN_FOR)) assert.doesNotMatch(t, VERDICT, t);
});

test('heavy weight: names it and gives a concrete action (the owner’s example)', () => {
  const c = weightCoaching(1.2, { aimSd: null });
  assert.match(c.finding, /^You have high vocal weight/);
  assert.equal(c.tip, TIPS.weightLighten);
  // E3 trigger and §1.8 loudness, from the handbook.
  assert.match(c.tip!, /“aww”/);
  assert.match(c.tip!, /louder adds weight/);
});

test('weight in a lightness lesson: about the same and partway both coach the slide (E4)', () => {
  assert.match(weightCoaching(0, { aimSd: 0.5 }).finding, /still on the heavy side for this lesson/);
  assert.equal(weightCoaching(0, { aimSd: 0.5 }).tip, TIPS.weightSlide);
  assert.match(weightCoaching(-0.3, { aimSd: 0.5 }).finding, /lighter than your starting point by 0\.3, but this lesson is aiming for 0\.5/);
  assert.equal(weightCoaching(-0.8, { aimSd: 0.5 }).tip, null);
  // §1.4: breathiness is not the way to lightness.
  assert.match(TIPS.weightSlide, /clear rather than airy/);
});

test('every miss gets a tip; every hit gets none', () => {
  for (const cls of ['below', 'above', 'above-comfortable'] as const) assert.ok(pitchCoaching(cls).tip);
  assert.equal(pitchCoaching('in').tip, null);
  assert.ok(brightnessCoaching('below').tip);
  assert.equal(brightnessCoaching('in').tip, null);
  assert.equal(whisperCoaching(10, 8).tip, null);
  assert.equal(melodyCoaching(4, 3, { share: 0.8, aim: 0.6 }).tip, null);
  assert.equal(matchCoaching(0, 700, 600, 50).tip, null);
});

test('directions are right: under the note says go up, over says settle', () => {
  assert.equal(matchCoaching(-80, 0, 600, 50).tip, TIPS.matchUp);
  assert.match(matchCoaching(-80, 0, 600, 50).finding, /80 cents under/);
  assert.equal(matchCoaching(90, 0, 600, 50).tip, TIPS.matchDown);
  assert.equal(matchCoaching(10, 300, 600, 50).tip, TIPS.matchHold);
  assert.equal(matchSetCoaching([-80, -70, 60], 50), TIPS.matchUp);
  assert.equal(matchSetCoaching([80, null], 50), TIPS.matchDown);
  assert.equal(pitchCoaching('below').tip, TIPS.pitchUp);
  // Safety coupling (§2.4): above the comfortable range always says come down.
  assert.match(pitchCoaching('above-comfortable').tip!, /Ease back down/);
  assert.match(livePitchCue('above-comfortable').cue!, /Ease down/);
});

test('vowel ladder names the darker vowels and uses the back-vowel cue for them (E9)', () => {
  const back = vowelCoaching([{ code: 'uw', word: "who'd" }, { code: 'oo', word: 'hood' }], 0);
  assert.match(back.finding, /“who'd” and “hood” came out darker/);
  assert.equal(back.tip, TIPS.brightenBackVowels);
  assert.equal(vowelCoaching([{ code: 'iy', word: 'heed' }], 0).tip, TIPS.brighten);
  assert.equal(vowelCoaching([], 1).tip, null);
});

test('ear training: a miss says the answer and what to listen for', () => {
  const c = listenCoaching('brightness', false, 'the second one');
  assert.equal(c.finding, 'It was the second one.');
  assert.equal(c.tip, LISTEN_FOR.brightness);
  assert.equal(listenCoaching('pitch', true, 'the first one').tip, null);
});
