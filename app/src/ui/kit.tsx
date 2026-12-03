import { useMemo, useState, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Canvas, Path } from '@shopify/react-native-skia';

import { Icon, type IconName } from './icons';
import { radius, space, type, useTheme, type Colors } from './theme';

// Shared UI built on the NewVoice design system (theme.ts). Components mirror
// the design canvas's bundle: nv-btn, nv-exit, nv-progress, nv-chip, nv-node,
// the onboarding radio cards and raised cards, plus the lesson pieces the
// "Sample UI" boards draw: the lesson top bar, the round mic button, the
// result sheet and the celebration card.

function useStyles() {
  const { c } = useTheme();
  return useMemo(() => makeStyles(c), [c]);
}

/**
 * A screen on surface-100. `header` sits above the scrolling content and
 * `footer` is pinned below it (a primary action, as in the onboarding board).
 * Pass `edges` for the safe-area sides this screen must pad itself (screens
 * under the navigation header don't need the top).
 */
export function Screen({
  children,
  header,
  footer,
  sheet,
  scroll = true,
  edges = ['bottom'],
}: {
  children: ReactNode;
  header?: ReactNode;
  footer?: ReactNode;
  /** A full-width panel pinned to the bottom (the lesson result sheet); replaces `footer`. */
  sheet?: ReactNode;
  scroll?: boolean;
  edges?: ('top' | 'bottom')[];
}) {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const top = edges.includes('top') ? insets.top : 0;
  const bottom = edges.includes('bottom') ? insets.bottom : 0;
  const body = scroll ? (
    <ScrollView style={s.flex} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  ) : (
    <View style={[s.flex, s.content]}>{children}</View>
  );
  return (
    <View style={[s.screen, { paddingTop: top }]}>
      {header ? <View style={s.header}>{header}</View> : null}
      {body}
      {sheet ? <View style={{ paddingBottom: bottom }}>{sheet}</View> : null}
      {!sheet && footer ? <View style={[s.footer, { paddingBottom: bottom + space[6] }]}>{footer}</View> : null}
      {!sheet && !footer && bottom > 0 ? <View style={{ height: bottom }} /> : null}
    </View>
  );
}

export function Display({ children }: { children: ReactNode }) {
  const s = useStyles();
  return (
    <Text accessibilityRole="header" style={s.display}>
      {children}
    </Text>
  );
}

export function Title({ children }: { children: ReactNode }) {
  const s = useStyles();
  return (
    <Text accessibilityRole="header" style={s.title}>
      {children}
    </Text>
  );
}

export function Heading({ children }: { children: ReactNode }) {
  const s = useStyles();
  return (
    <Text accessibilityRole="header" style={s.heading}>
      {children}
    </Text>
  );
}

export function Overline({ children }: { children: ReactNode }) {
  const s = useStyles();
  return <Text style={s.overline}>{children}</Text>;
}

export function Body({ children, muted = false }: { children: ReactNode; muted?: boolean }) {
  const s = useStyles();
  return <Text style={[s.body, muted && s.muted]}>{children}</Text>;
}

export function Caption({ children }: { children: ReactNode }) {
  const s = useStyles();
  return <Text style={s.caption}>{children}</Text>;
}

/** An error or warning line, in the stop colour (always words, never colour alone). */
export function ErrorText({ children }: { children: ReactNode }) {
  const s = useStyles();
  return (
    <Text accessibilityRole="alert" style={s.error}>
      {children}
    </Text>
  );
}

/** A labelled switch row. */
export function Toggle({
  label,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  value: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <View style={[s.toggle, disabled && s.toggleDisabled]}>
      <Text style={[s.body, s.flex, s.noMargin]}>{label}</Text>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        accessibilityLabel={label}
        trackColor={{ true: c.zone, false: c.surface300 }}
        ios_backgroundColor={c.surface300}
      />
    </View>
  );
}

export function Bullet({ children }: { children: ReactNode }) {
  const s = useStyles();
  return (
    <View style={s.bulletRow}>
      <View style={s.bulletDot} />
      <Text style={[s.body, s.flex]}>{children}</Text>
    </View>
  );
}

type ButtonKind = 'primary' | 'secondary' | 'quiet' | 'rest' | 'danger';

