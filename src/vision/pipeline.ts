import type { SkCanvas, SkImage, SkPaint, SkRuntimeEffect, SkShader, SkSurface, Skia } from '@shopify/react-native-skia';

import {
  confirmTrack,
  linesCross,
  detectLanes,
  fogLevel,
  isShown,
  readScene,
  TOO_DARK,
  updateTrack,
  type FogLevel,
  type LaneTrack,
  type RGB,
} from './analysis';
import { MODEL_SIZE, type Region } from './obstacles';
import { ANALYSIS, DARK_CHANNEL, DEHAZE, DOWNSAMPLE, LANE_OVERLAY, SMOOTH_DARK } from './shaders';

export type SkApi = typeof Skia;

// Skia enum values, inlined so worklets do not need to capture the enum objects.
const CLAMP = 0;
const LINEAR = 1;
const NO_MIPMAPS = 0;
const RGBA_8888 = 4;
const PREMUL = 2;

/** Width of the analysis image. Height follows the frame's shape. */
const SMALL_W = 320;

export interface Effects {
  downsample: SkRuntimeEffect;
  dark: SkRuntimeEffect;
  smooth: SkRuntimeEffect;
  analysis: SkRuntimeEffect;
  dehaze: SkRuntimeEffect;
  overlay: SkRuntimeEffect;
}

export interface Settings {
  /** 0 shows the camera as it is, 0.92 is the strongest safe setting. */
  strength: number;
  lanes: boolean;
  /** Leaves this fraction of the picture, from the left, unfiltered for comparison. */
  split?: number;
}

export interface Stats {
  fog: FogLevel;
  tooDark: boolean;
  left: boolean;
  right: boolean;
}

export interface Look {
  region: Region;
  /** Filled in with RGBA pixels, MODEL_SIZE square. */
  pixels: Uint8Array | null;
}

interface Surfaces {
  key: string;
  small: SkSurface;
  dark: SkSurface;
  smooth: SkSurface;
  analysis: SkSurface;
  /** Input for the obstacle model, drawn at double size and then halved. */
  look: SkSurface;
  lookHalf: SkSurface;
}

export interface PipelineState {
  surfaces: Surfaces[];
  airlight: RGB | null;
  fog: number;
  brightness: number;
  left: LaneTrack;
  right: LaneTrack;
}

export function createEffects(Sk: SkApi): Effects {
  const make = (name: string, source: string) => {
    const effect = Sk.RuntimeEffect.Make(source);
    if (!effect) throw new Error(`Shader failed to compile: ${name}`);
    return effect;
  };
  return {
    downsample: make('downsample', DOWNSAMPLE),
    dark: make('dark', DARK_CHANNEL),
    smooth: make('smooth', SMOOTH_DARK),
    analysis: make('analysis', ANALYSIS),
    dehaze: make('dehaze', DEHAZE),
    overlay: make('overlay', LANE_OVERLAY),
  };
}

export function createState(): PipelineState {
  'worklet';
  return {
    surfaces: [],
    airlight: null,
    fog: 0,
    brightness: 0.5,
    left: { line: null, hits: 0, misses: 0, held: 0 },
    right: { line: null, hits: 0, misses: 0, held: 0 },
  };
}

function disposeSurfaces(s: Surfaces): void {
  'worklet';
  s.small.dispose();
  s.dark.dispose();
  s.smooth.dispose();
  s.analysis.dispose();
  s.look.dispose();
  s.lookHalf.dispose();
}

export function disposeState(state: PipelineState): void {
  'worklet';
  for (const s of state.surfaces) disposeSurfaces(s);
  state.surfaces = [];
}

function getSurfaces(Sk: SkApi, state: PipelineState, thread: number, w: number, h: number): Surfaces {
  'worklet';
  // GPU surfaces belong to the thread that made them, and camera queues can move
  // between threads, so keep a set for each.
  const key = `${thread}:${w}x${h}`;
  for (const s of state.surfaces) if (s.key === key) return s;
  const make = (sw: number, sh: number) => {
    const surface = Sk.Surface.MakeOffscreen(sw, sh);
    if (!surface) throw new Error('Could not create a GPU surface');
    return surface;
  };
  const made: Surfaces = {
    key,
    small: make(w, h),
    dark: make(w / 2, h / 2),
    smooth: make(w / 2, h / 2),
    analysis: make(w, h),
    look: make(MODEL_SIZE * 2, MODEL_SIZE * 2),
    lookHalf: make(MODEL_SIZE, MODEL_SIZE),
  };
  state.surfaces.push(made);
  if (state.surfaces.length > 6) {
    const old = state.surfaces.shift();
    if (old) disposeSurfaces(old);
  }
  return made;
}

