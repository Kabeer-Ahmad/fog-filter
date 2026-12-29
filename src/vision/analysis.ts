/**
 * CPU half of the pipeline. Pure functions over a small RGBA buffer produced by the
 * ANALYSIS shader. They run inside the camera worklet on every frame, so they avoid
 * allocation and per-pixel work wherever they can.
 */

export type RGB = [number, number, number];

export type FogLevel = 'clear' | 'light' | 'moderate' | 'dense';

/** A straight line in analysis-image pixels: x = a + b * y, valid from top to bottom. */
export interface LaneLine {
  a: number;
  b: number;
  top: number;
  bottom: number;
}

export interface LaneTrack {
  line: LaneLine | null;
  hits: number;
  misses: number;
  /** Frames in a row kept alive by lighter evidence, see confirmTrack. */
  held: number;
}

export interface SceneReading {
  airlight: RGB;
  /** 0 = nothing lifted by fog, 1 = even the darkest things look like fog. */
  fog: number;
  /** Mean brightness, 0 to 1. */
  brightness: number;
}

/** Consecutive agreeing detections needed before a line is ever shown. */
export const HITS_TO_SHOW = 4;
/** Consecutive missed detections before a shown line is removed. */
export const MISSES_TO_HIDE = 5;
/** About one dash and gap at town speed, at 30 frames a second. */
export const MAX_HELD = 24;
/** Rows of paint that must sit on a known line to confirm it. */
const CONFIRM_ROWS = 8;
export const TOO_DARK = 0.14;

export function readScene(px: Uint8Array, stride: number, w: number, h: number): SceneReading {
  'worklet';
  // Fog colour: average of the pixels whose darkest channel is in the 90th to 98th
  // percentile of the upper scene. Skipping the very top avoids headlights.
  const hist = new Array(256).fill(0);
  const rows = Math.floor(h * 0.7);
  let bright = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * stride + x) * 4;
      const r = px[i];
      const g = px[i + 1];
      const b = px[i + 2];
      bright += r * 0.299 + g * 0.587 + b * 0.114;
      if (y < rows) hist[Math.min(r, g, b)]++;
    }
  }
  const total = rows * w;
  let seen = 0;
  let lo = -1;
  let hi = 255;
  for (let v = 0; v < 256; v++) {
    seen += hist[v];
    if (lo < 0 && seen >= total * 0.9) lo = v;
    if (seen >= total * 0.98) {
      hi = v;
      break;
    }
  }
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * stride + x) * 4;
      const m = Math.min(px[i], px[i + 1], px[i + 2]);
      if (m >= lo && m <= hi) {
        r += px[i];
        g += px[i + 1];
        b += px[i + 2];
        n++;
      }
    }
  }
  const airlight: RGB = [
    Math.max(r / n / 255, 0.08),
    Math.max(g / n / 255, 0.08),
    Math.max(b / n / 255, 0.08),
  ];

  // Fog density: in clear air something in the middle of the view is always nearly
  // black. Fog lifts even those pixels towards its own colour.
  const band = new Array(64).fill(0);
  const from = Math.floor(h * 0.38);
  const to = Math.floor(h * 0.62);
  for (let y = from; y < to; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * stride + x) * 4;
      const d = Math.min(
        px[i] / airlight[0],
        px[i + 1] / airlight[1],
        px[i + 2] / airlight[2],
      );
      band[Math.max(0, Math.min(63, Math.floor((d / 255) * 63)))]++;
    }
  }
  const target = (to - from) * w * 0.05;
  let acc = 0;
  let fog = 0;
  for (let v = 0; v < 64; v++) {
    acc += band[v];
    if (acc >= target) {
      fog = v / 63;
      break;
    }
  }
  return { airlight, fog, brightness: bright / (w * h) / 255 };
}

export function fogLevel(fog: number): FogLevel {
  'worklet';
  if (fog < 0.3) return 'clear';
  if (fog < 0.45) return 'light';
  if (fog < 0.65) return 'moderate';
  return 'dense';
}

