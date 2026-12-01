import { Canvas, Group, Path } from '@shopify/react-native-skia';
import { View } from 'react-native';

// Line icons from the NewVoice design system: 24px grid, 2–2.5px round
// strokes, drawn in the text colour. Paths are the design canvas's
// placeholders (the "Sample UI" boards), drawn with Skia so no icon font
// or SVG library is needed.

const STROKE: Record<string, string> = {
  check: 'M5 12.5l4.5 4.5L19 7',
  lock: 'M7.5 10.5h9a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2zM8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6',
  close: 'M6 6l12 12M18 6L6 18',
  mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  speaker: 'M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7',
  skip: 'M6 5l7 7-7 7M17 5v14',
  wave: 'M3 12c2-4 4-4 6 0s4 4 6 0 4-4 6 0',
  path: 'M6 15.5a2.5 2.5 0 1 1 0 5a2.5 2.5 0 1 1 0-5zM18 3.5a2.5 2.5 0 1 1 0 5a2.5 2.5 0 1 1 0-5zM8 16.5c4-1 2-7 8-9',
  ear: 'M7 15a6 6 0 1 1 10-4.5c0 3-3 3.5-3 6a3 3 0 0 1-6 0',
  journal: 'M6 3h10l3 3v15H6zM9 10h7M9 14h7',
  me: 'M12 4a4 4 0 1 1 0 8a4 4 0 1 1 0-8zM4 21c1.5-4 4.5-6 8-6s6.5 2 8 6',
  chart: 'M5 20v-8M12 20V5M19 20v-5',
  chevron: 'M9 5l7 7-7 7',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z',
  leaf: 'M5 19c0-8 6-14 14-14 0 8-6 14-14 14zM5 19l7-7',
  pulse: 'M3 12h4l2-4 3 8 2-4h7',
  alert: 'M12 3a9 9 0 1 1 0 18a9 9 0 1 1 0-18zM12 7.5v5.5M12 16.5v.01',
  star: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  info: 'M12 3a9 9 0 1 1 0 18a9 9 0 1 1 0-18zM12 11v5M12 7.5v.01',
};

const FILL: Record<string, string> = {
  play: 'M8 5.5v13l10.5-6.5z',
};

export type IconName = keyof typeof STROKE | keyof typeof FILL;

export function Icon({ name, size = 24, color, strokeWidth = 2.4 }: { name: IconName; size?: number; color: string; strokeWidth?: number }) {
  const s = size / 24;
  const fill = FILL[name];
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: size, height: size }}>
      <Canvas style={{ width: size, height: size }}>
        <Group transform={[{ scale: s }]}>
          {fill ? (
            <Path path={fill} color={color} />
          ) : (
            <Path path={STROKE[name]} style="stroke" strokeWidth={strokeWidth} strokeCap="round" strokeJoin="round" color={color} />
          )}
        </Group>
      </Canvas>
    </View>
  );
}
