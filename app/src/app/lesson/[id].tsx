import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import NewVoiceAudio from '../../../modules/newvoice-audio/src/NewVoiceAudioModule';
import { feedbackBaselineFrom, isBaselineSummary, type BaselineSummary } from '../../baseline/plan';
import { currentBaseline } from '../../baseline/store';
import { CURRICULUM } from '../../curriculum/content';
import type { Outcome } from '../../curriculum/criteria';
import { findLesson, lessonOpen, nextLesson, progress, unitComplete } from '../../curriculum/progress';
import { usesVoice, type Exercise } from '../../curriculum/types';
import type { Baseline, UtteranceSummary } from '../../feedback/types';
import { EffortPicker, RestPrompt } from '../../feedback/views/RestPrompt';
import type { StrainReason } from '../../feedback/strain';
import { pitchZone } from '../../feedback/zones';
import { currentMastery } from '../../learning/hlr';
import { practiceOrder, showWhy } from '../../learning/practice';
import { ExerciseView, SovtView, type ExerciseCtx } from '../../lesson/exercises';
import { finalOutcomes, lessonFraction, lessonResult, type ExerciseRun } from '../../lesson/flow';
import { currentSession, strainMonitor } from '../../lesson/sessionState';
import {
  addJournal,
  dayState,
  getSkill,
  latestEvidence,
  lessonSkill,
  loadAttempts,
  recentPassed,
  recordLessonRun,
  reportSymptoms,
  saveAttempt,
  startSession,
  symptomHistory,
  toRecord,
  unitSkill,
  updateSession,
} from '../../lesson/store';
import { BLOCK_TEXT } from '../../safety/copy';
import { CheckIn, HardStop, StopButton } from '../../safety/SafetyViews';
import { needsCooldown, referral, voicedBlock, type Block, type Referral, type Symptom } from '../../safety/rules';
import { useApp, useDb } from '../../state/AppState';
import { Body, Button, Caption, Card, Celebration, FeedbackSheet, Heading, LessonBar, Overline, Screen, StatTile, Title } from '../../ui/kit';
import { space, type, useTheme } from '../../ui/theme';

// Runs one lesson (Stage 5): the day's voice check-in, the warm-up, the
// exercises, the strain monitor's rest prompts, the stop button, and the
// cool-down, with the session and daily limits enforced throughout (§2.4).

type Phase =
  | { kind: 'loading' }
  | { kind: 'locked' }
  | { kind: 'checkin' }
  | { kind: 'warmup'; then: number }
  | { kind: 'exercise'; index: number }
  | { kind: 'result'; index: number; outcome: Outcome }
  | { kind: 'cooldown'; reason: Block | 'end' }
  | { kind: 'blocked'; block: Block }
  | { kind: 'hard-stop'; referral: Referral }
  | {
      kind: 'done';
      unitDone: boolean;
      passed: boolean;
      scored: number;
      hits: number;
      minutes: number;
      tips: string[];
      next: { id: string; title: string } | null;
    };

/** Titles for a met target, rotated so the sheet doesn't repeat itself. */
const NICE = ['Nice work!', 'That’s it!', 'Lovely and easy!', 'Right in your zone!'];

export default function LessonScreen() {
  const { id, refresher, again } = useLocalSearchParams<{ id: string; refresher?: string; again?: string }>();
  // Keyed by lesson (and retry), so "Next" and "Try again" start from scratch.
  return <LessonRun key={`${id}-${refresher ?? ''}-${again ?? ''}`} id={id} isRefresher={refresher === '1'} />;
}