const ROW_STEP = 2;
const PEAKS_PER_ROW = 6;
/** Minimum line response, 0 to 255. */
const MIN_RESPONSE = 26;

/**
 * Finds the best line on one side of the car, or null. Votes over (x at mid-height,
 * x at the bottom), then refines with least squares and applies strict checks.
 */
function fitSide(
  ys: number[],
  xs: number[],
  w: number,
  h: number,
  top: number,
  side: -1 | 1,
): LaneLine | null {
  'worklet';
  const farY = h * 0.5;
  const span = h - farY;
  const farBins = 21;
  const nearBins = 60;
  const farMin = w * 0.25;
  const farStep = (w * 0.5) / (farBins - 1);
  // Distance of the line's foot from the centre, going outwards on this side.
  const nearMin = w * 0.06;
  const nearStep = (w * 1.1) / nearBins;
  const votes = new Array(farBins * nearBins).fill(0);
  let best = 0;
  let bestIndex = -1;
  for (let k = 0; k < ys.length; k++) {
    const f = (ys[k] - farY) / span;
    if (f < 0.08) continue;
    for (let i = 0; i < farBins; i++) {
      const farX = farMin + i * farStep;
      const nearX = farX + (xs[k] - farX) / f;
      const out = side * (nearX - w / 2) - nearMin;
      // The line must open outwards towards the driver.
      if (out < 0 || side * (nearX - farX) < w * 0.08) continue;
      const j = Math.floor(out / nearStep);
      if (j >= nearBins) continue;
      const v = ++votes[i * nearBins + j];
      if (v > best) {
        best = v;
        bestIndex = i * nearBins + j;
      }
    }
  }
  if (bestIndex < 0) return null;
  const farX = farMin + Math.floor(bestIndex / nearBins) * farStep;
  const nearX = w / 2 + side * (nearMin + ((bestIndex % nearBins) + 0.5) * nearStep);
  let b = (nearX - farX) / span;
  let a = farX - b * farY;

  let rows = 0;
  let first = h;
  let last = 0;
  let error = 0;
  for (let pass = 0; pass < 3; pass++) {
    const tol = pass === 0 ? 7 : pass === 1 ? 4 : 2.5;
    let n = 0;
    let sy = 0;
    let sx = 0;
    let syy = 0;
    let sxy = 0;
    let prevRow = -1;
    rows = 0;
    first = h;
    last = 0;
    error = 0;
    for (let k = 0; k < ys.length; k++) {
      const e = Math.abs(xs[k] - (a + b * ys[k]));
      if (e > tol) continue;
      const y = ys[k];
      n++;
      sy += y;
      sx += xs[k];
      syy += y * y;
      sxy += xs[k] * y;
      error += e;
      if (y !== prevRow) rows++;
      prevRow = y;
      if (y < first) first = y;
      if (y > last) last = y;
    }
    const det = n * syy - sy * sy;
    if (n < 6 || det < 1) return null;
    b = (n * sxy - sx * sy) / det;
    a = (sx - b * sy) / n;
    error /= n;
  }
  // The line must be supported by enough rows, over enough distance, tightly.
  const covered = (last - first) / ROW_STEP + 1;
  if (rows < 11 || last - first < (h - top) * 0.3) return null;
  if (rows / covered < 0.38 || error > 1.3) return null;
  if (side * b < 0.15) return null;
  return { a, b, top: first, bottom: h };
}

