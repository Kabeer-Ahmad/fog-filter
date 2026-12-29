import { Canvas, Path } from '@shopify/react-native-skia';

/** Line icons on a 24 by 24 grid. */
const PATHS = {
  close: 'M6 6 L18 18 M18 6 L6 18',
  lanes: 'M9 4 L4 20 M15 4 L20 20 M12 5 L12 8 M12 11 L12 14 M12 17 L12 20',
  play: 'M8 5 L19 12 L8 19 Z',
  eye: 'M2 12 C5 6.5 8.5 5 12 5 C15.5 5 19 6.5 22 12 C19 17.5 15.5 19 12 19 C8.5 19 5 17.5 2 12 Z M12 9 A3 3 0 1 1 11.99 9',
  fog: 'M4 8 L16 8 M8 12 L20 12 M5 16 L15 16',
  mount: 'M4 6 L20 6 L20 15 L4 15 Z M12 15 L12 20 M8 20 L16 20',
  alert: 'M12 4 L21 19 L3 19 Z M12 10 L12 14 M12 16.4 L12 16.6',
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 24, color }: { name: IconName; size?: number; color: string }) {
  return (
    <Canvas style={{ width: size, height: size }} pointerEvents="none">
      <Path
        path={PATHS[name]}
        transform={[{ scale: size / 24 }]}
        style="stroke"
        strokeWidth={1.9}
        strokeCap="round"
        strokeJoin="round"
        color={color}
      />
    </Canvas>
  );
}
