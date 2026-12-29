import { useKeepAwake } from 'expo-keep-awake';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CameraDevice } from 'react-native-vision-camera';

import { CameraFeed } from '../components/CameraFeed';
import { DemoFeed } from '../components/DemoFeed';
import type { FeedStats } from '../components/feed';
import { Icon } from '../components/Icon';
import { StaleWarning } from '../components/StaleWarning';
import { StatusPanel } from '../components/StatusPanel';
import { colors } from '../theme';
import type { ObstacleReport } from '../useObstacles';
import type { ObstacleKind } from '../vision/obstacles';
import { STRENGTH, useSettings, type Level } from '../useSettings';

const LEVELS: { level: Level; text: string }[] = [
  { level: 'high', text: 'High' },
  { level: 'medium', text: 'Medium' },
  { level: 'off', text: 'Off' },
];

const CLOSE: Record<ObstacleKind, string> = {
  vehicle: 'Vehicle close ahead',
  bike: 'Bike close ahead',
  person: 'Person close ahead',
  animal: 'Animal close ahead',
};

interface Props {
  /** Null runs the demo. */
  device: CameraDevice | null;
  onExit: () => void;
}

export function DriveScreen({ device, onExit }: Props) {
  useKeepAwake();
  const insets = useSafeAreaInsets();
  const { settings, update } = useSettings();
  const [stats, setStats] = useState<FeedStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [obstacles, setObstacles] = useState<ObstacleReport | null>(null);
  const [started] = useState(Date.now);
  const lastBeat = useSharedValue(started + 4000); // allow time to start

  const onStats = useCallback(
    (next: FeedStats) => {
      lastBeat.set(Date.now());
      setStats((old) =>
        old &&
        old.fog === next.fog &&
        old.tooDark === next.tooDark &&
        old.left === next.left &&
        old.right === next.right &&
        old.enhanced === next.enhanced
          ? old
          : next,
      );
    },
    [lastBeat],
  );
  const onObstacles = useCallback(
    (next: ObstacleReport) => {
      // Give the model a few seconds to load before calling it broken.
      if (!next.working && Date.now() - started < 8000) return;
      setObstacles((old) => (old && old.working === next.working && old.close === next.close ? old : next));
    },
    [started],
  );
  const pipeline = useMemo(
    () => ({ strength: STRENGTH[settings.level], lanes: settings.lanes }),
    [settings.level, settings.lanes],
  );

  const warning = error
    ? `Camera problem: ${error}`
    : stats && !stats.enhanced
      ? 'Fog filter stopped. This is the plain camera.'
      : stats?.tooDark
        ? 'Too dark for the filter to help'
        : obstacles && !obstacles.working
          ? 'Obstacle detection is not working'
          : null;
  const close = device ? (obstacles?.close ?? null) : null;

  return (
    <View style={styles.fill}>
      {device ? (
        <CameraFeed device={device} settings={pipeline} onStats={onStats} onError={setError} onObstacles={onObstacles} />
      ) : (
        <DemoFeed settings={pipeline} onStats={onStats} />
      )}
      <StaleWarning lastBeat={lastBeat} />

      <View pointerEvents="none" style={[styles.status, { left: insets.left + 16, top: insets.top + 16 }]}>
        <StatusPanel stats={stats} lanesOn={settings.lanes} demo={!device} />
        {warning && !close && (
          <View style={styles.warning} accessibilityLiveRegion="assertive">
            <Icon name="alert" size={22} color="#2B1D00" />
            <Text style={styles.warningText}>{warning}</Text>
          </View>
        )}
      </View>

      {close && (
        <View pointerEvents="none" style={[styles.closeRow, { top: insets.top + 16 }]}>
          <View style={styles.closeAlert} accessibilityLiveRegion="assertive">
            <Icon name="alert" size={30} color="#FFFFFF" />
            <Text style={styles.closeText}>{CLOSE[close]}</Text>
          </View>
        </View>
      )}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close"
        onPress={onExit}
        style={({ pressed }) => [styles.close, { right: insets.right + 16, top: insets.top + 16 }, pressed && styles.pressed]}
      >
        <Icon name="close" size={26} color={colors.text} />
      </Pressable>

      <View style={[styles.controls, { right: insets.right + 16, bottom: insets.bottom + 16 }]}>
        <Pressable
          accessibilityRole="switch"
          accessibilityLabel="Lane lines"
          accessibilityState={{ checked: settings.lanes }}
          onPress={() => update({ lanes: !settings.lanes })}
          style={({ pressed }) => [styles.lanes, settings.lanes && styles.on, pressed && styles.pressed]}
        >
          <Icon name="lanes" size={26} color={settings.lanes ? colors.onAccent : colors.text} />
          <Text style={[styles.label, settings.lanes && styles.onText]}>Lanes</Text>
        </Pressable>
        <View style={styles.levels}>
          <Text style={styles.heading}>Filter</Text>
          {LEVELS.map(({ level, text }) => {
            const on = settings.level === level;
            return (
              <Pressable
                key={level}
                accessibilityRole="button"
                accessibilityLabel={`Fog filter ${text}`}
                accessibilityState={{ selected: on }}
                onPress={() => update({ level })}
                style={({ pressed }) => [styles.level, on && styles.on, pressed && styles.pressed]}
              >
                <Text style={[styles.label, on && styles.onText]}>{text}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#000' },
  status: { position: 'absolute', alignItems: 'flex-start', gap: 10 },
  warning: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.amber, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, maxWidth: 420 },
  warningText: { color: '#2B1D00', fontSize: 17, fontWeight: '700', flexShrink: 1 },
  closeRow: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingTop: 72 },
  closeAlert: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.red, borderRadius: 18, paddingHorizontal: 22, paddingVertical: 14 },
  closeText: { color: '#FFFFFF', fontSize: 26, fontWeight: '800' },
  close: { position: 'absolute', width: 60, height: 60, borderRadius: 18, backgroundColor: colors.panel, alignItems: 'center', justifyContent: 'center' },
  controls: { position: 'absolute', width: 92, gap: 10 },
  lanes: { height: 70, borderRadius: 18, backgroundColor: colors.panel, alignItems: 'center', justifyContent: 'center', gap: 2 },
  levels: { borderRadius: 18, backgroundColor: colors.panel, padding: 4 },
  heading: { color: colors.dim, fontSize: 14, fontWeight: '600', textAlign: 'center', paddingTop: 6, paddingBottom: 2 },
  level: { height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  label: { color: colors.text, fontSize: 16, fontWeight: '600' },
  on: { backgroundColor: colors.accent },
  onText: { color: colors.onAccent, fontWeight: '700' },
  pressed: { opacity: 0.65 },
});
