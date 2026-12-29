import { Skia } from '@shopify/react-native-skia';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, StyleSheet } from 'react-native';
import type { CameraDevice } from 'react-native-vision-camera';
import { SkiaCamera, type SkiaCameraProps } from 'react-native-vision-camera-skia';
import { getCurrentThreadMarker } from 'react-native-vision-camera-worklets';
import { createSynchronizable, scheduleOnRN } from 'react-native-worklets';

import { useObstacles, type ObstacleReport } from '../useObstacles';
import { uprightTransform } from '../vision/orientation';
import { regionFor } from '../vision/obstacles';
import { createEffects, createState, drawMarks, processFrame, type Look, type PipelineState } from '../vision/pipeline';
import { FAILED, type FeedProps, type FeedStats } from './feed';

const RESOLUTION = { width: 1280, height: 720 };
/** Shortest time between looks for obstacles, to limit heat and battery use. */
const LOOK_MS = 120;
const FPS = [{ fps: 30 }];

type WorkletGlobal = typeof globalThis & { __fogState?: PipelineState; __fogBeat?: number; __lookPass?: number; __lookAt?: number };

interface Props extends FeedProps {
  device: CameraDevice;
  onError: (message: string) => void;
  onObstacles: (report: ObstacleReport) => void;
}

/** Live back camera, processed frame by frame on the camera thread. */
export function CameraFeed({ device, settings, onStats, onError, onObstacles }: Props) {
  const { marks, busy, onPixels, keepMs } = useObstacles(onObstacles);
  const effects = useMemo(() => createEffects(Skia), []);
  const shared = useMemo(() => createSynchronizable(settings), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [active, setActive] = useState(AppState.currentState !== 'background');

  useEffect(() => shared.setBlocking(settings), [shared, settings]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => sub.remove();
  }, []);

  const onFrame = useCallback<SkiaCameraProps['onFrame']>(
    (frame, render) => {
      'worklet';
      const scope = globalThis as WorkletGlobal;
      const state = (scope.__fogState ??= createState());
      let stats: FeedStats = FAILED;
      let drawn = false;
      try {
        render(({ canvas, frameTexture }) => {
          const t = uprightTransform(frame.width, frame.height, frame.orientation, frame.isMirrored);
          const saved = canvas.save();
          try {
            // The canvas arrives rotated to match the raw buffer. Undo that, and
            // rotate the picture instead, so all processing is the right way up.
            canvas.concat(t.toFrame);
            const matrix = Skia.Matrix(t.toUpright);
            const src = frameTexture.makeShaderOptions(0, 0, 1, 0, matrix);
            const now = Date.now();
            let look: Look | undefined;
            if (now - (scope.__lookAt ?? 0) >= LOOK_MS && !busy.getBlocking()) {
              scope.__lookAt = now;
              scope.__lookPass = (scope.__lookPass ?? 0) + 1;
              look = { region: regionFor(scope.__lookPass, t.width, t.height), pixels: null };
            }
            const result = processFrame(
              Skia,
              effects,
              state,
              canvas,
              src,
              t.width,
              t.height,
              getCurrentThreadMarker(),
              shared.getBlocking(),
              look,
            );
            if (look?.pixels) {
              busy.setBlocking(true);
              scheduleOnRN(onPixels, look.pixels, look.region, t.width, t.height, now);
            }
            const found = marks.getBlocking();
            if (now - found.at < keepMs) drawMarks(Skia, canvas, found.list, t.width, t.height);
            stats = { ...result, enhanced: true };
            src.dispose();
            matrix.dispose();
            canvas.restoreToCount(saved);
          } catch (e) {
            // Never leave the driver with a black screen: show the plain picture.
            canvas.restoreToCount(saved);
            canvas.drawImage(frameTexture, 0, 0);
            console.error(`Fog processing failed: ${e}`);
          }
          drawn = true;
        });
        const now = Date.now();
        // SkiaCamera swallows drawing errors, so only report frames that were drawn.
        // Otherwise the stale-picture warning would never appear.
        if (drawn && now - (scope.__fogBeat ?? 0) > 150) {
          scope.__fogBeat = now;
          scheduleOnRN(onStats, stats);
        }
      } finally {
        frame.dispose();
      }
    },
    [busy, effects, keepMs, marks, onPixels, onStats, shared],
  );

  return (
    <SkiaCamera
      style={StyleSheet.absoluteFill}
      device={device}
      isActive={active}
      targetResolution={RESOLUTION}
      constraints={FPS}
      onError={(error) => onError(error.message)}
      onFrame={onFrame}
    />
  );
}
