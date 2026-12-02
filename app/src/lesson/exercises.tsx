import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { WeightBaseline } from '../../modules/newvoice-audio/src/NewVoiceAudio.types';
import {
  completed,
  evaluateFreeSpeech,
  evaluateInZone,
  evaluatePitchMatch,
  evaluateResonanceVowels,
  evaluateSelfRated,
  evaluateStaircase,
  evaluateStRange,
  evaluateWeightLighter,
  evaluateWhisperRise,
  longestMatchMs,
  median,
  resonanceTarget,
  zoneShares,
  type Outcome,
  type PitchMatchItem,
} from '../curriculum/criteria';
import { pitchTargets } from '../curriculum/items';
import type * as C from '../curriculum/types';
import { answer, difference, startStaircase } from '../eartraining/staircase';
import { makeTrial, renderPromptTone, renderTrial } from '../eartraining/synth';
import { listenCoaching, livePitchCue, matchCoaching } from '../feedback/coaching';
import { pitchAxis } from '../feedback/geometry';
import type { Baseline, Goal, UtteranceSummary } from '../feedback/types';
import { PitchTrace } from '../feedback/views/PitchTrace';
import { classifyPitch, f2Zone, GOAL_RESONANCE_POSITION, stToHz, type PitchZone } from '../feedback/zones';
import { feedbackMode, practiceOrder } from '../learning/practice';
import { Body, Button, Caption, Card, Choice, ErrorText, ExerciseHeading, FeedbackSheet, Field, Heading, MicButton, RoundButton } from '../ui/kit';
import { radius, space, type, useTheme } from '../ui/theme';
import { stepFraction } from './flow';
import { freeSpeech, HOP_S, melodyUtterances, pitchTrack, vowelScore, weightEvidence, whisperF2, zoneFrames } from './evidence';
import { play, stopPlayback } from './playback';
import { useVoice } from './useVoice';

// One renderer per exercise type (Stage 5). Each measures what its
// criterion needs, then calls `onDone(outcome, evidence)`. Evidence holds
// numbers only; audio never reaches JavaScript (D1).

export type ExerciseCtx = {
  /** The lesson's name, shown above each exercise's instruction. */
  overline: string;
  baseline: Baseline | null;
  goal: Goal | null;
  level: number;
  /** Decayed mastery of this lesson's skill: drives feedback fading (§2.5). */
  mastery: number;
  /** The lesson has been passed before: items run in random order (§2.5). */
  acquired: boolean;
  pitchZone: PitchZone | null;
  weightBaseline: WeightBaseline | null;
  formantCeilingHz: number | null;
  baselineStored: boolean;
  seed: number;
  onUtterance: (u: UtteranceSummary) => void;
  addVoicedSeconds: (s: number) => void;
  addListenTrials: (n: number) => void;
  /** Evidence of the latest attempt at an exercise (references). */
  evidenceOf: <T>(exerciseId: string) => Promise<T | null>;
  /** Journal saving. */
  saveJournal: (text: string, prompt: string) => Promise<void>;
  /** How far through this exercise the user is (0–1), for the lesson's progress bar. */
  reportProgress?: (fraction: number) => void;
};

export type ExerciseProps<E extends C.Exercise = C.Exercise> = {
  exercise: E;
  ctx: ExerciseCtx;
  onDone: (outcome: Outcome, evidence?: unknown) => void;
};

export function ExerciseView(p: ExerciseProps) {
  const e = p.exercise;
  switch (e.type) {
    case 'info':
      return <InfoView {...p} exercise={e} />;
    case 'listen':
      return <ListenView {...p} exercise={e} />;
    case 'match-pitch':
      return <MatchPitchView {...p} exercise={e} />;
    case 'glide':
      return <GlideView {...p} exercise={e} />;
    case 'hold':
      return <HoldView {...p} exercise={e} />;
    case 'whisper':
      return <WhisperView {...p} exercise={e} />;
    case 'vowel-ladder':
      return <LadderView {...p} exercise={e} />;
    case 'read':
      return <ReadView {...p} exercise={e} />;
    case 'free-speech':
      return <FreeSpeechView {...p} exercise={e} />;
    case 'self-rate':
      return <SelfRateView {...p} exercise={e} />;
    case 'mission':
      return <MissionView {...p} exercise={e} />;
    case 'journal':
      return <JournalView {...p} exercise={e} />;
    case 'sovt':
      return <SovtView {...p} exercise={e} />;
  }
}

// ——— Shared pieces ———

function Prompt({ e, ctx, step }: { e: C.Exercise; ctx?: ExerciseCtx; step?: string }) {
  const overline = [ctx?.overline, step].filter(Boolean).join(' · ');
  return <ExerciseHeading overline={overline || undefined} title={e.title} body={e.prompt || undefined} />;
}

