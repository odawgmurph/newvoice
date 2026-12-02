import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { formatHz, isBaselineSummary, type BaselineSummary } from '../baseline/plan';
import { currentBaseline } from '../baseline/store';
import { CURRICULUM } from '../curriculum/content';
import { findLesson, nextLesson, progress, type UnitProgress } from '../curriculum/progress';
import type { Lesson } from '../curriculum/types';
import { celebration, dailyXp, MAX_DAILY_XP, processMetrics, streak } from '../learning/motivation';
import { planSession, type SessionPlan } from '../learning/plan';
import { activityByDay, dayState, lessonSkill, loadAttempts, loadSkills, restDays, toRecord } from '../lesson/store';
import { dayKey, SAFETY } from '../safety/rules';
import { useApp, useDb } from '../state/AppState';
import type { IconName } from '../ui/icons';
import {
  BottomNav,
  Button,
  Caption,
  Card,
  ExitButton,
  LessonNode,
  ListRow,
  Overline,
  Pill,
  ProgressBar,
  Screen,
  Title,
  type NodeState,
} from '../ui/kit';
import { radius, space, type, useTheme } from '../ui/theme';

// Home: the "Sample UI" home board. Today's plan and minutes on top, then
// the unit path as a winding line of lesson nodes (done, refresher due,
// current, locked), in the user's track order (Stages 5–6).

type HomeData = {
  baseline: { summary: BaselineSummary | null; completedAt: Date | null } | null;
  path: UnitProgress[];
  plan: SessionPlan;
  nextId: string | null;
  minutesToday: number;
  hardStop: boolean;
  streakDays: number;
  xpToday: number;
  cheer: string;
};

/** The path winds left and right like the design board (px from centre). */
const WAVE = [0, 56, 88, 56, 0, -56, -88, -56];

