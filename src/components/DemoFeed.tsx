import { Canvas, Image, Skia, type SkImage, type SkSurface } from '@shopify/react-native-skia';
import { useCallback, useEffect, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { useDerivedValue, useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { createDemoRoad } from '../vision/demoRoad';
import { createEffects, createState, processFrame, type PipelineState } from '../vision/pipeline';
import { FAILED, type FeedProps } from './feed';

const W = 960;
const H = 540;
const FRAME_MS = 1000 / 20;

interface DemoState {
  pipeline: PipelineState;
  road: SkSurface;
  out: SkSurface;
  start: number;
  last: number;
  beat: number;
}

/** A simulated foggy road put through exactly the same processing as the camera. */
export function DemoFeed({ settings, onStats }: FeedProps) {
  const effects = useMemo(() => createEffects(Skia), []);
  const road = useMemo(() => createDemoRoad(Skia), []);
  const image = useSharedValue<SkImage | null>(null);
  const state = useSharedValue<DemoState | null>(null);
  const live = useSharedValue(settings);
  const size = useSharedValue({ width: 0, height: 0 });
  const rect = useDerivedValue(() => ({ x: 0, y: 0, width: size.value.width, height: size.value.height }));

  useEffect(() => live.set(settings), [live, settings]);

  // Uses the absolute timestamp: timeSinceFirstFrame starts again from zero whenever
  // the callback is registered again, which would stall the picture.
  const onTick = useCallback(({ timestamp }: { timestamp: number }) => {
    'worklet';
    let s = state.get();
    if (!s) {
      const a = Skia.Surface.MakeOffscreen(W, H);
      const b = Skia.Surface.MakeOffscreen(W, H);
      if (!a || !b) return;
      s = { pipeline: createState(), road: a, out: b, start: timestamp, last: -Infinity, beat: -Infinity };
      state.set(s);
    }
    if (timestamp - s.last < FRAME_MS) return;
    s.last = timestamp;
    try {
      const time = ((timestamp - s.start) / 1000) % 600;
      const beta = 0.05 + 0.025 * Math.sin(time * 0.25);
      const paint = Skia.Paint();
      const shader = road.effect.makeShaderWithChildren([W, H, time, beta, 1, 1, 0.012], [road.grit]);
      paint.setShader(shader);
      s.road.getCanvas().drawPaint(paint);
      s.road.flush();
      const frame = s.road.makeImageSnapshot();
      const src = frame.makeShaderOptions(0, 0, 1, 0);
      const stats = processFrame(Skia, effects, s.pipeline, s.out.getCanvas(), src, W, H, 0, live.get());
      s.out.flush();
      const snapshot = s.out.makeImageSnapshot();
      const next = snapshot.makeNonTextureImage();
      const old = image.get();
      image.set(next);
      for (const item of [old, snapshot, src, frame, shader, paint]) item?.dispose();
      if (timestamp - s.beat > 150) {
        s.beat = timestamp;
        scheduleOnRN(onStats, { ...stats, enhanced: true });
      }
    } catch (e) {
      console.error(`Demo failed: ${e}`);
      scheduleOnRN(onStats, FAILED);
    }
  }, [effects, image, live, onStats, road, state]);
  useFrameCallback(onTick);

  return (
    <Canvas style={StyleSheet.absoluteFill} onSize={size}>
      <Image image={image} rect={rect} fit="cover" />
    </Canvas>
  );
}

