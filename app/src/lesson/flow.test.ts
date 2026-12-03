import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Outcome } from '../curriculum/criteria.ts';
import { finalOutcomes, lessonFraction, lessonResult, stepFraction } from './flow.ts';

const out = (passed: boolean, performance = passed ? 1 : 0.3): Outcome => ({ passed, value: null, performance, why: '' });
const ex = (id: string, kind = 'staircase') => ({ id, pass: { kind } });

test('the bar moves inside a single-exercise lesson', () => {
  assert.equal(lessonFraction(0, 1, 0), 0);
  assert.equal(lessonFraction(0, 1, 0.5), 0.5);
  assert.equal(lessonFraction(1, 1), 1);
});

test('the bar counts finished exercises plus the current one', () => {
  assert.equal(lessonFraction(1, 4, 0.5), 0.375);
  assert.equal(lessonFraction(4, 4, 0.9), 1);
  // Never past the end or below zero, whatever a renderer reports.
  assert.equal(lessonFraction(2, 2, 5), 1);
  assert.equal(lessonFraction(0, 3, -1), 0);
  assert.equal(lessonFraction(0, 3, Number.NaN), 0);
  assert.equal(lessonFraction(0, 0), 0);
});

test('step fractions', () => {
  assert.equal(stepFraction(3, 10), 0.3);
  assert.equal(stepFraction(0, 0), 0);
  assert.equal(stepFraction(12, 10), 1);
});

test('a retry that passes replaces the miss before it', () => {
  const a = ex('a');
  const b = ex('b', 'completion');
  const runs = [
    { exercise: a, outcome: out(false) },
    { exercise: b, outcome: out(true) },
    { exercise: a, outcome: out(true) },
  ];
  const final = finalOutcomes(runs);
  assert.deepEqual(
    final.map((r) => [r.exercise.id, r.outcome.passed]),
    [
      ['a', true],
      ['b', true],
    ],
  );
  assert.deepEqual(lessonResult(runs), { passed: true, performance: 1 });
});

test('performance averages scored exercises only', () => {
  const runs = [
    { exercise: ex('a'), outcome: out(false, 0.4) },
    { exercise: ex('b'), outcome: out(true, 1) },
    { exercise: ex('c', 'completion'), outcome: out(true) },
  ];
  const r = lessonResult(runs);
  assert.equal(r.passed, false);
  assert.ok(Math.abs(r.performance - 0.7) < 1e-9);
});

test('a lesson with nothing scored counts as full performance', () => {
  assert.deepEqual(lessonResult([{ exercise: ex('i', 'completion'), outcome: out(true) }]), { passed: true, performance: 1 });
});