function LessonRun({ id, isRefresher }: { id: string; isRefresher: boolean }) {
  const db = useDb();
  const { user, quickExit } = useApp();
  const { c } = useTheme();
  // One stable lookup per lesson. findLesson returns a new object each call;
  // left unmemoised, every render re-ran the start-up effect below, which put
  // the lesson back at its first exercise after each step (the "Continue
  // loops back to the start" bug, D27).
  const found = useMemo(() => findLesson(CURRICULUM, id), [id]);
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [summary, setSummary] = useState<BaselineSummary | null>(null);
  const [baseline, setBaseline] = useState<Baseline | null>(null);
  const [level, setLevel] = useState(0);
  const [mastery, setMastery] = useState(0);
  const [acquired, setAcquired] = useState(false);
  const [reasons, setReasons] = useState<StrainReason[]>([]);
  const [effort, setEffort] = useState<number | null>(null);
  // Remounts the exercise for a retry or after a rest.
  const [nonce, setNonce] = useState(0);
  // Progress bar: exercises finished, and how far into the current one.
  const [doneCount, setDoneCount] = useState(0);
  const [within, setWithin] = useState(0);
  const outcomes = useRef<ExerciseRun<Exercise>[]>([]);
  const started = useRef(false);
  const finishing = useRef(false);
  const handled = useRef(new Set<string>());
  const seed = useMemo(() => Math.floor(Date.now() / 1000), []);

  const exercises = useMemo(() => {
    if (!found) return [];
    let list = found.lesson.exercises;
    // Quiet mode skips loud exercises (§4.3); they never gate a unit (validate.ts).
    if (user?.quietMode) list = list.filter((e) => e.volume !== 'loud');
    // A refresher re-runs the measured exercises in random order (§2.5).
    if (isRefresher) {
      const scored = list.filter((e) => e.pass.kind !== 'completion' && e.type !== 'info');
      list = practiceOrder(scored.length ? scored : list.filter((e) => e.type !== 'info'), true, seed);
    }
    return list;
  }, [found, user?.quietMode, isRefresher, seed]);

  // The starting point and skill state. Reloads if a starting point is
  // recorded mid-lesson (the Setup lesson links to it).
  useEffect(() => {
    if (!found) return;
    let live = true;
    void (async () => {
      const row = await currentBaseline(db, user?.baselineId);
      const [lessonState, unitState] = await Promise.all([getSkill(db, lessonSkill(found.lesson.id)), getSkill(db, unitSkill(found.unit.id))]);
      if (!live) return;
      setSummary(row && isBaselineSummary(row.summary) ? row.summary : null);
      setBaseline(row ? feedbackBaselineFrom(row.summary) : null);
      setLevel(unitState.level);
      setMastery(currentMastery(lessonState.mastery, lessonState.memory, Date.now()));
      setAcquired(lessonState.memory.successes > 0);
    })();
    return () => {
      live = false;
    };
  }, [db, found, user?.baselineId]);

  // Where the lesson starts: locked, the day's check-in, a hard stop, or the
  // first exercise. Runs once; after that only the user's actions move it.
  useEffect(() => {
    if (!found || started.current) return;
    started.current = true;
    void (async () => {
      const attempts = await loadAttempts(db);
      const p = progress(CURRICULUM, user?.track ?? 'default', attempts.map(toRecord), { baselineStored: user?.baselineId != null });
      if (!lessonOpen(p, found.lesson.id)) return setPhase({ kind: 'locked' });
      const day = await dayState(db);
      const voiced = exercises.some(usesVoice);
      if (day.hardStopToday && voiced) return setPhase({ kind: 'hard-stop', referral: referral(await symptomHistory(db), Date.now()) });
      if (voiced && !day.checkedInToday) return setPhase({ kind: 'checkin' });
      await goTo(0);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, found]);

  // Leaving the lesson stops the microphone, and saves the voice time of an
  // exercise left mid-capture (its useVoice reports it as it unmounts).
  const persistRef = useRef<() => Promise<void>>(async () => {});
  useEffect(
    () => () => {
      void NewVoiceAudio.stop().catch(() => {});
      setTimeout(() => void persistRef.current().catch(() => {}), 0);
    },
    [],
  );

  const session = useCallback(async () => {
    const s = currentSession();
    if (s.sessionId == null) s.sessionId = await startSession(db, 'lesson');
    return s;
  }, [db]);

  const persistSession = useCallback(async () => {
    const s = currentSession();
    if (s.sessionId == null) return;
    await updateSession(db, s.sessionId, {
      voicedS: s.voicedMinutes * 60,
      warmupDone: s.warmupAt != null,
      cooldownDone: s.cooldownDone,
      listenTrials: s.listenTrials,
      lessonsDone: s.lessonsDone,
    });
  }, [db]);
  persistRef.current = persistSession;

  /** Decides what comes before exercise `index`: a warm-up, a limit, or the exercise itself. */
  const goTo = async (index: number): Promise<void> => {
    if (index >= exercises.length) return finishLesson();
    const e = exercises[index];
    if (usesVoice(e)) {
      const s = await session();
      const day = await dayState(db);
      const block = voicedBlock('practice', s, day, Date.now());
      if (block === 'warmup-needed') return setPhase({ kind: 'warmup', then: index });
      if (block === 'hard-stop') return setPhase({ kind: 'hard-stop', referral: referral(await symptomHistory(db), Date.now()) });
      if (block) return setPhase(needsCooldown(s) ? { kind: 'cooldown', reason: block } : { kind: 'blocked', block });
    }
    setWithin(0);
    setPhase({ kind: 'exercise', index });
  };

  const finishLesson = async (): Promise<void> => {
    if (!found || finishing.current) return;
    const s = currentSession();
    if (needsCooldown(s)) return setPhase({ kind: 'cooldown', reason: 'end' });
    finishing.current = true;
    setPhase({ kind: 'loading' });
    // Each exercise's last attempt counts: a retry that passes replaces the miss before it.
    const final = finalOutcomes(outcomes.current);
    const scored = final.filter((o) => o.exercise.pass.kind !== 'completion');
    const { passed, performance } = lessonResult(outcomes.current);
    const unitScoredIds = found.unit.lessons.flatMap((l) => l.exercises).filter((e) => e.pass.kind !== 'completion').map((e) => e.id);
    await recordLessonRun(db, found.lesson.id, found.unit.id, performance, passed, await recentPassed(db, unitScoredIds));
    s.lessonsDone += 1;
    await session();
    await persistSession();
    const attempts = (await loadAttempts(db)).map(toRecord);
    const progressCtx = { baselineStored: user?.baselineId != null };
    const unitDone = unitComplete(found.unit, attempts, progressCtx);
    const after = nextLesson(progress(CURRICULUM, user?.track ?? 'default', attempts, progressCtx));
    setDoneCount(exercises.length);
    // What to carry into next time: the tips from the parts that didn't land, once each.
    const tips = [...new Set(scored.filter((o) => !o.outcome.passed && o.outcome.tip).map((o) => o.outcome.tip!))].slice(0, 2);
    setPhase({
      kind: 'done',
      unitDone,
      passed,
      scored: scored.length,
      hits: scored.filter((o) => o.outcome.passed).length,
      minutes: Math.round(s.voicedMinutes),
      tips,
      next: after && after.lesson.id !== found.lesson.id ? { id: after.lesson.id, title: after.lesson.title } : null,
    });
  };

  const onExerciseDone = async (index: number, outcome: Outcome, evidence?: unknown) => {
    if (!found) return;
    // One result per run of an exercise, even if a timer and a tap both finish it.
    const key = `${index}-${nonce}`;
    if (handled.current.has(key)) return;
    handled.current.add(key);
    const e = exercises[index];
    const s = await session();
    await saveAttempt(db, { sessionId: s.sessionId, lessonId: found.lesson.id, exerciseId: e.id, refresher: isRefresher, outcome, evidence });
    outcomes.current.push({ exercise: e, outcome });
    await persistSession();
    setDoneCount((n) => Math.max(n, index + 1));
    if (e.type === 'info' || e.type === 'journal') return goTo(index + 1);
    setEffort(null);
    setPhase({ kind: 'result', index, outcome });
  };

  const onUtterance = useCallback(
    (u: UtteranceSummary) => {
      const found = strainMonitor(baseline?.comfortableP90St ?? null).addUtterance(u);
      if (found.length) {
        void NewVoiceAudio.stop().catch(() => {});
        setReasons((r) => [...new Set([...r, ...found])]);
      }
    },
    [baseline],
  );

  const stopForSymptoms = async (symptoms: Symptom[]) => {
    await NewVoiceAudio.stop().catch(() => {});
    await reportSymptoms(db, symptoms);
    await persistSession();
    setPhase({ kind: 'hard-stop', referral: referral(await symptomHistory(db), Date.now()) });
  };

  const ctx: ExerciseCtx | null = useMemo(() => {
    const zone = baseline ? pitchZone(baseline, user?.goal ?? null, level) : null;
    return {
      overline: found ? `${found.lesson.title}${isRefresher ? ' · refresher' : ''}` : '',
      baseline,
      goal: user?.goal ?? null,
      level,
      mastery,
      acquired,
      pitchZone: zone,
      weightBaseline: summary?.weightBaseline ?? null,
      formantCeilingHz: summary?.formantCeilingHz ?? null,
      baselineStored: user?.baselineId != null,
      seed,
      onUtterance,
      addVoicedSeconds: (sec) => {
        const s = currentSession();
        s.voicedMinutes += sec / 60;
        // New voice use after a cool-down needs another one (§2.4).
        if (sec > 0) s.cooldownDone = false;
      },
      addListenTrials: (n) => {
        currentSession().listenTrials += n;
      },
      evidenceOf: (exerciseId) => latestEvidence(db, exerciseId),
      saveJournal: (text, prompt) => addJournal(db, { text, prompt, lessonId: found?.lesson.id ?? null }),
      reportProgress: setWithin,
    };
  }, [baseline, user, level, mastery, acquired, summary, seed, onUtterance, db, found, isRefresher]);

  if (!found) {
    return (
      <Screen>
        <Body>That lesson doesn’t exist.</Body>
      </Screen>
    );
  }

  const exitHome = () => router.dismissTo('/');
  // Warm-up and cool-down don't move the lesson's bar.
  const sovtCtx: ExerciseCtx = { ...ctx!, reportProgress: undefined };
  const current = phase.kind === 'exercise' || phase.kind === 'result' ? exercises[phase.index] : null;
  const voiced = current != null && usesVoice(current);

  let body: React.ReactNode = null;
  let sheet: React.ReactNode = null;
  switch (phase.kind) {
    case 'loading':
      body = <Caption>Loading…</Caption>;
      break;
    case 'locked':
      body = (
        <>
          <Title>Not open yet</Title>
          <Body>Finish the lessons before this one first.</Body>
          <Button label="Back" onPress={exitHome} />
        </>
      );
      break;
    case 'checkin':
      body = (
        <CheckIn
          onDone={async (symptoms) => {
            await reportSymptoms(db, symptoms);
            if (symptoms.length) return setPhase({ kind: 'hard-stop', referral: referral(await symptomHistory(db), Date.now()) });
            void goTo(0);
          }}
        />
      );
      break;
    case 'warmup':
      body = (
        <SovtView
          exercise={CURRICULUM.warmup}
          ctx={sovtCtx}
          onDone={async () => {
            currentSession().warmupAt = Date.now();
            await persistSession();
            setWithin(0);
            setPhase({ kind: 'exercise', index: phase.then });
          }}
        />
      );
      break;
    case 'cooldown':
      body = (
        <>
          {phase.reason !== 'end' ? (
            <Card>
              <Heading>{BLOCK_TEXT[phase.reason].title}</Heading>
              <Body>{BLOCK_TEXT[phase.reason].body}</Body>
            </Card>
          ) : null}
          <SovtView
            exercise={CURRICULUM.cooldown}
            ctx={sovtCtx}
            onDone={async () => {
              currentSession().cooldownDone = true;
              await persistSession();
              if (phase.reason === 'end') void finishLesson();
              else setPhase({ kind: 'blocked', block: phase.reason });
            }}
          />
        </>
      );
      break;
    case 'blocked':
      body = (
        <>
          <Title>{BLOCK_TEXT[phase.block].title}</Title>
          <Body>{BLOCK_TEXT[phase.block].body}</Body>
          <Button label="Back to home" onPress={exitHome} />
        </>
      );
      break;
    case 'hard-stop':
      body = <HardStop referral={phase.referral} onClose={exitHome} />;
      break;
    case 'exercise':
      body = <ExerciseView key={`${phase.index}-${nonce}`} exercise={exercises[phase.index]} ctx={ctx!} onDone={(o, ev) => void onExerciseDone(phase.index, o, ev)} />;
      break;
    case 'result': {
      const e = exercises[phase.index];
      const scored = e.pass.kind !== 'completion';
      const met = !scored || phase.outcome.passed;
      // Knowledge of performance early, knowledge of results later (§2.5); checkpoints
      // always explain, and a missed target always says what to try (D26).
      const why = !scored || !phase.outcome.passed || showWhy(mastery) || found.lesson.checkpoint;
      body = (
        <>
          <Overline>{ctx?.overline}</Overline>
          <Title>{e.title}</Title>
          {usesVoice(e) ? (
            <Card>
              <EffortPicker
                value={effort}
                onPick={(n) => {
                  setEffort(n);
                  const found = strainMonitor(baseline?.comfortableP90St ?? null).reportEffort(n);
                  if (found.length) setReasons((r) => [...new Set([...r, ...found])]);
                }}
              />
            </Card>
          ) : null}
        </>
      );
      sheet = (
        <FeedbackSheet
          tone={met ? 'zone' : 'adjust'}
          title={met ? (scored ? NICE[(phase.index + nonce) % NICE.length] : 'Done') : 'Here’s what to try'}
          finding={why ? phase.outcome.why : undefined}
          tip={met ? null : phase.outcome.tip}
        >
          <View style={styles.sheetButtons}>
            {scored && !phase.outcome.passed ? (
              <View style={styles.flex}>
                <Button
                  label="Try again"
                  kind="secondary"
                  onPress={() => {
                    setNonce((n) => n + 1);
                    // Through goTo, so the session and daily limits still apply.
                    void goTo(phase.index);
                  }}
                />
              </View>
            ) : null}
            <View style={styles.flex}>
              <Button label="Continue" onPress={() => void goTo(phase.index + 1)} />
            </View>
          </View>
        </FeedbackSheet>
      );
      break;
    }
    case 'done': {
      const unitOpened = phase.unitDone && found.lesson.checkpoint;
      body = (
        <>
          <Celebration
            overline={`${found.lesson.title} · lesson done`}
            title={unitOpened ? `${found.unit.title}: complete!` : phase.passed ? 'Nice, easy work!' : 'Good session'}
            body={
              unitOpened
                ? 'The next unit is open.'
                : phase.passed
                  ? `${phase.minutes > 0 ? `${phase.minutes} minutes of gentle practice. ` : ''}Every part landed.`
                  : 'Some parts are worth another go another day. Here’s what to bring with you.'
            }
          />
          <View style={styles.stats}>
            {phase.scored > 0 ? <StatTile value={`${phase.hits}/${phase.scored}`} label="on target" /> : null}
            <StatTile value={`${phase.minutes}`} label="voice minutes" />
            {effort != null ? <StatTile value={`${effort}/10`} label={effort <= 3 ? 'effort, felt easy' : 'effort'} /> : null}
          </View>
          {phase.tips.length ? (
            <Card>
              <Text style={[type.label, styles.tipHead, { color: c.brand }]}>NEXT TIME, TRY THIS</Text>
              {phase.tips.map((t) => (
                <Text key={t} style={[type.body, styles.tipLine, { color: c.ink }]}>
                  {t}
                </Text>
              ))}
            </Card>
          ) : null}
        </>
      );
      const again = () =>
        router.replace({
          pathname: '/lesson/[id]',
          params: isRefresher ? { id: found.lesson.id, refresher: '1', again: String(Date.now()) } : { id: found.lesson.id, again: String(Date.now()) },
        });
      const next = phase.next && !isRefresher ? phase.next : null;
      sheet = (
        <View style={styles.doneFooter}>
          {next ? <Button label={`Next: ${next.title}`} onPress={() => router.replace({ pathname: '/lesson/[id]', params: { id: next.id } })} /> : null}
          {!phase.passed ? <Button label="Try this lesson again" kind="secondary" onPress={again} /> : null}
          <Button label="Back to path" kind={next ? 'secondary' : 'primary'} onPress={exitHome} />
        </View>
      );
      break;
    }
  }

  const total = Math.max(1, exercises.length);
  const fraction =
    phase.kind === 'done' || (phase.kind === 'cooldown' && phase.reason === 'end')
      ? 1
      : phase.kind === 'exercise'
        ? lessonFraction(phase.index, exercises.length, within)
        : phase.kind === 'result'
          ? lessonFraction(phase.index + 1, exercises.length)
          : lessonFraction(doneCount, exercises.length);
  const step = phase.kind === 'exercise' ? phase.index : phase.kind === 'result' ? phase.index + 1 : phase.kind === 'done' ? exercises.length : doneCount;
  return (
    <>
      <Screen
        edges={['top', 'bottom']}
        header={
          <View style={styles.flex}>
            <LessonBar onClose={exitHome} value={fraction} label={`Exercise ${Math.min(step + 1, total)} of ${total}`} onExit={quickExit} />
          </View>
        }
        sheet={sheet ?? undefined}
        footer={voiced && phase.kind === 'exercise' ? <StopButton onStop={(s) => void stopForSymptoms(s)} /> : undefined}
      >
        {body}
      </Screen>
      <RestPrompt
        reasons={reasons}
        onRested={() => {
          strainMonitor(baseline?.comfortableP90St ?? null).acknowledgeRest();
          setReasons([]);
          // Go back to the start of the interrupted exercise.
          if (phase.kind === 'exercise') setNonce((n) => n + 1);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sheetButtons: { flexDirection: 'row', gap: space[3] },
  stats: { flexDirection: 'row', gap: space[2], marginBottom: space[4] },
  tipHead: { letterSpacing: 1.1, marginBottom: space[2] },
  tipLine: { marginBottom: space[2] },
  doneFooter: { paddingHorizontal: space[6], paddingBottom: space[6] },
});