export default function Home() {
  const { user, quickExit } = useApp();
  const db = useDb();
  const { c } = useTheme();
  const [data, setData] = useState<HomeData | null>(null);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      void (async () => {
        const row = await currentBaseline(db, user?.baselineId);
        const attempts = (await loadAttempts(db)).map(toRecord);
        const path = progress(CURRICULUM, user?.track ?? 'default', attempts, { baselineStored: user?.baselineId != null });
        const skills = await loadSkills(db);
        const day = await dayState(db);
        const activity = await activityByDay(db);
        const freeze = await restDays(db);
        const now = Date.now();
        const next = nextLesson(path);
        const doneLessons = path.flatMap((u) => u.lessons.filter((l) => l.status === 'done').map((l) => l.lesson));
        const skillRows = doneLessons
          .map((l) => ({ l, s: skills.get(lessonSkill(l.id)) }))
          .filter((x) => x.s != null && x.l.exercises.some((e) => e.pass.kind !== 'completion'))
          .map((x) => ({ skillId: x.l.id, memory: x.s!.memory, minutes: Math.min(x.l.minutes, 6) }));
        const plan = planSession(skillRows, next ? { lessonId: next.lesson.id, minutes: next.lesson.minutes } : null, day.voicedMinutesToday, now);
        const practiceDays = new Set([...activity.entries()].filter(([, a]) => a.voicedMinutes > 0 || a.listenTrials > 0 || a.lessonsDone > 0).map(([k]) => k));
        const s = streak({ practiceDays, freezeDays: freeze }, now);
        const minutesByDay = new Map([...activity.entries()].map(([k, a]) => [k, a.voicedMinutes]));
        const summary = row && isBaselineSummary(row.summary) ? row.summary : null;
        const metrics = processMetrics(minutesByDay, summary?.comfortableRange ? [summary.comfortableRange.spanSt] : [], now);
        const today = activity.get(dayKey(now)) ?? { voicedMinutes: 0, listenTrials: 0, lessonsDone: 0 };
        if (!live) return;
        setData({
          baseline: row ? { summary, completedAt: row.completedAt } : null,
          path,
          plan,
          nextId: next?.lesson.id ?? null,
          minutesToday: day.voicedMinutesToday,
          hardStop: day.hardStopToday,
          streakDays: s.days,
          xpToday: dailyXp(today),
          cheer: celebration(metrics, s.days),
        });
      })();
      return () => {
        live = false;
      };
    }, [db, user?.baselineId, user?.track]),
  );

  if (!user?.onboardedAt) return <Redirect href="/onboarding" />;

  const open = (lessonId: string, refresher = false) =>
    router.push({ pathname: '/lesson/[id]', params: refresher ? { id: lessonId, refresher: '1' } : { id: lessonId } });
  const speaking = data?.baseline?.summary?.speaking;
  const provisional = user.baselineId != null && data?.baseline != null && data.baseline.summary == null;
  const refreshers = new Set(data?.plan.refreshers ?? []);
  const planned = data?.plan.lesson ? findLesson(CURRICULUM, data.plan.lesson)?.lesson : null;

  return (
    <Screen
      edges={['top']}
      header={
        <>
          <Text style={[styles.brand, { color: c.brand }]}>NewVoice</Text>
          <View style={styles.headerRight}>
            {data ? (
              <Pill icon="wave" label={`${data.streakDays} day streak`}>
                {data.streakDays} {data.streakDays === 1 ? 'day' : 'days'}
              </Pill>
            ) : null}
            <ExitButton onPress={quickExit} />
          </View>
        </>
      }
      sheet={
        <BottomNav
          items={[
            { icon: 'path', label: 'Path', active: true, onPress: () => {} },
            { icon: 'mic', label: 'Practice', onPress: () => router.push('/practice') },
            { icon: 'journal', label: 'Journal', onPress: () => router.push('/journal') },
            { icon: 'chart', label: 'Progress', onPress: () => router.push('/progress') },
            { icon: 'me', label: 'Me', onPress: () => router.push('/settings') },
          ]}
        />
      }
    >
      <Card>
        <View style={styles.todayRow}>
          <Text style={[type.bodyStrong, { color: c.ink }]}>Today</Text>
          <Text style={[type.readoutSm, { color: c.inkMuted }]}>
            {data ? `${Math.round(data.minutesToday)} / ${SAFETY.dailyMaxMin} min` : ' '}
          </Text>
        </View>
        <ProgressBar value={data ? data.minutesToday / SAFETY.dailyMaxMin : 0} label="Voice minutes today" />
        {data?.hardStop ? (
          <View style={[styles.rest, { backgroundColor: c.restTint }]}>
            <Text style={[type.bodyStrong, { color: c.rest }]}>Voice rest today</Text>
            <Text style={[type.body, { color: c.ink }]}>
              Voice practice is off until tomorrow. Listening lessons and your journal are still open.
            </Text>
            <Button label="Voice care" kind="rest" onPress={() => router.push('/voice-care')} />
          </View>
        ) : data && (planned || data.plan.refreshers.length) ? (
          <>
            {planned ? <Button label={`Start: ${planned.title}`} onPress={() => open(planned.id)} /> : null}
            {data.plan.refreshers.map((id) => (
              <Button key={id} label={`Refresh: ${findLesson(CURRICULUM, id)?.lesson.title ?? id}`} kind="secondary" onPress={() => open(id, true)} />
            ))}
            <Caption>About {data.plan.minutes} minutes, warm-up and cool-down included.</Caption>
          </>
        ) : data && data.minutesToday >= SAFETY.dailyMaxMin ? (
          <Text style={[type.body, styles.gapTop, { color: c.ink }]}>That’s today’s voice practice. Rest well.</Text>
        ) : data ? (
          <Text style={[type.body, styles.gapTop, { color: c.ink }]}>Nothing due right now. Free practice and listening are always open.</Text>
        ) : null}
        {data ? (
          <Text style={[type.caption, styles.gapTop, { color: c.inkMuted }]}>
            {data.cheer} {data.xpToday} of {MAX_DAILY_XP} XP today.
          </Text>
        ) : null}
      </Card>

      {user.baselineId == null || provisional ? (
        <Card>
          <Text style={[type.heading, { color: c.ink }]}>Your starting point</Text>
          <Text style={[type.body, styles.gapTop, { color: c.ink }]}>
            Six short recordings, about five minutes. Everything you practise is measured against them.
          </Text>
          {provisional ? <Caption>You’re using a starting point from a practice session for now.</Caption> : null}
          <Button label="Record your starting point" onPress={() => router.push('/baseline')} />
        </Card>
      ) : null}

      {data?.path.map((u, ui) => (
        <UnitPath
          key={u.unit.id}
          u={u}
          previous={ui > 0 ? data.path[ui - 1].unit : null}
          nextId={data.nextId}
          refreshers={refreshers}
          onOpen={open}
        />
      ))}

      <Overline>More</Overline>
      <View style={styles.more}>
        <ListRow icon="leaf" label="Voice care" detail="Warm-ups, rest and when to see someone" onPress={() => router.push('/voice-care')} />
        <ListRow icon="info" label="How the numbers work" onPress={() => router.push('/about-numbers')} />
        {user.baselineId != null && !provisional ? (
          <ListRow
            icon="refresh"
            label="Record your starting point again"
            detail={
              speaking
                ? `Everyday pitch ${formatHz(speaking.medianHz)}${data?.baseline?.completedAt ? `, recorded ${data.baseline.completedAt.toLocaleDateString()}` : ''}`
                : undefined
            }
            onPress={() => router.push('/baseline')}
          />
        ) : null}
        {user.developerTools ? <ListRow icon="pulse" label="Capture test" onPress={() => router.push('/capture')} /> : null}
      </View>
    </Screen>
  );
}

