import { Asset } from 'expo-asset';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { loadTensorflowModel, type TfliteModel } from 'react-native-fast-tflite';
import { createSynchronizable } from 'react-native-worklets';

import {
  ANCHOR_COUNT,
  decode,
  isClose,
  KEEP_MS,
  MODEL_SIZE,
  shown,
  updateObstacles,
  type Obstacle,
  type ObstacleKind,
  type Region,
} from './vision/obstacles';

/** One obstacle for the camera thread to draw: x0, y0, x1, y1, close (0 or 1). */
export type Mark = [number, number, number, number, number];

export interface ObstacleReport {
  /** False when the model is loading, broken or not keeping up. */
  working: boolean;
  close: ObstacleKind | null;
  count: number;
}

export const NO_REPORT: ObstacleReport = { working: false, close: null, count: 0 };

/**
 * A packaged Android app keeps the model as a resource, which the model library cannot
 * open. Expo copies it out to a file first.
 */
async function loadModel(): Promise<TfliteModel> {
  const asset = await Asset.fromModule(require('../assets/models/efficientdet_lite0.tflite')).downloadAsync();
  if (!asset.localUri) throw new Error('the model file could not be unpacked');
  return loadTensorflowModel({ url: asset.localUri }, []);
}

/** Runs the obstacle model on pictures sent from the camera thread. */
export function useObstacles(onReport: (report: ObstacleReport) => void) {
  const marks = useMemo(() => createSynchronizable<{ at: number; list: Mark[] }>({ at: 0, list: [] }), []);
  // True while the model cannot take another picture, including before it has loaded.
  const busy = useMemo(() => createSynchronizable(true), []);
  const model = useRef<TfliteModel | null>(null);
  const known = useRef<Obstacle[]>([]);
  const lastRun = useRef(0);

  useEffect(() => {
    let live = true;
    loadModel()
      .then((loaded) => {
        if (!live) return;
        model.current = loaded;
        busy.setBlocking(false);
      })
      .catch((e) => {
        console.error(`Obstacle model failed to load: ${e}`);
      });
    return () => {
      live = false;
      model.current = null;
      busy.setBlocking(true);
    };
  }, [busy]);

  // Says so if results stop coming, whatever the reason.
  useEffect(() => {
    const timer = setInterval(() => {
      if (Date.now() - lastRun.current > 2500) onReport(NO_REPORT);
    }, 1000);
    return () => clearInterval(timer);
  }, [onReport]);

  const onPixels = useCallback(
    async (rgba: Uint8Array, region: Region, width: number, height: number, takenAt: number) => {
      const net = model.current;
      if (!net) return;
      try {
        const rgb = new Uint8Array(MODEL_SIZE * MODEL_SIZE * 3);
        for (let i = 0, j = 0; j < rgb.length; i += 4, j += 3) {
          rgb[j] = rgba[i];
          rgb[j + 1] = rgba[i + 1];
          rgb[j + 2] = rgba[i + 2];
        }
        const out = (await net.run([rgb.buffer])).map((b) => new Float32Array(b));
        const boxes = out.find((o) => o.length === ANCHOR_COUNT * 4);
        const scores = out.find((o) => o.length === ANCHOR_COUNT * 90);
        if (!boxes || !scores) throw new Error('unexpected model output');
        if (!model.current) return;
        known.current = updateObstacles(known.current, decode(scores, boxes, region, width, height), takenAt);
        const list = shown(known.current);
        const near = list.filter(isClose).sort((a, b) => b.y1 - a.y1)[0];
        marks.setBlocking({
          at: takenAt,
          list: list.map((o): Mark => [o.x0, o.y0, o.x1, o.y1, isClose(o) ? 1 : 0]),
        });
        lastRun.current = Date.now();
        onReport({ working: true, close: near?.kind ?? null, count: list.length });
      } catch (e) {
        console.error(`Obstacle detection failed: ${e}`);
      } finally {
        if (model.current) busy.setBlocking(false);
      }
    },
    [busy, marks, onReport],
  );

  return { marks, busy, onPixels, keepMs: KEEP_MS };
}
