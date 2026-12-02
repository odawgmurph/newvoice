// Pure helpers for the lesson runner (app/src/app/lesson/[id].tsx): how far
// through the lesson the user is, for the progress bar, and what a finished
// lesson adds up to, for the completion screen and the skill update.

import type { Outcome } from '../curriculum/criteria.ts';

const clamp01 = (x: number) => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0);

/**
 * Share of the lesson done (0–1): whole exercises finished plus the share of
 * the current one (a listening trial, a note, a line…). Single-exercise
 * lessons, the most common kind, move the bar through their own steps.
 */
export function lessonFraction(exercisesDone: number, total: number, withinCurrent = 0): number {
  if (total <= 0) return 0;
  const done = Math.max(0, Math.min(exercisesDone, total));
  if (done >= total) return 1;
  return clamp01((done + clamp01(withinCurrent)) / total);
}

/** Share of an exercise done after `done` of `total` steps. */
export function stepFraction(done: number, total: number): number {
  return total > 0 ? clamp01(done / total) : 0;
}

export type ExerciseRun<E extends { id: string }> = { exercise: E; outcome: Outcome };

/**
 * The attempt that counts for each exercise: the last one, so a retry that
 * passes replaces the miss before it. Keeps the order exercises first ran in.
 */
export function finalOutcomes<E extends { id: string }>(runs: ExerciseRun<E>[]): ExerciseRun<E>[] {
  const last = new Map<string, ExerciseRun<E>>();
  for (const r of runs) {
    last.delete(r.exercise.id);
    last.set(r.exercise.id, r);
  }
  const order = [...new Set(runs.map((r) => r.exercise.id))];
  return order.map((id) => last.get(id)!);
}

/**
 * A lesson run's result: passed when every exercise's final attempt passed;
 * performance is the mean over scored exercises (1 when none is scored).
 */
export function lessonResult<E extends { id: string; pass: { kind: string } }>(
  runs: ExerciseRun<E>[],
): { passed: boolean; performance: number } {
  const final = finalOutcomes(runs);
  const scored = final.filter((r) => r.exercise.pass.kind !== 'completion');
  const performance = scored.length ? scored.reduce((s, r) => s + clamp01(r.outcome.performance), 0) / scored.length : 1;
  return { passed: final.every((r) => r.outcome.passed), performance };
}