function nodeFor(
  l: { lesson: Lesson; status: 'locked' | 'open' | 'done' },
  nextId: string | null,
  refreshers: Set<string>,
): { state: NodeState; icon: IconName; label: string } {
  const name = `${l.lesson.title}${l.lesson.checkpoint ? ', checkpoint' : ''}`;
  if (l.status === 'done' && refreshers.has(l.lesson.id)) return { state: 'refresh', icon: 'refresh', label: `${name}, refresher due` };
  if (l.status === 'done') return { state: 'done', icon: 'check', label: `${name}, done` };
  if (l.status === 'locked') return { state: 'locked', icon: 'lock', label: `${name}, locked` };
  if (l.lesson.id === nextId) return { state: 'current', icon: l.lesson.checkpoint ? 'star' : 'play', label: `${name}, current lesson, start` };
  return { state: 'open', icon: l.lesson.checkpoint ? 'star' : 'play', label: `${name}, open` };
}

function UnitPath({
  u,
  previous,
  nextId,
  refreshers,
  onOpen,
}: {
  u: UnitProgress;
  previous: { number: number; title: string } | null;
  nextId: string | null;
  refreshers: Set<string>;
  onOpen: (lessonId: string, refresher?: boolean) => void;
}) {
  const { c } = useTheme();
  const locked = u.status === 'locked';
  return (
    <View style={styles.unit}>
      <View style={[styles.unitBanner, { backgroundColor: locked ? c.surface300 : u.status === 'complete' ? c.zoneTint : c.surface200 }]}>
        <Overline>
          Unit {u.unit.number}
          {u.status === 'complete' ? ' · complete' : locked ? ' · locked' : ''}
        </Overline>
        <Title>{u.unit.title}</Title>
        <Text style={[type.body, { fontSize: 15, lineHeight: 21, color: c.inkMuted }]}>{u.unit.summary}</Text>
      </View>
      <View style={styles.nodes}>
        {u.lessons.map((l, i) => {
          const n = nodeFor(l, nextId, refreshers);
          const why = () =>
            Alert.alert(
              `${l.lesson.title} is locked`,
              locked && previous
                ? `It opens when you finish Unit ${previous.number}, ${previous.title}.`
                : 'It opens when you finish the lesson before it.',
            );
          return (
            <View key={l.lesson.id} style={{ transform: [{ translateX: WAVE[i % WAVE.length] }] }}>
              <LessonNode
                state={n.state}
                icon={n.icon}
                caption={l.lesson.title}
                label={n.label}
                onPress={() => (n.state === 'locked' ? why() : onOpen(l.lesson.id, n.state === 'refresh'))}
                callout={n.state === 'current' ? { title: `Start · ${l.lesson.minutes} min`, detail: l.lesson.checkpoint ? 'Checkpoint' : u.unit.title } : undefined}
              />
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  brand: { ...type.title, fontSize: 24, lineHeight: 30 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  todayRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: space[2] },
  gapTop: { marginTop: space[2] },
  rest: { borderRadius: radius.md, padding: space[4], marginTop: space[3], gap: space[1] },
  unit: { marginTop: space[4], marginBottom: space[4] },
  unitBanner: { borderRadius: radius.lg, padding: space[4], gap: space[1], marginBottom: space[6] },
  nodes: { alignItems: 'center', gap: space[4] },
  more: { marginBottom: space[4] },
});
