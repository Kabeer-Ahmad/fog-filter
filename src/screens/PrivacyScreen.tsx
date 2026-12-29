import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '../components/Icon';
import { colors } from '../theme';

/** Keep in step with store/build-web.mjs. */
const SECTIONS: { title: string; body: string }[] = [
  {
    title: 'Your video stays on your phone',
    body: 'Fog Filter uses the back camera only while the driving view is open. Each picture is processed on this phone, shown on screen and discarded. The app does not save, upload or share pictures or video, and it does not use the microphone.',
  },
  {
    title: 'No data is collected',
    body: 'There is no account, no advertising and no tracking. The app does not read your location or contacts. Your filter and lane line settings are stored only on this phone and go when you delete the app.',
  },
  {
    title: 'Camera permission',
    body: 'You can turn camera access off at any time in the phone settings. The demo works without it.',
  },
  {
    title: 'A driving aid, not a safety system',
    body: 'The app can only strengthen what the camera picks up. It can miss vehicles, people, animals and lane lines, or mark things that are not there. Always look at the road, slow down in fog, and follow local law on using a phone in a car.',
  },
  {
    title: 'Questions',
    body: 'Use the support link on the Fog Filter page in the app store.',
  },
];

export function PrivacyScreen({ onExit }: { onExit: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.fill}>
      <ScrollView
        contentContainerStyle={{
          paddingLeft: insets.left + 28,
          paddingRight: insets.right + 108,
          paddingTop: insets.top + 24,
          paddingBottom: insets.bottom + 32,
        }}
      >
        <Text accessibilityRole="header" style={styles.title}>Privacy and safety</Text>
        {SECTIONS.map((s) => (
          <View key={s.title} style={styles.section}>
            <Text accessibilityRole="header" style={styles.heading}>{s.title}</Text>
            <Text style={styles.body}>{s.body}</Text>
          </View>
        ))}
      </ScrollView>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close"
        onPress={onExit}
        style={({ pressed }) => [styles.close, { right: insets.right + 16, top: insets.top + 16 }, pressed && styles.pressed]}
      >
        <Icon name="close" size={26} color={colors.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  title: { color: colors.text, fontSize: 30, fontWeight: '800', letterSpacing: -0.5 },
  section: { marginTop: 22, maxWidth: 640 },
  heading: { color: colors.text, fontSize: 18, fontWeight: '700' },
  body: { color: colors.dim, fontSize: 16, lineHeight: 23, marginTop: 4 },
  close: { position: 'absolute', width: 60, height: 60, borderRadius: 18, backgroundColor: colors.sheet, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.65 },
});