function runPass(
  Sk: SkApi,
  surface: SkSurface,
  effect: SkRuntimeEffect,
  uniforms: number[],
  children: SkShader[],
): SkImage {
  'worklet';
  const paint = Sk.Paint();
  const shader = effect.makeShaderWithChildren(uniforms, children);
  paint.setShader(shader);
  surface.getCanvas().drawPaint(paint);
  surface.flush();
  const image = surface.makeImageSnapshot();
  shader.dispose();
  paint.dispose();
  return image;
}

function sampler(image: SkImage): SkShader {
  'worklet';
  return image.makeShaderOptions(CLAMP, CLAMP, LINEAR, NO_MIPMAPS);
}

/** Draws part of the cleaned picture, before any overlay, for the obstacle model. */
function copyRegion(
  Sk: SkApi,
  s: Surfaces,
  paint: SkPaint,
  region: Region,
  width: number,
  height: number,
): Uint8Array | null {
  'worklet';
  const big = s.look.getCanvas();
  const k = (MODEL_SIZE * 2) / region.size;
  big.clear(Float32Array.of(0, 0, 0, 1));
  const saved = big.save();
  big.scale(k, k);
  big.translate(-region.x, -region.y);
  big.drawRect({ x: 0, y: 0, width, height }, paint);
  big.restoreToCount(saved);
  s.look.flush();
  const image = s.look.makeImageSnapshot();
  const half = Sk.Paint();
  const shader = image.makeShaderOptions(CLAMP, CLAMP, LINEAR, NO_MIPMAPS);
  half.setShader(shader);
  const small = s.lookHalf.getCanvas();
  const at = small.save();
  small.scale(0.5, 0.5);
  small.drawRect({ x: 0, y: 0, width: MODEL_SIZE * 2, height: MODEL_SIZE * 2 }, half);
  small.restoreToCount(at);
  s.lookHalf.flush();
  const result = s.lookHalf.makeImageSnapshot();
  const pixels = result.readPixels(0, 0, {
    width: MODEL_SIZE,
    height: MODEL_SIZE,
    colorType: RGBA_8888,
    alphaType: PREMUL,
  }) as Uint8Array | null;
  for (const item of [result, shader, half, image]) item.dispose();
  return pixels;
}

/** Draws corner brackets round each obstacle, red when it is close. */
export function drawMarks(Sk: SkApi, canvas: SkCanvas, marks: number[][], width: number, height: number): void {
  'worklet';
  const unit = height / 720;
  for (const [x0, y0, x1, y1, close] of marks) {
    const pad = 4 * unit;
    const l = x0 * width - pad;
    const t = y0 * height - pad;
    const r = x1 * width + pad;
    const b = y1 * height + pad;
    const arm = Math.max(8 * unit, Math.min(r - l, b - t) * 0.28);
    const lines = [
      [l, t, l + arm, t], [l, t, l, t + arm], [r, t, r - arm, t], [r, t, r, t + arm],
      [l, b, l + arm, b], [l, b, l, b - arm], [r, b, r - arm, b], [r, b, r, b - arm],
    ];
    // A dark line underneath keeps the brackets visible against bright fog.
    for (const under of [true, false]) {
      const paint = Sk.Paint();
      paint.setStyle(1);
      paint.setStrokeCap(1);
      paint.setAntiAlias(true);
      paint.setStrokeWidth((under ? 9 : 5) * unit);
      paint.setColor(under ? Float32Array.of(0, 0, 0, 0.55) : close ? Float32Array.of(1, 0.27, 0.2, 1) : Float32Array.of(1, 0.78, 0.36, 1));
      for (const [ax, ay, bx, by] of lines) canvas.drawLine(ax, ay, bx, by, paint);
      paint.dispose();
    }
  }
}

/**
 * Processes one frame and draws the result.
 *
 * @param canvas draws in upright pixels, `width` by `height`
 * @param src the frame, already mapped to those same upright pixels
 * @param thread identifies the current thread, see getSurfaces
 * @param look asks for a copy of part of the cleaned picture, for the obstacle model
 */