export function detectLanes(
  px: Uint8Array,
  w: number,
  h: number,
  laneTop: number,
): { left: LaneLine | null; right: LaneLine | null } {
  'worklet';
  const ys: number[] = [];
  const xs: number[] = [];
  for (let y = laneTop + 2; y < h - 1; y += ROW_STEP) {
    let found = 0;
    const row = y * w * 4;
    const start = ys.length;
    for (let x = 4; x < w - 4; x++) {
      const v = px[row + x * 4];
      if (v < MIN_RESPONSE) continue;
      // Follow the run of responding pixels and keep its weighted centre.
      let sum = 0;
      let mass = 0;
      while (x < w - 4) {
        const q = px[row + x * 4];
        if (q < MIN_RESPONSE) break;
        sum += q * x;
        mass += q;
        x++;
      }
      ys.push(y);
      xs.push(sum / mass);
      found++;
    }
    // A row full of candidates is texture or noise, not paint.
    if (found > PEAKS_PER_ROW) {
      ys.length = start;
      xs.length = start;
    }
  }
  if (ys.length < 6) return { left: null, right: null };
  let left = fitSide(ys, xs, w, h, laneTop, -1);
  let right = fitSide(ys, xs, w, h, laneTop, 1);
  if (left && right) {
    // Two real lane edges meet near the horizon, not inside the visible road.
    const meetY = (right.a - left.a) / (left.b - right.b);
    if (meetY > h * 0.68 || meetY < h * 0.1) {
      left = null;
      right = null;
    }
  }
  return { left, right };
}

/**
 * Dashed lines leave gaps, so some frames hold too little paint to find a line from
 * nothing. This checks whether what is there still sits on a line already being
 * tracked. It can keep a line for a while, never create or move one.
 */
export function confirmTrack(track: LaneTrack, px: Uint8Array, w: number, h: number, laneTop: number): boolean {
  'worklet';
  if (!track.line || track.held >= MAX_HELD) return false;
  let rows = 0;
  for (let y = laneTop + 2; y < h - 1; y += ROW_STEP) {
    const x = Math.round(track.line.a + track.line.b * y);
    if (x < 2 || x > w - 3) continue;
    for (let d = -2; d <= 2; d++) {
      if (px[(y * w + x + d) * 4] >= MIN_RESPONSE) {
        rows++;
        break;
      }
    }
  }
  if (rows < CONFIRM_ROWS) return false;
  track.hits++;
  track.held++;
  track.misses = 0;
  return true;
}

/** Lane edges meet near the horizon. If they meet on the road, one is false. */
export function linesCross(left: LaneTrack, right: LaneTrack, h: number): boolean {
  'worklet';
  if (!left.line || !right.line) return false;
  const y = (right.line.a - left.line.a) / (left.line.b - right.line.b);
  return y > h * 0.68;
}

/** Smooths one lane line over time. Shows late, hides early, never guesses. */
export function updateTrack(track: LaneTrack, found: LaneLine | null, h: number): void {
  'worklet';
  if (found && track.line) {
    const old = track.line;
    const jump = Math.max(
      Math.abs(found.a + found.b * h - (old.a + old.b * h)),
      Math.abs(found.a + found.b * h * 0.6 - (old.a + old.b * h * 0.6)),
    );
    if (jump > 22) {
      // Disagrees with what we were tracking: count as a miss, then start again.
      track.misses++;
      if (track.misses >= MISSES_TO_HIDE) {
        track.line = found;
        track.hits = 1;
        track.misses = 0;
        track.held = 0;
      }
      return;
    }
    const k = 0.35;
    old.a += (found.a - old.a) * k;
    old.b += (found.b - old.b) * k;
    old.top += (found.top - old.top) * k;
    track.hits++;
    track.misses = 0;
    track.held = 0;
  } else if (found) {
    track.line = { a: found.a, b: found.b, top: found.top, bottom: found.bottom };
    track.hits = 1;
    track.misses = 0;
    track.held = 0;
  } else {
    track.misses++;
    if (track.misses >= MISSES_TO_HIDE) {
      track.line = null;
      track.hits = 0;
    }
  }
}

export function isShown(track: LaneTrack): boolean {
  'worklet';
  return track.line !== null && track.hits >= HITS_TO_SHOW;
}