function NeedsBaseline() {
  return (
    <Card>
      <Body>This exercise measures against your starting point, which isn’t recorded yet.</Body>
      <Button label="Record your starting point" onPress={() => router.push({ pathname: '/baseline', params: { from: 'lesson' } })} />
    </Card>
  );
}

function BigText({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  return <Text style={[type.title, styles.big, { color: c.ink }]}>{children}</Text>;
}

function Pills({ n, value, onPick, label }: { n: number; value: number | null; onPick: (i: number) => void; label: (i: number) => string }) {
  const { c } = useTheme();
  return (
    <View style={styles.pills} accessibilityRole="radiogroup">
      {Array.from({ length: n }, (_, i) => (
        <Pressable
          key={i}
          accessibilityRole="radio"
          accessibilityLabel={label(i)}
          accessibilityState={{ selected: value === i }}
          onPress={() => onPick(i)}
          style={[styles.pill, { borderColor: value === i ? c.brand : c.line, backgroundColor: value === i ? c.brandTint : c.surface200 }]}
        >
          <Text style={[type.readoutSm, { color: c.ink }]}>{i}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Live pitch view; hidden in summary mode (feedback fading, §2.5). */
function LivePitch({ voice, zone, live, extra }: { voice: ReturnType<typeof useVoice>; zone: PitchZone | null; live: boolean; extra?: number[] }) {
  const axis = useMemo(() => pitchAxis(zone ? [zone.lo, zone.hi, zone.comfortableP90St, ...(extra ?? [])] : extra ?? []), [zone, extra]);
  if (!live) {
    return voice.running ? (
      <Card>
        <Heading>Feedback after you finish</Heading>
        <Body>Live feedback is resting for this round. Trust your ear; you’ll hear how it went at the end.</Body>
      </Card>
    ) : null;
  }
  return (
    <>
      <PitchTrace points={voice.trace} tEnd={voice.now} axis={axis} zone={zone} />
      {zone && voice.running ? <LiveCue zone={zone} st={voice.readout?.pitchSt ?? null} /> : null}
    </>
  );
}

/** Where the voice is right now and what to do about it (external focus, §2.5). */
function LiveCue({ zone, st }: { zone: PitchZone; st: number | null }) {
  const { c } = useTheme();
  const cls = st != null && Number.isFinite(st) ? classifyPitch(st, zone) : null;
  const { state, cue } = livePitchCue(cls);
  const colour = cls === 'in' ? c.zone : cls === 'above-comfortable' ? c.dimBrightness : cls ? c.dimPitch : c.inkMuted;
  return (
    <View style={styles.cue} accessibilityLiveRegion="polite">
      <Text style={[type.label, { color: colour }]}>{state}</Text>
      {cue ? <Text style={[type.body, { color: c.ink }]}>{cue}</Text> : null}
    </View>
  );
}

function F2Readout({ hz, target, label = 'Brightness (F2)' }: { hz: number | null; target: { lo: number; hi: number } | null; label?: string }) {
  const { c } = useTheme();
  const inZone = hz != null && target != null && hz >= target.lo && hz <= target.hi;
  return (
    <View style={[styles.readout, { borderColor: inZone ? c.zone : c.line, backgroundColor: inZone ? c.zoneTint : c.surface200 }]}>
      <Text style={[type.label, { color: c.inkMuted }]}>{label}</Text>
      <Text style={[type.readout, { color: c.ink }]}>{hz != null ? `${Math.round(hz)} Hz` : '—'}</Text>
      {target ? <Text style={[type.caption, { color: c.inkMuted }]}>Band {Math.round(target.lo)}–{Math.round(target.hi)} Hz</Text> : null}
      {hz != null && target != null ? (
        <Text style={[type.body, { color: c.ink, marginTop: space[1] }]}>
          {inZone ? 'In your band. Keep that shape.' : hz < target.lo ? 'Darker than your band: bring your tongue forward and smile slightly.' : 'Brighter than your band: relax the smile a little.'}
        </Text>
      ) : null}
    </View>
  );
}

/** Reports this exercise's progress to the lesson whenever it changes. */
function useReportProgress(ctx: ExerciseCtx, fraction: number) {
  const report = ctx.reportProgress;
  useEffect(() => {
    report?.(fraction);
  }, [report, fraction]);
}

const outcomeFor = (pass: C.Criterion, evaluate: () => Outcome): Outcome => (pass.kind === 'completion' ? completed() : evaluate());

// ——— Info ———

function InfoView({ exercise: e, ctx, onDone }: ExerciseProps<C.InfoExercise>) {
  const needsBaseline = e.pass.kind === 'baseline-stored';
  return (
    <>
      <ExerciseHeading overline={ctx.overline || undefined} title={e.title} />
      {e.body.map((p) => (
        <Body key={p}>{p}</Body>
      ))}
      {needsBaseline && !ctx.baselineStored ? (
        <Button label="Record your starting point" onPress={() => router.push({ pathname: '/baseline', params: { from: 'lesson' } })} />
      ) : null}
      <Button
        label="Continue"
        kind={needsBaseline && !ctx.baselineStored ? 'secondary' : 'primary'}
        onPress={() =>
          onDone(needsBaseline ? { passed: ctx.baselineStored, value: null, performance: ctx.baselineStored ? 1 : 0, why: ctx.baselineStored ? 'Starting point stored.' : 'No starting point yet.' } : completed())
        }
      />
    </>
  );
}

// ——— Warm-up / cool-down ———

export function SovtView({ exercise: e, ctx, onDone }: ExerciseProps<C.SovtExercise>) {
  const [step, setStep] = useState(0);
  const [left, setLeft] = useState<number | null>(null);
  const s = e.steps[step];
  useEffect(() => {
    if (left == null || left <= 0) return;
    const t = setTimeout(() => setLeft((l) => (l == null ? l : l - 1)), 1000);
    return () => clearTimeout(t);
  }, [left]);
  const finished = left === 0;
  useReportProgress(ctx, stepFraction(step + (finished ? 1 : 0), e.steps.length));
  const next = () => {
    ctx.addVoicedSeconds(s.seconds);
    if (step + 1 < e.steps.length) {
      setStep(step + 1);
      setLeft(null);
    } else onDone(completed());
  };
  return (
    <>
      <Prompt e={e} ctx={ctx} step={`step ${step + 1} of ${e.steps.length}`} />
      <Card>
        <Heading>{s.label}</Heading>
        <Body>{s.how}</Body>
        <BigText>{left == null ? `${s.seconds} s` : `${left} s`}</BigText>
      </Card>
      {left == null ? (
        <Button label="Start" onPress={() => setLeft(s.seconds)} />
      ) : (
        <Button label={step + 1 < e.steps.length ? 'Next step' : 'Done'} disabled={!finished} onPress={next} />
      )}
    </>
  );
}

// ——— Ear training ———

const LISTEN_QUESTION: Record<C.EarDimension, { ab: string; word: string }> = {
  pitch: { ab: 'Which was higher?', word: 'higher' },
  brightness: { ab: 'Which was brighter?', word: 'brighter' },
  weight: { ab: 'Which was lighter?', word: 'lighter' },
};

function ListenView({ exercise: e, ctx, onDone }: ExerciseProps<C.ListenExercise>) {
  const [stair, setStair] = useState(() => startStaircase(e.level));
  const [i, setI] = useState(0);
  const [played, setPlayed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<boolean | null>(null);
  const trial = useMemo(() => makeTrial(e.dimension, e.format, difference(e.dimension, stair.level), ctx.seed * 1000 + i), [e, stair.level, ctx.seed, i]);
  useEffect(() => () => stopPlayback(), []);
  useReportProgress(ctx, stepFraction(i + (last != null ? 1 : 0), e.trials));

  const listen = async () => {
    setBusy(true);
    await play(renderTrial(trial)).catch(() => {});
    setBusy(false);
    setPlayed(true);
  };
  const pick = (k: number) => {
    const correct = k === trial.answer;
    setLast(correct);
    setStair((s) => answer(s, correct));
  };
  const next = () => {
    if (i + 1 >= e.trials) {
      ctx.addListenTrials(e.trials);
      const all = stair.trials;
      onDone(
        e.pass.kind === 'staircase' ? evaluateStaircase(e.pass, all, e.dimension) : { ...completed(), why: `You got ${all.filter((t) => t.correct).length} of ${all.length} right.` },
        { trials: all },
      );
      return;
    }
    setI(i + 1);
    setPlayed(false);
    setLast(null);
  };
  const choices = e.format === 'ab' ? ['First', 'Second'] : ['First', 'Second', 'Third'];
  const coaching = last != null ? listenCoaching(e.dimension, last, `the ${choices[trial.answer].toLowerCase()} one`) : null;
  return (
    <>
      <Prompt e={e} ctx={ctx} step={`${i + 1} of ${e.trials}`} />
      <View style={styles.center}>
        <RoundButton icon="speaker" label={busy ? 'Playing' : played ? 'Play again' : 'Play'} onPress={() => !busy && void listen()} />
        <Caption>{busy ? 'Playing…' : played ? 'Tap to hear them again' : 'Tap to listen'}</Caption>
      </View>
      {played ? (
        <>
          <Heading>{e.format === 'ab' ? LISTEN_QUESTION[e.dimension].ab : `Which one was different?`}</Heading>
          {choices.map((label, k) => (
            <Choice key={label} label={label} selected={last != null && k === trial.answer} onPress={() => last == null && pick(k)} />
          ))}
        </>
      ) : null}
      {coaching ? (
        <FeedbackSheet inline tone={last ? 'zone' : 'adjust'} title={last ? 'That’s it!' : 'Listen again'} finding={coaching.finding} tip={coaching.tip}>
          <Button label={i + 1 >= e.trials ? 'Finish' : 'Next'} onPress={next} />
        </FeedbackSheet>
      ) : null}
    </>
  );
}

// ——— Pitch matching (E1) ———

const ITEM_SECONDS = 4;

function MatchPitchView({ exercise: e, ctx, onDone }: ExerciseProps<C.MatchPitchExercise>) {
  const voice = useVoice(ctx.onUtterance, ctx.addVoicedSeconds);
  const [i, setI] = useState(0);
  const [items, setItems] = useState<PitchMatchItem[]>([]);
  const [phase, setPhase] = useState<'listen' | 'sing' | 'result'>('listen');
  const zone = ctx.pitchZone;
  const targets = useMemo(
    () => (zone && ctx.baseline ? practiceOrder(pitchTargets(e.offsetsSt, zone, ctx.baseline.comfortableP10St), ctx.acquired, ctx.seed) : []),
    [zone, ctx.baseline, e.offsetsSt, ctx.acquired, ctx.seed],
  );
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishing = useRef(false);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    stopPlayback();
  }, []);
  useReportProgress(ctx, stepFraction(items.length, targets.length));
  if (!zone || !ctx.baseline) return <NeedsBaseline />;
  const target = targets[i];
  const tolerance = e.pass.kind === 'pitch-match' ? e.pass.toleranceCents : 50;
  const holdMs = e.pass.kind === 'pitch-match' ? e.pass.holdMs : 600;
  const band: PitchZone = { lo: target - tolerance / 100, hi: target + tolerance / 100, centre: target, comfortableP90St: zone.comfortableP90St };

  const listen = async () => {
    await play(renderPromptTone(stToHz(target), e.tone)).catch(() => {});
  };
  const sing = async () => {
    if (!(await voice.start({ formantCeilingHz: ctx.formantCeilingHz ?? undefined }))) return;
    finishing.current = false;
    setPhase('sing');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void finishItem(), ITEM_SECONDS * 1000);
  };
  const finishItem = async () => {
    // The timer and the Done button can both fire; only the first counts.
    if (finishing.current) return;
    finishing.current = true;
    if (timer.current) clearTimeout(timer.current);
    const cap = await voice.stop();
    ctx.addVoicedSeconds(cap.seconds);
    const track = pitchTrack(cap.frames);
    const ms = longestMatchMs(track, HOP_S, target, tolerance, zone.comfortableP90St);
    const m = median(track.filter((v): v is number => v != null));
    setItems((xs) => [...xs, { targetSt: target, holdMs: ms, offsetCents: m == null ? null : (m - target) * 100 }]);
    setPhase('result');
  };
  const next = () => {
    if (i + 1 >= targets.length) {
      const all = items;
      onDone(outcomeFor(e.pass, () => evaluatePitchMatch(e.pass as Extract<C.Criterion, { kind: 'pitch-match' }>, all)), { items: all });
      return;
    }
    setI(i + 1);
    setPhase('listen');
  };
  const lastItem = items[items.length - 1];
  const live = feedbackMode(ctx.mastery, i) === 'live';
  const coaching = lastItem ? matchCoaching(lastItem.offsetCents ?? null, lastItem.holdMs, holdMs, tolerance) : null;
  // Feedback fading (§2.5): in summary rounds the per-note result waits; the lesson result explains.
  const showItem = live || i + 1 >= targets.length;
  return (
    <>
      <Prompt e={e} ctx={ctx} step={`note ${i + 1} of ${targets.length}`} />
      {phase === 'sing' ? <LivePitch voice={voice} zone={band} live={live} /> : null}
      {phase !== 'result' ? (
        <View style={styles.controls}>
          <RoundButton icon="speaker" label="Play the note" onPress={() => void listen()} />
          <MicButton
            listening={phase === 'sing'}
            hint={`${e.sound === 'mm' ? 'Hum' : 'Say'} it · ${Math.round(stToHz(target))} Hz`}
            onPress={() => void (phase === 'sing' ? finishItem() : sing())}
          />
          <View style={styles.roundSpacer} />
        </View>
      ) : null}
      {phase === 'result' && coaching ? (
        showItem ? (
          <FeedbackSheet
            inline
            tone={lastItem.holdMs >= holdMs ? 'zone' : 'adjust'}
            title={lastItem.holdMs >= holdMs ? 'Matched!' : 'Here’s what to try'}
            finding={coaching.finding}
            tip={coaching.tip}
          >
            <Button label={i + 1 >= targets.length ? 'Finish' : 'Next note'} onPress={next} />
          </FeedbackSheet>
        ) : (
          <Button label="Next note" onPress={next} />
        )
      ) : null}
      {voice.error ? <ErrorText>{voice.error}</ErrorText> : null}
    </>
  );
}

// ——— Glides (E2, E4, E5) ———

function GlideView({ exercise: e, ctx, onDone }: ExerciseProps<C.GlideExercise>) {
  const voice = useVoice(ctx.onUtterance, ctx.addVoicedSeconds);
  const [rep, setRep] = useState(0);
  const zone = ctx.pitchZone;
  useReportProgress(ctx, stepFraction(rep, e.reps));
  const toggle = async () => {
    if (voice.running) {
      const cap = await voice.stop();
      ctx.addVoicedSeconds(cap.seconds);
      setRep((r) => r + 1);
    } else await voice.start({ formantCeilingHz: ctx.formantCeilingHz ?? undefined });
  };
  const arrow = e.direction === 'up' ? '↗' : e.direction === 'down' ? '↘' : '↗ ↘';
  return (
    <>
      <Prompt e={e} ctx={ctx} step={`slide ${Math.min(rep + 1, e.reps)} of ${e.reps}`} />
      <BigText>
        “{e.sound}” {arrow}
      </BigText>
      {zone ? <Caption>The dashed line is the top of your comfortable range; stay under it.</Caption> : null}
      <LivePitch voice={voice} zone={zone} live />
      {rep < e.reps ? (
        <MicButton listening={voice.running} hint="Tap, then slide" onPress={() => void toggle()} />
      ) : (
        <Button label="Done" onPress={() => onDone(completed())} />
      )}
      {voice.error ? <ErrorText>{voice.error}</ErrorText> : null}
    </>
  );
}

// ——— Hold the zones (E3, E9, E14) ———

function HoldView({ exercise: e, ctx, onDone }: ExerciseProps<C.HoldExercise>) {
  const voice = useVoice(ctx.onUtterance, ctx.addVoicedSeconds);
  const [i, setI] = useState(-1);
  const items = useMemo(() => practiceOrder(e.items, ctx.acquired, ctx.seed), [e.items, ctx.acquired, ctx.seed]);
  const zone = e.zones.includes('pitch') ? ctx.pitchZone : null;
  const fz = e.vowel && ctx.baseline ? f2Zone(ctx.baseline, ctx.goal, e.vowel, ctx.level) : null;
  useReportProgress(ctx, stepFraction(Math.max(0, i), items.length));
  if (!ctx.baseline) return <NeedsBaseline />;
  const live = feedbackMode(ctx.mastery, 0) === 'live';

  const start = async () => {
    const ok = await voice.start({
      vowel: e.vowel,
      weightBaseline: e.pass.kind === 'weight-lighter' ? ctx.weightBaseline ?? undefined : undefined,
      formantCeilingHz: ctx.formantCeilingHz ?? undefined,
    });
    if (ok) setI(0);
  };
  const finish = async () => {
    const cap = await voice.stop();
    ctx.addVoicedSeconds(cap.seconds);
    const shares = zoneShares(zoneFrames(cap.frames), HOP_S, ctx.pitchZone, fz);
    const p = e.pass;
    const outcome =
      p.kind === 'in-zone'
        ? evaluateInZone(p, shares)
        : p.kind === 'weight-lighter'
          ? evaluateWeightLighter(p, weightEvidence(cap.utterances, ctx.baseline?.comfortableP90St ?? null))
          : completed(`In your pitch zone ${Math.round((shares.pitch ?? 0) * 100)}% of the time.`);
    onDone(outcome, { pitchShare: shares.pitch, f2Share: shares.f2, voicedS: shares.voicedS });
  };
  return (
    <>
      <Prompt e={e} ctx={ctx} step={i >= 0 ? `${i + 1} of ${items.length}` : undefined} />
      {i < 0 ? (
        <MicButton listening={false} hint="Tap to start" onPress={() => void start()} />
      ) : (
        <>
          <BigText>{items[i]}</BigText>
          {zone ? <LivePitch voice={voice} zone={zone} live={live} /> : null}
          {fz && live ? <F2Readout hz={voice.readout?.f2Visibility === 'hidden' ? null : voice.readout?.f2Hz ?? null} target={fz} /> : null}
          <Button label={i + 1 < items.length ? 'Next' : 'Finish'} onPress={() => (i + 1 < items.length ? setI(i + 1) : void finish())} />
        </>
      )}
      {voice.error ? <ErrorText>{voice.error}</ErrorText> : null}
    </>
  );
}

// ——— Whisper (E6, E7) ———

type WhisperEvidence = { f2Hz: number | null };

function WhisperView({ exercise: e, ctx, onDone }: ExerciseProps<C.WhisperExercise>) {
  const voice = useVoice(ctx.onUtterance, ctx.addVoicedSeconds);
  const [left, setLeft] = useState<number | null>(null);
  const [reference, setReference] = useState<number | null>(null);
  const [retry, setRetry] = useState<string | null>(null);
  const evidenceOf = ctx.evidenceOf;
  useEffect(() => {
    if (e.condition !== 'target') return;
    void evidenceOf<WhisperEvidence>('u4-neutral').then((ev) => setReference(ev?.f2Hz ?? null));
  }, [evidenceOf, e.condition]);
  useReportProgress(ctx, left == null ? 0 : stepFraction(e.seconds - left, e.seconds));
  useEffect(() => {
    if (left == null) return;
    if (left <= 0) {
      void finish();
      return;
    }
    const t = setTimeout(() => setLeft((l) => (l == null ? l : l - 1)), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left]);
  const start = async () => {
    setRetry(null);
    if (await voice.start({ formantCeilingHz: ctx.formantCeilingHz ?? undefined })) setLeft(e.seconds);
  };
  const finish = async () => {
    setLeft(null);
    const cap = await voice.stop();
    ctx.addVoicedSeconds(cap.seconds);
    const f2 = whisperF2(cap.frames);
    if (f2 == null) {
      setRetry('That whisper was too quiet to measure. Whisper a little more firmly, still without voice, with the phone a little closer.');
      return;
    }
    const outcome = e.pass.kind === 'whisper-rise' ? evaluateWhisperRise(e.pass, reference, f2) : completed(reference ? `${Math.round((f2 / reference - 1) * 100)}% from your ordinary whisper.` : 'Saved as your reference.');
    onDone(outcome, { f2Hz: f2 } satisfies WhisperEvidence);
  };
  const f2 = voice.readout?.f2Hz ?? null;
  const target = reference ? { lo: reference * 1.08, hi: reference * 1.5 } : null;
  return (
    <>
      <Prompt e={e} ctx={ctx} />
      <BigText>“{e.sound}” (whispered)</BigText>
      {voice.running ? <F2Readout hz={f2} target={e.condition === 'target' ? target : null} label="Size (F2)" /> : null}
      {left != null ? <BigText>{left} s</BigText> : <MicButton listening={false} hint="Tap, then whisper" onPress={() => void start()} />}
      {retry ? <ErrorText>{retry}</ErrorText> : null}
      {voice.error ? <ErrorText>{voice.error}</ErrorText> : null}
    </>
  );
}

// ——— Vowel ladder (E9, Unit 5) ———

const RUNG_SECONDS = 3;

function LadderView({ exercise: e, ctx, onDone }: ExerciseProps<C.VowelLadderExercise>) {
  const voice = useVoice(ctx.onUtterance, ctx.addVoicedSeconds);
  const [i, setI] = useState(0);
  const [scores, setScores] = useState<Record<string, number | null>>({});
  const [busy, setBusy] = useState(false);
  const rung = e.vowels[i];
  useReportProgress(ctx, stepFraction(Object.keys(scores).length, e.vowels.length));
  if (!ctx.baseline) return <NeedsBaseline />;
  const fz = f2Zone(ctx.baseline, ctx.goal, rung.code, ctx.level);
  const go = async () => {
    setBusy(true);
    if (!(await voice.start({ vowel: rung.code, formantCeilingHz: ctx.formantCeilingHz ?? undefined }))) return setBusy(false);
    await new Promise((r) => setTimeout(r, RUNG_SECONDS * 1000));
    const cap = await voice.stop();
    ctx.addVoicedSeconds(cap.seconds);
    const next = { ...scores, [rung.code]: vowelScore(cap.utterances, cap.frames) };
    setScores(next);
    setBusy(false);
    if (i + 1 < e.vowels.length) setI(i + 1);
    else {
      const target = resonanceTarget(e.pass.kind === 'resonance-vowels' ? e.pass.score : 0.5, ctx.goal ? GOAL_RESONANCE_POSITION[ctx.goal] : null, ctx.baseline?.resonance ?? null);
      onDone(outcomeFor(e.pass, () => evaluateResonanceVowels(e.pass as Extract<C.Criterion, { kind: 'resonance-vowels' }>, next, target)), { scores: next });
    }
  };
  return (
    <>
      <Prompt e={e} ctx={ctx} step={`vowel ${i + 1} of ${e.vowels.length}`} />
      <BigText>as in “{rung.word}”</BigText>
      {voice.running ? <F2Readout hz={voice.readout?.f2Visibility === 'hidden' ? null : voice.readout?.f2Hz ?? null} target={fz} /> : null}
      <MicButton listening={busy} hint="Tap, then hold the vowel" disabled={busy} onPress={() => void go()} />
      {voice.error ? <ErrorText>{voice.error}</ErrorText> : null}
    </>
  );
}

// ——— Read aloud (E15, E16) ———

type ReadEvidence = { rangeSt: number | null; pitchShare: number | null };

function ReadView({ exercise: e, ctx, onDone }: ExerciseProps<C.ReadExercise>) {
  const voice = useVoice(ctx.onUtterance, ctx.addVoicedSeconds);
  const [i, setI] = useState(-1);
  const starts = useRef<number[]>([]);
  useReportProgress(ctx, stepFraction(Math.max(0, i), e.lines.length));
  if (!ctx.baseline && e.pass.kind !== 'completion') return <NeedsBaseline />;
  const live = feedbackMode(ctx.mastery, 0) === 'live';
  const start = async () => {
    starts.current = [0];
    if (await voice.start({ formantCeilingHz: ctx.formantCeilingHz ?? undefined })) setI(0);
  };
  const next = () => {
    starts.current.push(voice.now);
    setI(i + 1);
  };
  const finish = async () => {
    const cap = await voice.stop();
    ctx.addVoicedSeconds(cap.seconds);
    const melody = melodyUtterances(cap.utterances, starts.current, e.lines);
    const rangeSt = median(melody.map((m) => m.rangeSt));
    const shares = zoneShares(zoneFrames(cap.frames), HOP_S, ctx.pitchZone, null);
    const p = e.pass;
    let outcome: Outcome;
    if (p.kind === 'in-zone') outcome = evaluateInZone(p, shares);
    else if (p.kind === 'st-range') {
      const ref = await ctx.evidenceOf<ReadEvidence>('u7-reference');
      outcome = evaluateStRange(p, melody, ref?.rangeSt ?? null);
    } else outcome = completed(rangeSt != null && e.focus === 'melody' ? `Median melody range ${rangeSt.toFixed(1)} semitones.` : 'Done.');
    onDone(outcome, { rangeSt, pitchShare: shares.pitch } satisfies ReadEvidence);
  };
  return (
    <>
      <Prompt e={e} ctx={ctx} step={i >= 0 ? `line ${i + 1} of ${e.lines.length}` : undefined} />
      {i < 0 ? (
        <MicButton listening={false} hint="Tap, then read aloud" onPress={() => void start()} />
      ) : (
        <>
          <BigText>{e.lines[i]}</BigText>
          {e.focus !== 'melody' || live ? <LivePitch voice={voice} zone={e.focus === 'melody' ? null : ctx.pitchZone} live={live} extra={ctx.baseline ? [ctx.baseline.medianSt] : []} /> : null}
          <Button label={i + 1 < e.lines.length ? 'Next line' : 'Finish'} onPress={() => (i + 1 < e.lines.length ? next() : void finish())} />
        </>
      )}
      {voice.error ? <ErrorText>{voice.error}</ErrorText> : null}
    </>
  );
}

// ——— Free speech (Unit 9) ———

function FreeSpeechView({ exercise: e, ctx, onDone }: ExerciseProps<C.FreeSpeechExercise>) {
  const voice = useVoice(ctx.onUtterance, ctx.addVoicedSeconds);
  const [left, setLeft] = useState<number | null>(null);
  const prompt = e.prompts[ctx.seed % e.prompts.length];
  useReportProgress(ctx, left == null ? 0 : stepFraction(e.seconds - left, e.seconds));
  useEffect(() => {
    if (left == null) return;
    if (left <= 0) {
      void finish();
      return;
    }
    const t = setTimeout(() => setLeft((l) => (l == null ? l : l - 1)), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left]);
  const finish = async () => {
    setLeft(null);
    const cap = await voice.stop();
    ctx.addVoicedSeconds(cap.seconds);
    const ev = freeSpeech(cap.frames);
    const outcome = e.pass.kind === 'free-speech-stable' ? evaluateFreeSpeech(e.pass, ev, ctx.pitchZone) : completed(`${Math.round(ev.voicedS)} s of voice.`);
    onDone(outcome, ev);
  };
  const live = feedbackMode(ctx.mastery, 0) === 'live';
  return (
    <>
      <Prompt e={e} ctx={ctx} />
      <Card>
        <Body>{prompt}</Body>
      </Card>
      {left == null ? (
        <MicButton
          listening={false}
          hint="Tap, then start talking"
          onPress={() => void voice.start({ formantCeilingHz: ctx.formantCeilingHz ?? undefined }).then((ok) => ok && setLeft(e.seconds))}
        />
      ) : (
        <>
          <BigText>{left} s</BigText>
          <LivePitch voice={voice} zone={ctx.pitchZone} live={live} />
          <Button label="Finish early" kind="secondary" onPress={() => void finish()} />
        </>
      )}
      {voice.error ? <ErrorText>{voice.error}</ErrorText> : null}
    </>
  );
}

// ——— Self-rating (Unit 8, E19) ———

function SelfRateView({ exercise: e, ctx, onDone }: ExerciseProps<C.SelfRateExercise>) {
  const voice = useVoice(ctx.onUtterance, ctx.addVoicedSeconds);
  const [i, setI] = useState(0);
  const [ratings, setRatings] = useState<number[]>([]);
  const [rating, setRating] = useState<number | null>(null);
  const [captured, setCaptured] = useState<number[]>([]);
  const [pitchFrames, setPitchFrames] = useState<(number | null)[]>([]);
  useReportProgress(ctx, stepFraction(ratings.length, e.items.length));
  const toggle = async () => {
    if (voice.running) {
      const cap = await voice.stop();
      ctx.addVoicedSeconds(cap.seconds);
      setPitchFrames((xs) => [...xs, ...pitchTrack(cap.frames)]);
      setCaptured((c) => [...c, i]);
    } else await voice.start({ formantCeilingHz: ctx.formantCeilingHz ?? undefined });
  };
  const next = () => {
    const all = [...ratings, rating ?? 0];
    setRatings(all);
    setRating(null);
    if (i + 1 < e.items.length) {
      setI(i + 1);
      return;
    }
    const shares = zoneShares(pitchFrames.map((st) => ({ st, f2Hz: null, formantConfidence: 0 })), HOP_S, ctx.pitchZone, null);
    const mean = all.reduce((s, x) => s + x, 0) / all.length;
    onDone(
      e.pass.kind === 'self-rated' ? evaluateSelfRated(e.pass, Math.round(mean), shares.pitch) : completed(`Your average rating: ${mean.toFixed(1)}/10.`),
      { ratings: all, pitchShare: shares.pitch },
    );
  };
  return (
    <>
      <Prompt e={e} ctx={ctx} step={`${i + 1} of ${e.items.length}`} />
      <BigText>{e.items[i]}</BigText>
      <LivePitch voice={voice} zone={ctx.pitchZone} live={feedbackMode(ctx.mastery, i) === 'live'} />
      {!captured.includes(i) ? (
        <MicButton listening={voice.running} hint="Tap, then say it" onPress={() => void toggle()} />
      ) : (
        <>
          <Caption>{e.question} (0 = not at all, 10 = exactly)</Caption>
          <Pills n={11} value={rating} onPick={setRating} label={(n) => `${n} of 10`} />
          <Button label={i + 1 < e.items.length ? 'Next' : 'Finish'} disabled={rating == null} onPress={next} />
        </>
      )}
      {voice.error ? <ErrorText>{voice.error}</ErrorText> : null}
    </>
  );
}

// ——— Missions (Unit 10) ———

function MissionView({ exercise: e, ctx, onDone }: ExerciseProps<C.MissionExercise>) {
  const [pick, setPick] = useState<number | null>(null);
  const [note, setNote] = useState('');
  return (
    <>
      <Prompt e={e} ctx={ctx} />
      {e.ideas.map((idea, k) => (
        <Choice key={idea} label={idea} selected={pick === k} onPress={() => setPick(k)} />
      ))}
      <Field placeholder="How did it go? (optional, only on this phone)" value={note} onChangeText={setNote} multiline />
      <Button label="I did it" disabled={pick == null} onPress={() => onDone({ passed: true, value: null, performance: 1, why: 'Mission done. However it went, you did it.' }, { idea: e.ideas[pick!], note })} />
      <Button label="Save it for later" kind="secondary" onPress={() => onDone({ passed: false, value: null, performance: 0, why: 'Saved for when you’re ready.' })} />
    </>
  );
}

// ——— Journal ———

function JournalView({ exercise: e, ctx, onDone }: ExerciseProps<C.JournalExercise>) {
  const [texts, setTexts] = useState<string[]>(e.questions.map(() => ''));
  const save = async () => {
    for (let k = 0; k < e.questions.length; k++) if (texts[k].trim()) await ctx.saveJournal(texts[k].trim(), e.questions[k]);
    onDone(completed());
  };
  return (
    <>
      <Prompt e={e} ctx={ctx} />
      {e.questions.map((q, k) => (
        <View key={q}>
          <Heading>{q}</Heading>
          <Field value={texts[k]} onChangeText={(t) => setTexts((xs) => xs.map((x, j) => (j === k ? t : x)))} multiline style={styles.journal} />
        </View>
      ))}
      <Button label="Save" disabled={texts.every((t) => !t.trim())} onPress={() => void save()} />
      <Button label="Skip" kind="quiet" onPress={() => onDone(completed())} />
    </>
  );
}

const styles = StyleSheet.create({
  big: { textAlign: 'center', marginVertical: space[4] },
  row: { flexDirection: 'row', gap: space[2] },
  flex: { flex: 1 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space[1], marginBottom: space[3] },
  pill: { minWidth: 40, minHeight: 44, borderRadius: radius.sm, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  readout: { borderRadius: radius.lg, borderWidth: 2, padding: space[3], marginBottom: space[3] },
  cue: { marginTop: -space[2], marginBottom: space[4], gap: 2 },
  center: { alignItems: 'center', gap: space[2], marginVertical: space[4] },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[6] },
  roundSpacer: { width: 56 },
  journal: { minHeight: 96, textAlignVertical: 'top' },
});