/** nv-btn. The primary button sits on a ledge (shadow-press) that collapses when pressed. */
export function Button({
  label,
  onPress,
  kind = 'primary',
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  disabled?: boolean;
}) {
  const s = useStyles();
  const [pressed, setPressed] = useState(false);
  const ledge = kind === 'primary' && !disabled;
  return (
    <View style={[s.buttonWrap, ledge && s.ledge]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onPress}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        style={[
          s.button,
          kind === 'primary' && s.buttonPrimary,
          kind === 'secondary' && s.buttonSecondary,
          kind === 'quiet' && s.buttonQuiet,
          kind === 'rest' && s.buttonRest,
          kind === 'danger' && s.buttonDanger,
          disabled && s.buttonDisabled,
          ledge && { transform: [{ translateY: pressed ? 4 : 0 }] },
          !ledge && pressed && s.pressed,
        ]}
      >
        <Text
          style={[
            s.buttonText,
            kind === 'primary' && s.onBrand,
            kind === 'quiet' && s.brandText,
            kind === 'rest' && s.onRest,
            kind === 'danger' && s.stopText,
            disabled && s.muted,
          ]}
        >
          {label}
        </Text>
      </Pressable>
    </View>
  );
}

/** A radio card: label, optional hint, and a dot on the right (onboarding board). */
export function Choice({
  label,
  detail,
  selected,
  onPress,
}: {
  label: string;
  detail?: string;
  selected: boolean;
  onPress: () => void;
}) {
  const s = useStyles();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[s.choice, selected && s.choiceSelected]}
    >
      <View style={s.flex}>
        <Text style={s.choiceLabel}>{label}</Text>
        {detail ? <Text style={s.choiceDetail}>{detail}</Text> : null}
      </View>
      <View style={[s.radio, selected && s.radioOn]} />
    </Pressable>
  );
}

export function Field(props: TextInputProps) {
  const s = useStyles();
  const { c } = useTheme();
  return <TextInput placeholderTextColor={c.inkMuted} {...props} style={[s.field, props.style]} />;
}

/** A raised card (surface-200, radius-lg, shadow-card). */
export function Card({ children }: { children: ReactNode }) {
  const s = useStyles();
  return <View style={s.card}>{children}</View>;
}

export function Gap({ size = space[3] }: { size?: number }) {
  return <View style={{ height: size }} />;
}

/**
 * Whether the quick-exit pill is drawn. Not on iOS: an iOS app can't close
 * itself and the owner doesn't want the pill there (D26); shake to exit, the
 * PIN lock and the app-switcher shield stay. Android keeps it.
 */
export const SHOW_EXIT_BUTTON = Platform.OS !== 'ios';

/** nv-exit: the quick-exit pill, on every screen (not on iOS, see SHOW_EXIT_BUTTON). */
export function ExitButton({ onPress }: { onPress: () => void }) {
  const s = useStyles();
  if (!SHOW_EXIT_BUTTON) return null;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Quick exit"
      style={({ pressed }) => [s.exit, pressed && s.pressed]}
    >
      <View style={s.cross} accessible={false}>
        <View style={[s.crossBar, { transform: [{ rotate: '45deg' }] }]} />
        <View style={[s.crossBar, { transform: [{ rotate: '-45deg' }] }]} />
      </View>
      <Text style={s.exitText}>Exit</Text>
    </Pressable>
  );
}

export function BackButton({ onPress }: { onPress: () => void }) {
  const s = useStyles();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Back"
      style={({ pressed }) => [s.back, pressed && s.pressed]}
    >
      <View style={s.chevron} />
    </Pressable>
  );
}

/** Onboarding progress: one pill per step, filled up to the current one. */
export function StepDots({ count, current }: { count: number; current: number }) {
  const s = useStyles();
  return (
    <View style={s.dots} accessible accessibilityLabel={`Step ${current + 1} of ${count}`}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[s.dot, i <= current && s.dotOn]} />
      ))}
    </View>
  );
}

/** nv-progress: a pill track filled in the zone colour. */
export function ProgressBar({ value, label, style }: { value: number; label?: string; style?: object }) {
  const s = useStyles();
  const pct = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0)) * 100;
  return (
    <View
      style={[s.track, style]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
    >
      <View style={[s.trackFill, { width: `${pct}%` }]} />
    </View>
  );
}

