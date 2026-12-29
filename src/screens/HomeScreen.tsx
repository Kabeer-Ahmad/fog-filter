import { Canvas, LinearGradient, Rect, vec } from '@shopify/react-native-skia';
import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCameraDevice, useCameraPermission, type CameraDevice } from 'react-native-vision-camera';

import { DemoFeed } from '../components/DemoFeed';
import { Icon, type IconName } from '../components/Icon';
import { colors } from '../theme';

const RULES: { icon: IconName; title: string; body: string }[] = [
  { icon: 'eye', title: 'Watch the road', body: 'Look through the windshield. Glance at the phone, never follow it.' },
  { icon: 'fog', title: 'Fog can still hide things', body: 'A car or a person the camera cannot see will be missing here too.' },
  { icon: 'lanes', title: 'Markings can be wrong', body: 'Lines and obstacles can be missed or misplaced. No marking does not mean clear.' },
  { icon: 'mount', title: 'Mount it first', body: 'Set it low on the dash before you move, back camera facing the road.' },
];

/** The picture is foggy left of this point and filtered right of it. */
const SPLIT = 0.6;
const PREVIEW = { strength: 0.92, lanes: false, split: SPLIT };
const ignore = () => {};

interface Props {
  onStart: (device: CameraDevice | null) => void;
  onPrivacy: () => void;
}

export function HomeScreen({ onStart, onPrivacy }: Props) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const device = useCameraDevice('back');
  const { hasPermission, canRequestPermission, requestPermission } = useCameraPermission();
  const [briefing, setBriefing] = useState(false);
  const [preview, setPreview] = useState(false);
  useEffect(() => {
    // The first frame waits for the GPU to compile shaders, so show the text first.
    const timer = setTimeout(() => setPreview(true), 250);
    return () => clearTimeout(timer);
  }, []);
  const blocked = !hasPermission && !canRequestPermission;

  const start = async () => {
    if (!device) return;
    if (blocked) {
      await Linking.openSettings();
      return;
    }
    if (hasPermission || (await requestPermission())) onStart(device);
  };

  const pad = { paddingLeft: insets.left + 28, paddingRight: insets.right + 28, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 };

  if (briefing) {
    return (
      <View style={[styles.brief, pad]}>
        <Text style={styles.briefTitle}>Before you drive</Text>
        <View style={styles.rules}>
          {RULES.map((rule) => (
            <View key={rule.title} style={styles.rule}>
              <Icon name={rule.icon} size={30} color={colors.amber} />
              <View style={styles.ruleText}>
                <Text style={styles.ruleTitle}>{rule.title}</Text>
                <Text style={styles.ruleBody}>{rule.body}</Text>
              </View>
            </View>
          ))}
        </View>
        <View style={styles.briefActions}>
          <Button text="Back" onPress={() => setBriefing(false)} />
          <View style={styles.grow}>
            <Button primary text={blocked ? 'Allow camera in Settings' : 'I understand, start camera'} onPress={start} />
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.fill}>
      {preview && <DemoFeed settings={PREVIEW} onStats={ignore} />}
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
        <Rect x={0} y={0} width={width} height={height}>
          <LinearGradient
            start={vec(0, 0)}
            end={vec(width * 0.62, 0)}
            colors={['rgba(8,11,13,0.94)', 'rgba(8,11,13,0.80)', 'rgba(8,11,13,0)']}
            positions={[0, 0.5, 1]}
          />
        </Rect>
      </Canvas>
      <View pointerEvents="none" style={[styles.divider, { left: width * SPLIT }]} />
      <Text style={[styles.tag, { right: width * (1 - SPLIT) + 12, bottom: insets.bottom + 24 }]}>Camera</Text>
      <Text style={[styles.tag, { left: width * SPLIT + 14, bottom: insets.bottom + 24 }]}>Filtered</Text>

      <View style={[styles.home, pad]}>
        <View>
          <Text style={styles.title}>Fog Filter</Text>
          <Text style={styles.intro}>See more of the road ahead when the fog comes down.</Text>
        </View>
        <View style={styles.actions}>
          {device ? (
            <Button primary text="Start driving view" onPress={() => setBriefing(true)} />
          ) : (
            <Text style={styles.note}>This device has no back camera, so only the demo is available.</Text>
          )}
          <Button primary={!device} text="Try the demo" onPress={() => onStart(null)} />
          <Pressable
            accessibilityRole="button"
            onPress={onPrivacy}
            hitSlop={12}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <Text style={styles.note}>
              Video stays on this phone. <Text style={styles.link}>Privacy and safety</Text>
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function Button({ text, primary, onPress }: { text: string; primary?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.button, primary && styles.primary, pressed && styles.pressed]}
    >
      <Text style={[styles.buttonText, primary && styles.primaryText]}>{text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  grow: { flex: 1 },
  home: { flex: 1, width: '50%', justifyContent: 'space-between' },
  title: { color: colors.text, fontSize: 44, fontWeight: '800', letterSpacing: -1 },
  intro: { color: colors.text, fontSize: 19, lineHeight: 26, marginTop: 8, maxWidth: 320 },
  actions: { gap: 12, maxWidth: 320 },
  note: { color: colors.dim, fontSize: 14, lineHeight: 20 },
  link: { color: colors.accent, fontWeight: '600' },
  divider: { position: 'absolute', top: 0, bottom: 0, width: 2, marginLeft: -1, backgroundColor: 'rgba(255,255,255,0.85)' },
  tag: { position: 'absolute', color: '#fff', fontSize: 15, fontWeight: '600', textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 6 },
  button: { minHeight: 56, borderRadius: 16, paddingHorizontal: 24, backgroundColor: 'rgba(255,255,255,0.13)', alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: colors.text, fontSize: 18, fontWeight: '700' },
  primary: { backgroundColor: colors.accent },
  primaryText: { color: colors.onAccent },
  pressed: { opacity: 0.65 },
  brief: { flex: 1, backgroundColor: colors.bg, justifyContent: 'space-between' },
  briefTitle: { color: colors.text, fontSize: 30, fontWeight: '800', letterSpacing: -0.5 },
  rules: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 22, columnGap: '4%' },
  rule: { width: '48%', flexDirection: 'row', gap: 14 },
  ruleText: { flex: 1 },
  ruleTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  ruleBody: { color: colors.dim, fontSize: 15, lineHeight: 21, marginTop: 2 },
  briefActions: { flexDirection: 'row', gap: 12 },
});