export function processFrame(
  Sk: SkApi,
  fx: Effects,
  state: PipelineState,
  canvas: SkCanvas,
  src: SkShader,
  width: number,
  height: number,
  thread: number,
  settings: Settings,
  look?: Look,
): Stats {
  'worklet';
  const w = SMALL_W;
  const h = Math.round((SMALL_W * height) / width / 4) * 4;
  const s = getSurfaces(Sk, state, thread, w, h);
  const laneTop = Math.round(h * 0.52);
  const airlight: RGB = state.airlight ?? [0.8, 0.8, 0.8];

  const small = runPass(Sk, s.small, fx.downsample, [width / w, height / h], [src]);
  const smallShader = sampler(small);
  const dark = runPass(Sk, s.dark, fx.dark, airlight, [smallShader]);
  const darkShader = sampler(dark);
  const smooth = runPass(Sk, s.smooth, fx.smooth, [], [darkShader, smallShader]);
  const smoothShader = sampler(smooth);
  const analysis = runPass(Sk, s.analysis, fx.analysis, [w, h, laneTop], [smallShader, smoothShader]);

  const px = analysis.readPixels(0, 0, {
    width: w,
    height: h,
    colorType: RGBA_8888,
    alphaType: PREMUL,
  }) as Uint8Array | null;

  if (px) {
    const scene = readScene(px, w, w / 4, h / 4);
    if (state.airlight) {
      // Follow slowly so the picture does not pulse.
      const k = 0.08;
      for (let i = 0; i < 3; i++) state.airlight[i] += (scene.airlight[i] - state.airlight[i]) * k;
      state.fog += (scene.fog - state.fog) * k;
      state.brightness += (scene.brightness - state.brightness) * k;
    } else {
      state.airlight = scene.airlight;
      state.fog = scene.fog;
      state.brightness = scene.brightness;
    }
  }
  const tooDark = state.brightness < TOO_DARK;
  const seek = px !== null && settings.lanes && !tooDark;
  const found = seek ? detectLanes(px, w, h, laneTop) : { left: null, right: null };
  if (found.left || !seek || !confirmTrack(state.left, px, w, h, laneTop)) updateTrack(state.left, found.left, h);
  if (found.right || !seek || !confirmTrack(state.right, px, w, h, laneTop)) updateTrack(state.right, found.right, h);

  // Amplifying a dark, noisy picture invents detail, so ease off at night. In clear
  // air there is nothing to remove, so ease off there too.
  const lightScale = Math.max(0, Math.min(1, (state.brightness - 0.06) / 0.14));
  const fogScale = Math.max(0, Math.min(1, (state.fog - 0.12) / 0.25));
  const strength = settings.strength * lightScale * fogScale;
  const a = state.airlight ?? airlight;
  const paint = Sk.Paint();
  const shader = fx.dehaze.makeShaderWithChildren(
    [w / 2 / width, h / 2 / height, a[0], a[1], a[2], strength, 1 + 0.5 * state.fog, (settings.split ?? 0) * width],
    [src, smoothShader],
  );
  paint.setShader(shader);
  canvas.drawRect({ x: 0, y: 0, width, height }, paint);
  if (look) look.pixels = copyRegion(Sk, s, paint, look.region, width, height);

  let left = settings.lanes && isShown(state.left);
  let right = settings.lanes && isShown(state.right);
  if (left && right && linesCross(state.left, state.right, h)) {
    // Both cannot be right, and there is no telling which is wrong.
    left = false;
    right = false;
  }
  if (left || right) {
    const k = width / w;
    const pack = (track: LaneTrack, on: boolean) =>
      on && track.line ? [track.line.a * k, track.line.b, track.line.top * k, 1] : [0, 0, 0, 0];
    const overlay = fx.overlay.makeShader([width, height, ...pack(state.left, left), ...pack(state.right, right)]);
    const ink = Sk.Paint();
    ink.setShader(overlay);
    canvas.drawRect({ x: 0, y: 0, width, height }, ink);
    ink.dispose();
    overlay.dispose();
  }

  for (const item of [paint, shader, smoothShader, darkShader, smallShader, analysis, smooth, dark, small]) {
    item.dispose();
  }
  return { fog: fogLevel(state.fog), tooDark, left, right };
}
