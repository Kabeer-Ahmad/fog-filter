import { StyleSheet, Text, View } from 'react-native';

import { colors } from '../theme';
import type { FogLevel } from '../vision/analysis';
import type { FeedStats } from './feed';

const FOG: Record<FogLevel, { text: string; bars: number }> = {
  clear: { text: 'Clear', bars: 0 },
  light: { text: 'Light fog', bars: 1 },
  moderate: { text: 'Moderate fog', bars: 2 },
  dense: { text: 'Dense fog', bars: 3 },
};

function laneText(stats: FeedStats, lanesOn: boolean): string {
  if (!lanesOn) return 'Lane lines off';
  if (stats.left && stats.right) return 'Both lines found';
  if (stats.left) return 'Left line only';
  if (stats.right) return 'Right line only';
  return 'No lines found';
}

/** Fog and lane state, readable in one glance: shape first, words second. */
export function StatusPanel({ stats, lanesOn, demo }: { stats: FeedStats | null; lanesOn: boolean; demo: boolean }) {
  const fog = stats ? FOG[stats.fog] : null;
  const barColor = stats?.fog === 'dense' ? colors.amber : colors.text;
  return (
    <View style={styles.wrap} accessible>
      <View style={styles.panel}>
        <View style={styles.bars}>
          {[1, 2, 3].map((n) => (
            <View
              key={n}
              style={[styles.bar, { height: 10 + n * 8, backgroundColor: fog && n <= fog.bars ? barColor : colors.faint }]}
            />
          ))}
        </View>
        <Text style={styles.fog}>{fog ? fog.text : 'Starting'}</Text>
        <View style={styles.divider} />
        <View style={styles.road}>
          <View style={[styles.line, styles.lineLeft, stats?.left && styles.lineOn]} />
          <View style={[styles.line, styles.lineRight, stats?.right && styles.lineOn]} />
        </View>
        <Text style={styles.lane}>{stats ? laneText(stats, lanesOn) : 'Looking for lines'}</Text>
      </View>
      {demo && <Text style={styles.demo}>Demo, simulated road</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'flex-start' },
  panel: { flexDirection: 'row', alignItems: 'center', height: 60, borderRadius: 18, paddingHorizontal: 18, backgroundColor: colors.panel },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, marginRight: 12 },
  bar: { width: 6, borderRadius: 2 },
  fog: { color: colors.text, fontSize: 20, fontWeight: '700' },
  divider: { width: 1, height: 28, backgroundColor: colors.hairline, marginHorizontal: 16 },
  road: { width: 34, height: 30, marginRight: 10 },
  line: { position: 'absolute', width: 4, height: 30, borderRadius: 2, backgroundColor: colors.faint },
  lineLeft: { left: 6, transform: [{ rotate: '18deg' }] },
  lineRight: { right: 6, transform: [{ rotate: '-18deg' }] },
  lineOn: { backgroundColor: colors.accent },
  lane: { color: colors.text, fontSize: 17, fontWeight: '500' },
  demo: { color: colors.text, fontSize: 14, fontWeight: '600', marginTop: 8, backgroundColor: colors.panel, borderRadius: 10, overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 6 },
});
