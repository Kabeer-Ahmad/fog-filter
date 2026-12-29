import { useCallback } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, { useAnimatedStyle, useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';

import { colors } from '../theme';

const STALE_MS = 1000;

/**
 * Covers the picture when it stops updating. A frozen road that still looks live is
 * the most dangerous thing this app could show. This runs on the UI thread, so it
 * still appears if the JavaScript thread is the part that got stuck.
 */
export function StaleWarning({ lastBeat }: { lastBeat: SharedValue<number> }) {
  const stale = useSharedValue(false);
  const check = useCallback(() => {
    'worklet';
    const now = Date.now() - lastBeat.get() > STALE_MS;
    if (now !== stale.get()) stale.set(now);
  }, [lastBeat, stale]);
  useFrameCallback(check);
  const style = useAnimatedStyle(() => ({ opacity: stale.get() ? 1 : 0 }));
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.cover, style]}>
      <Text style={styles.title}>No live picture</Text>
      <Text style={styles.body}>Look at the road, not the phone.</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  cover: { backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center' },
  title: { color: '#fff', fontSize: 40, fontWeight: '800' },
  body: { color: '#fff', fontSize: 22, marginTop: 8 },
});
