/** Runs the real shipping pipeline headlessly, using Skia's WebAssembly build. */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createEffects, createState, processFrame, type Effects, type Settings, type Stats, type PipelineState, type SkApi } from '../src/vision/pipeline';
import { createDemoRoad, type DemoRoad } from '../src/vision/demoRoad';

const require = createRequire(import.meta.url);
// Half size: the software renderer is slow, and analysis is 320 wide either way.
export const W = 640;
export const H = 360;

export interface Scene {
  beta: number;
  lanes?: boolean;
  light?: number;
  noise?: number;
}

export async function load(): Promise<{ Sk: SkApi; fx: Effects }> {
  const init = require('canvaskit-wasm/bin/full/canvaskit');
  const ck = await init();
  const { JsiSkApi } = require('@shopify/react-native-skia/lib/commonjs/skia/web');
  const Sk = JsiSkApi(ck) as SkApi;
  return { Sk, fx: createEffects(Sk) };
}

let road: DemoRoad | undefined;

export function renderRoad(Sk: SkApi, scene: Scene, time: number) {
  road ??= createDemoRoad(Sk);
  const surface = Sk.Surface.Make(W, H)!;
  const paint = Sk.Paint();
  paint.setShader(
    road.effect.makeShaderWithChildren([W, H, time, scene.beta, scene.lanes === false ? 0 : 1, scene.light ?? 1, scene.noise ?? 0.02], [road.grit]),
  );
  surface.getCanvas().drawPaint(paint);
  const image = surface.makeImageSnapshot().makeNonTextureImage();
  surface.dispose();
  return image;
}

const info = (width: number, height: number) => ({ width, height, colorType: 4, alphaType: 2 });

export function play(
  Sk: SkApi,
  fx: Effects,
  scene: Scene,
  settings: Settings,
  frames = 5,
): {
  stats: Stats; state: PipelineState; input: Uint8Array; output: Uint8Array; png: Uint8Array; inputPng: Uint8Array } {
  const state = createState();
  const surface = Sk.Surface.Make(W, H)!;
  let stats!: Stats;
  let last!: NonNullable<ReturnType<typeof renderRoad>>;
  // Drawing the road is the slow part, so alternate two moments, with the dashes and
  // trees in different places, instead of drawing near-identical frames.
  const moments = [2, 2.3].slice(0, frames).map((time) => renderRoad(Sk, scene, time)!);
  for (let i = 0; i < frames; i++) {
    last = moments[i % moments.length];
    const src = last.makeShaderOptions(0, 0, 1, 0);
    stats = processFrame(Sk, fx, state, surface.getCanvas(), src, W, H, 0, settings);
  }
  const out = surface.makeImageSnapshot();
  return {
    stats,
    state,
    input: last.readPixels(0, 0, info(W, H)) as Uint8Array,
    output: out.readPixels(0, 0, info(W, H)) as Uint8Array,
    png: out.encodeToBytes(),
    inputPng: last.encodeToBytes(),
  };
}

export function save(path: string, bytes: Uint8Array) {
  fs.writeFileSync(path, bytes);
}