/** A small tinted pill with an icon (the streak on the home board). */
export function Pill({ icon, children, label }: { icon: IconName; children: ReactNode; label?: string }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <View style={s.pill} accessible accessibilityLabel={label}>
      <Icon name={icon} size={16} color={c.ink} strokeWidth={2.5} />
      <Text style={s.pillText}>{children}</Text>
    </View>
  );
}

export type ChipDimension = 'pitch' | 'brightness' | 'weight';

/** nv-chip: one dimension as a direction word and a change from the baseline. */
export function Chip({ dimension, word, value, low = false }: { dimension: ChipDimension; word: string; value?: string; low?: boolean }) {
  const s = useStyles();
  const { c } = useTheme();
  const dot = { pitch: c.dimPitch, brightness: c.dimBrightness, weight: c.dimWeight }[dimension];
  return (
    <View style={[s.chip, low && s.chipLow]}>
      <View style={[s.chipDot, { backgroundColor: dot }]} />
      <Text style={s.chipWord}>{word}</Text>
      {value ? <Text style={s.chipVal}>{value}</Text> : null}
    </View>
  );
}

/** A small stat: a mono number over a muted caption (the summary board's tiles). */
export function StatTile({ value, label }: { value: string; label: string }) {
  const s = useStyles();
  return (
    <View style={s.stat} accessible accessibilityLabel={`${value} ${label}`}>
      <Text style={s.statValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

export type NodeState = 'done' | 'refresh' | 'current' | 'open' | 'locked';

/**
 * nv-node: one lesson on the path, a 72px disc with a caption. `current`
 * sits on the press ledge with a halo; `refresh` is an invitation, never a
 * penalty; locked nodes stay pressable so they can explain the unlock.
 */
export function LessonNode({
  state,
  icon,
  caption,
  label,
  onPress,
  callout,
}: {
  state: NodeState;
  icon: IconName;
  caption: string;
  label: string;
  onPress: () => void;
  callout?: { title: string; detail: string };
}) {
  const s = useStyles();
  const { c } = useTheme();
  const [pressed, setPressed] = useState(false);
  const fg = { done: c.onZone, refresh: c.zone, current: c.onBrand, open: c.brand, locked: c.inkMuted }[state];
  const disc = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={[
        s.node,
        state === 'done' && { backgroundColor: c.zone },
        state === 'refresh' && { backgroundColor: c.surface200, borderWidth: 3, borderColor: c.zone },
        state === 'current' && { backgroundColor: c.brand },
        state === 'open' && { backgroundColor: c.surface200, borderWidth: 3, borderColor: c.brand },
        state === 'locked' && { backgroundColor: c.surface300 },
        state === 'current' && { transform: [{ translateY: pressed ? 4 : 0 }] },
        state !== 'current' && pressed && s.pressed,
      ]}
    >
      <Icon name={icon} size={30} color={fg} strokeWidth={state === 'done' ? 3 : 2.5} />
    </Pressable>
  );
  return (
    <View style={s.nodeCol}>
      {callout ? (
        <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${callout.title}, ${callout.detail}`} style={s.callout}>
          <Text style={s.calloutTitle}>{callout.title}</Text>
          <Text style={s.calloutDetail}>{callout.detail}</Text>
          <View style={[s.calloutTail, { borderTopColor: c.line }]} />
        </Pressable>
      ) : null}
      {state === 'current' ? (
          <View style={[s.nodeHalo, { borderColor: c.brandTint }]}>
            <View style={[s.nodeLedge, { backgroundColor: c.press }]}>{disc}</View>
          </View>
        ) : (
          disc
        )}
      <Text style={s.nodeCap} numberOfLines={2}>
        {caption}
      </Text>
    </View>
  );
}

/** The exercise board's 88px round mic button, on the press ledge. */
export function MicButton({
  listening,
  onPress,
  hint,
  disabled = false,
}: {
  listening: boolean;
  onPress: () => void;
  hint?: string;
  disabled?: boolean;
}) {
  const s = useStyles();
  const { c } = useTheme();
  const [pressed, setPressed] = useState(false);
  return (
    <View style={s.micWrap}>
      <View style={[s.micLedge, { backgroundColor: disabled ? 'transparent' : listening ? c.zone : c.press }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={listening ? 'Listening, tap to stop' : hint ?? 'Start'}
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={onPress}
          onPressIn={() => setPressed(true)}
          onPressOut={() => setPressed(false)}
          style={[
            s.mic,
            { backgroundColor: disabled ? c.surface300 : listening ? c.zoneTint : c.brand, borderColor: listening ? c.zone : 'transparent' },
            { transform: [{ translateY: pressed ? 4 : 0 }] },
          ]}
        >
          <Icon name={listening ? 'wave' : 'mic'} size={34} color={disabled ? c.inkMuted : listening ? c.zone : c.onBrand} strokeWidth={2.2} />
        </Pressable>
      </View>
      <Text style={s.micHint}>{listening ? 'Listening… tap when you’re done' : hint ?? 'Tap to start'}</Text>
    </View>
  );
}

/** A 56px round secondary button with an icon (hear an example, skip). */
export function RoundButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [s.round, pressed && s.pressed]}>
      <Icon name={icon} size={22} color={c.ink} strokeWidth={2.2} />
    </Pressable>
  );
}

/** An exercise's heading block: overline, 24px bold instruction, muted detail. */
export function ExerciseHeading({ overline, title, body }: { overline?: string; title: string; body?: string }) {
  const s = useStyles();
  return (
    <View style={s.exHead}>
      {overline ? <Overline>{overline}</Overline> : null}
      <Text accessibilityRole="header" style={s.exTitle}>
        {title}
      </Text>
      {body ? <Text style={s.exBody}>{body}</Text> : null}
    </View>
  );
}

/** The lesson's top bar: close, progress through the lesson, quick exit. */
export function LessonBar({ onClose, value, label, onExit }: { onClose: () => void; value: number; label: string; onExit: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <View style={s.lessonBar}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close lesson" onPress={onClose} hitSlop={6} style={({ pressed }) => [s.closeBtn, pressed && s.pressed]}>
        <Icon name="close" size={24} color={c.inkMuted} />
      </Pressable>
      <ProgressBar value={value} label={label} style={s.flex} />
      <ExitButton onPress={onExit} />
    </View>
  );
}

export type SheetTone = 'zone' | 'adjust' | 'rest';

/**
 * The result sheet pinned under an exercise, Duolingo-style: what we heard
 * (`finding`) and one thing to try (`tip`), then the next step. `zone` when
 * the target was met; `adjust` when there is something to change: a
 * direction, never a verdict, so never red (design system, principle 2).
 */
export function FeedbackSheet({
  tone,
  title,
  finding,
  tip,
  inline = false,
  children,
}: {
  tone: SheetTone;
  title: string;
  finding?: string;
  tip?: string | null;
  /** Inside the scrolling content (per-item feedback) rather than pinned to the bottom. */
  inline?: boolean;
  children?: ReactNode;
}) {
  const s = useStyles();
  const { c } = useTheme();
  const look = {
    zone: { bg: c.zoneTint, accent: c.zone, on: c.onZone, icon: 'check' as IconName },
    adjust: { bg: c.brandTint, accent: c.brand, on: c.onBrand, icon: 'bulb' as IconName },
    rest: { bg: c.restTint, accent: c.rest, on: c.surface200, icon: 'leaf' as IconName },
  }[tone];
  return (
    <View style={[s.sheet, inline && s.sheetInline, { backgroundColor: look.bg }]} accessibilityLiveRegion="polite">
      <View style={s.sheetHead}>
        <View style={[s.sheetBadge, { backgroundColor: look.accent }]}>
          <Icon name={look.icon} size={20} color={look.on} strokeWidth={2.8} />
        </View>
        <Text accessibilityRole="header" style={[s.sheetTitle, { color: tone === 'adjust' ? c.ink : look.accent }]}>
          {title}
        </Text>
      </View>
      {finding ? <Text style={s.sheetFinding}>{finding}</Text> : null}
      {tip ? (
        <View style={[s.tip, { borderColor: look.accent }]}>
          <Text style={[s.tipLabel, { color: look.accent }]}>TRY THIS</Text>
          <Text style={s.tipText}>{tip}</Text>
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** The celebration card at the end of a lesson (brand-tint ground, three arcs). */
export function Celebration({ overline, title, body }: { overline: string; title: string; body?: string }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <View style={s.celebrate}>
      <View style={s.arcs} accessible={false} importantForAccessibility="no-hide-descendants">
        <Canvas style={{ width: 120, height: 120 }}>
          {['M0 80 A40 40 0 0 1 40 120', 'M0 56 A64 64 0 0 1 64 120', 'M0 32 A88 88 0 0 1 88 120'].map((d) => (
            <Path key={d} path={d} style="stroke" strokeWidth={4} strokeCap="round" color={c.brand} />
          ))}
        </Canvas>
      </View>
      <Overline>{overline}</Overline>
      <Text accessibilityRole="header" style={s.celebrateTitle}>
        {title}
      </Text>
      {body ? <Text style={s.celebrateBody}>{body}</Text> : null}
    </View>
  );
}

/** A tappable row with an icon and a chevron, for lists of places to go. */
export function ListRow({ icon, label, detail, onPress }: { icon: IconName; label: string; detail?: string; onPress: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={detail ? `${label}, ${detail}` : label} onPress={onPress} style={({ pressed }) => [s.listRow, pressed && s.pressed]}>
      <Icon name={icon} size={22} color={c.brand} strokeWidth={2.2} />
      <View style={s.flex}>
        <Text style={s.listLabel}>{label}</Text>
        {detail ? <Text style={s.listDetail}>{detail}</Text> : null}
      </View>
      <Icon name="chevron" size={18} color={c.inkMuted} strokeWidth={2.4} />
    </Pressable>
  );
}

/** The home board's bottom bar. */
export function BottomNav({ items }: { items: { icon: IconName; label: string; active?: boolean; onPress: () => void }[] }) {
  const s = useStyles();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.nav, { paddingBottom: Math.max(insets.bottom, space[2]) }]} accessibilityRole="tablist">
      {items.map((it) => (
        <Pressable
          key={it.label}
          accessibilityRole="tab"
          accessibilityState={{ selected: !!it.active }}
          accessibilityLabel={it.label}
          onPress={it.onPress}
          style={({ pressed }) => [s.navItem, pressed && s.pressed]}
        >
          <Icon name={it.icon} size={24} color={it.active ? c.brand : c.inkMuted} strokeWidth={2.2} />
          <Text style={[s.navLabel, { color: it.active ? c.brand : c.inkMuted }]}>{it.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function makeStyles(c: Colors) {
  return StyleSheet.create({
    flex: { flex: 1 },
    screen: { flex: 1, backgroundColor: c.surface100 },
    header: {
      height: 44,
      marginTop: space[4],
      paddingHorizontal: space[6],
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    content: { paddingHorizontal: space[6], paddingTop: space[4], paddingBottom: space[8], flexGrow: 1 },
    footer: { paddingHorizontal: space[6], paddingTop: space[3] },

    display: { ...type.display, color: c.ink, marginBottom: space[3] },
    title: { ...type.title, color: c.ink, marginBottom: space[3] },
    heading: { ...type.heading, color: c.ink, marginTop: space[6], marginBottom: space[2] },
    overline: { ...type.label, letterSpacing: 1.1, textTransform: 'uppercase', color: c.inkMuted, marginBottom: space[1] },
    body: { ...type.body, color: c.ink, marginBottom: space[2] },
    muted: { color: c.inkMuted },
    caption: { ...type.caption, color: c.inkMuted, marginBottom: space[2] },
    error: { ...type.bodyStrong, color: c.stop, marginBottom: space[2] },
    noMargin: { marginBottom: 0 },
    toggle: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 48, paddingVertical: space[1] },
    toggleDisabled: { opacity: 0.5 },
    bulletRow: { flexDirection: 'row', gap: space[3], alignItems: 'flex-start' },
    bulletDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: c.inkMuted, marginTop: 9 },

    buttonWrap: { marginTop: space[3], borderRadius: radius.md },
    ledge: { backgroundColor: c.press, paddingBottom: 4 },
    button: {
      minHeight: 48,
      borderRadius: radius.md,
      paddingVertical: space[3],
      paddingHorizontal: space[6],
      alignItems: 'center',
      justifyContent: 'center',
    },
    buttonPrimary: { backgroundColor: c.brand },
    buttonSecondary: { backgroundColor: c.surface200, borderWidth: 2, borderColor: c.lineControl },
    buttonQuiet: { backgroundColor: 'transparent' },
    buttonRest: { backgroundColor: c.rest },
    onRest: { color: c.surface200 },
    buttonDanger: { backgroundColor: c.surface200, borderWidth: 2, borderColor: c.stop },
    buttonDisabled: { backgroundColor: c.surface300, borderColor: c.surface300 },
    buttonText: { ...type.bodyStrong, color: c.ink },
    onBrand: { color: c.onBrand },
    brandText: { color: c.brand },
    stopText: { color: c.stop },
    pressed: { opacity: 0.7 },

    choice: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space[3],
      minHeight: 72,
      paddingVertical: 14,
      paddingHorizontal: space[4],
      borderRadius: radius.md,
      borderWidth: 2,
      borderColor: c.line,
      backgroundColor: c.surface200,
      marginBottom: space[3],
    },
    choiceSelected: { borderColor: c.brand, backgroundColor: c.brandTint },
    choiceLabel: { ...type.bodyStrong, color: c.ink },
    choiceDetail: { ...type.caption, fontSize: 14, lineHeight: 20, color: c.inkMuted, marginTop: 2 },
    radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: c.lineControl },
    radioOn: { borderWidth: 7, borderColor: c.brand, backgroundColor: c.surface200 },

    field: {
      ...type.body,
      backgroundColor: c.surface200,
      borderColor: c.lineControl,
      borderWidth: 2,
      borderRadius: radius.md,
      color: c.ink,
      minHeight: 48,
      paddingHorizontal: space[4],
      paddingVertical: space[3],
      marginBottom: space[2],
    },

    card: {
      backgroundColor: c.surface200,
      borderRadius: radius.lg,
      padding: space[4],
      marginBottom: space[4],
      shadowColor: c.cardShadow.color,
      shadowOpacity: c.cardShadow.opacity,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
      elevation: 2,
    },

    exit: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space[1],
      minHeight: 36,
      paddingHorizontal: space[3],
      borderRadius: radius.pill,
      borderWidth: 1.5,
      borderColor: c.lineControl,
      backgroundColor: c.surface200,
    },
    exitText: { ...type.label, color: c.ink },
    cross: { width: 16, height: 16, alignItems: 'center', justifyContent: 'center' },
    crossBar: { position: 'absolute', width: 14, height: 2.5, borderRadius: 2, backgroundColor: c.ink },

    back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -space[3] },
    chevron: {
      width: 13,
      height: 13,
      borderLeftWidth: 2.5,
      borderBottomWidth: 2.5,
      borderColor: c.ink,
      transform: [{ rotate: '45deg' }],
      marginLeft: 4,
    },

    track: { height: 12, borderRadius: radius.pill, backgroundColor: c.surface300, overflow: 'hidden' },
    trackFill: { height: '100%', borderRadius: radius.pill, backgroundColor: c.zone },

    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingVertical: 6,
      paddingHorizontal: space[3],
      borderRadius: radius.pill,
      backgroundColor: c.brandTint,
    },
    pillText: { ...type.label, color: c.ink },

    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space[2],
      paddingVertical: space[2],
      paddingHorizontal: space[3],
      borderRadius: radius.sm,
      borderWidth: 1.5,
      borderColor: c.lineControl,
      backgroundColor: c.surface200,
      alignSelf: 'flex-start',
    },
    chipLow: { opacity: 0.55, borderStyle: 'dashed' },
    chipDot: { width: 10, height: 10, borderRadius: radius.pill },
    chipWord: { ...type.label, color: c.ink },
    chipVal: { ...type.readoutSm, color: c.inkMuted },

    stat: { flex: 1, backgroundColor: c.surface200, borderRadius: radius.md, padding: space[3], gap: 2 },
    statValue: { fontFamily: type.readout.fontFamily, fontSize: 24, lineHeight: 30, color: c.ink },
    statLabel: { ...type.caption, color: c.inkMuted },

    nodeCol: { alignItems: 'center', minWidth: 96 },
    node: { width: 72, height: 72, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
    nodeHalo: { borderWidth: 4, borderRadius: radius.pill, padding: 4 },
    nodeLedge: { borderRadius: radius.pill, paddingBottom: 4 },
    nodeCap: { ...type.caption, color: c.inkMuted, textAlign: 'center', marginTop: space[2], maxWidth: 128 },
    callout: {
      marginBottom: space[3],
      alignItems: 'center',
      backgroundColor: c.surface200,
      borderWidth: 1.5,
      borderColor: c.line,
      borderRadius: radius.md,
      paddingVertical: 10,
      paddingHorizontal: space[3],
      maxWidth: 180,
    },
    calloutTitle: { ...type.bodyStrong, fontSize: 15, lineHeight: 20, color: c.ink },
    calloutDetail: { ...type.caption, color: c.inkMuted },
    calloutTail: {
      position: 'absolute',
      bottom: -9,
      width: 0,
      height: 0,
      borderLeftWidth: 8,
      borderRightWidth: 8,
      borderTopWidth: 8,
      borderLeftColor: 'transparent',
      borderRightColor: 'transparent',
    },

    micWrap: { alignItems: 'center', gap: space[3], marginVertical: space[4] },
    micLedge: { borderRadius: radius.pill, paddingBottom: 4 },
    mic: { width: 88, height: 88, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 3 },
    micHint: { ...type.label, color: c.inkMuted, textAlign: 'center' },
    round: {
      width: 56,
      height: 56,
      borderRadius: radius.pill,
      borderWidth: 2,
      borderColor: c.lineControl,
      backgroundColor: c.surface200,
      alignItems: 'center',
      justifyContent: 'center',
    },

    exHead: { gap: 6, marginBottom: space[4] },
    exTitle: { ...type.heading, fontSize: 24, lineHeight: 30, color: c.ink },
    exBody: { ...type.body, fontSize: 15, lineHeight: 21, color: c.inkMuted },

    lessonBar: { flexDirection: 'row', alignItems: 'center', gap: space[3], height: 44 },
    closeBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -10 },

    sheet: {
      paddingHorizontal: space[6],
      paddingTop: space[6],
      paddingBottom: space[4],
      borderTopLeftRadius: radius.lg,
      borderTopRightRadius: radius.lg,
      gap: space[2],
    },
    sheetInline: { borderRadius: radius.lg, paddingHorizontal: space[4], paddingTop: space[4], marginBottom: space[4] },
    sheetHead: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
    sheetBadge: { width: 36, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
    sheetTitle: { ...type.heading, flex: 1 },
    sheetFinding: { ...type.body, color: c.ink },
    tip: { borderWidth: 1.5, borderRadius: radius.md, padding: space[3], backgroundColor: c.surface200, gap: 2 },
    tipLabel: { ...type.label, letterSpacing: 1.1 },
    tipText: { ...type.body, color: c.ink },

    celebrate: {
      backgroundColor: c.brandTint,
      borderRadius: radius.lg,
      padding: space[6],
      gap: space[2],
      overflow: 'hidden',
      marginBottom: space[4],
    },
    arcs: { position: 'absolute', right: -20, bottom: -20 },
    celebrateTitle: { fontFamily: type.display.fontFamily, fontSize: 36, lineHeight: 40, color: c.ink },
    celebrateBody: { ...type.body, color: c.ink, maxWidth: 280 },

    listRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space[3],
      minHeight: 56,
      paddingVertical: space[3],
      borderBottomWidth: 1,
      borderBottomColor: c.line,
    },
    listLabel: { ...type.bodyStrong, color: c.ink },
    listDetail: { ...type.caption, color: c.inkMuted },

    nav: {
      flexDirection: 'row',
      borderTopWidth: 1,
      borderTopColor: c.line,
      backgroundColor: c.surface200,
      paddingTop: space[2],
      paddingHorizontal: space[1],
    },
    navItem: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 48, gap: 2 },
    navLabel: { ...type.label, fontSize: 12, lineHeight: 16 },

    dots: { flexDirection: 'row', gap: 6 },
    dot: { width: 18, height: 6, borderRadius: radius.pill, backgroundColor: c.surface300 },
    dotOn: { backgroundColor: c.brand },
  });
}
