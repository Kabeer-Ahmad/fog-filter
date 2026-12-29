import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { CameraDevice } from 'react-native-vision-camera';

import { DriveScreen } from './src/screens/DriveScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { PrivacyScreen } from './src/screens/PrivacyScreen';

type Screen = { name: 'home' } | { name: 'privacy' } | { name: 'drive'; device: CameraDevice | null };

export default function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
  return (
    <SafeAreaProvider>
      <StatusBar hidden />
      {screen.name === 'home' ? (
        <HomeScreen
          onStart={(device) => setScreen({ name: 'drive', device })}
          onPrivacy={() => setScreen({ name: 'privacy' })}
        />
      ) : screen.name === 'privacy' ? (
        <PrivacyScreen onExit={() => setScreen({ name: 'home' })} />
      ) : (
        <DriveScreen device={screen.device} onExit={() => setScreen({ name: 'home' })} />
      )}
    </SafeAreaProvider>
  );
}
