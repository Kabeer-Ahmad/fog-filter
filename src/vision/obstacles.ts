/**
 * Turns the raw output of EfficientDet-Lite0 into obstacles on the road.
 * All boxes are fractions of the frame, from 0 to 1.
 */
export type ObstacleKind = 'vehicle' | 'bike' | 'person' | 'animal';

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Detection extends Box {
  kind: ObstacleKind;
  score: number;
}

export interface Obstacle extends Detection {
  sightings: number;
  /** Looks in a row that did not find it. */
  missed: number;
  seenAt: number;
}

/** A square part of the frame, in frame pixels. */
export interface Region {
  x: number;
  y: number;
  size: number;
}

/** Width and height of the picture the model takes. */
export const MODEL_SIZE = 320;
export const ANCHOR_COUNT = 19206;
const CLASS_COUNT = 90;
const MIN_SCORE = 0.45;
const SIGHTINGS_TO_SHOW = 2;
/**
 * Looks alternate between two views and often only one can see an obstacle, so it
 * takes two full rounds without a sighting to drop it.
 */
const MISSES_TO_DROP = 4;
/** Whatever the pace, nothing older than this many milliseconds is kept or drawn. */
export const KEEP_MS = 1200;

// Kinds only: the model often mixes up cars, vans and buses in poor light.
const KIND_OF_CLASS: [number, ObstacleKind][] = [
  [0, 'person'],
  [1, 'bike'],
  [2, 'vehicle'],
  [3, 'bike'],
  [5, 'vehicle'],
  [6, 'vehicle'],
  [7, 'vehicle'],
  [16, 'animal'],
  [17, 'animal'],
  [18, 'animal'],
  [19, 'animal'],
  [20, 'animal'],
  [21, 'animal'],
  [22, 'animal'],
];

/**
 * The model sees 320 pixels across, so a distant car nearly vanishes. Passes take
 * turns between the whole frame and an enlarged view of the road ahead.
 */
export function regionFor(pass: number, width: number, height: number): Region {
  'worklet';
  if (pass % 2 === 0) return { x: 0, y: 0, size: Math.max(width, height) };
  const size = Math.round(Math.min(width * 0.45, height));
  return { x: Math.round((width - size) / 2), y: Math.max(0, Math.round(height * 0.45 - size / 2)), size };
}

/** Anchor order: level, row, column, octave, shape. */
function anchorAt(index: number): { cx: number; cy: number; w: number; h: number } {
  let i = index;
  for (const cells of [40, 20, 10, 5, 3]) {
    const count = cells * cells * 9;
    if (i >= count) {
      i -= count;
      continue;
    }
    const stride = MODEL_SIZE / cells;
    const cell = Math.floor(i / 9);
    const base = 3 * stride * 2 ** (Math.floor((i % 9) / 3) / 3);
    const root = Math.sqrt([1, 2, 0.5][i % 3]);
    return {
      cx: ((cell % cells) + 0.5) * stride,
      cy: (Math.floor(cell / cells) + 0.5) * stride,
      w: base * root,
      h: base / root,
    };
  }
  throw new Error(`No anchor ${index}`);
}

export function overlap(a: Box, b: Box): number {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  if (w <= 0 || h <= 0) return 0;
  const area = (r: Box) => (r.x1 - r.x0) * (r.y1 - r.y0);
  return (w * h) / (area(a) + area(b) - w * h);
}

export function decode(
  scores: Float32Array,
  boxes: Float32Array,
  region: Region,
  width: number,
  height: number,
): Detection[] {
  const found: Detection[] = [];
  const whole = region.size >= width;
  for (let i = 0; i < ANCHOR_COUNT; i++) {
    let score = MIN_SCORE;
    let kind: ObstacleKind | null = null;
    for (let k = 0; k < KIND_OF_CLASS.length; k++) {
      const s = scores[i * CLASS_COUNT + KIND_OF_CLASS[k][0]];
      if (s >= score) {
        score = s;
        kind = KIND_OF_CLASS[k][1];
      }
    }
    if (!kind) continue;
    const a = anchorAt(i);
    const cy = boxes[i * 4] * a.h + a.cy;
    const cx = boxes[i * 4 + 1] * a.w + a.cx;
    const h = Math.exp(boxes[i * 4 + 2]) * a.h;
    const w = Math.exp(boxes[i * 4 + 3]) * a.w;
    // The enlarged view cuts through nearby things. The whole view has those.
    const edge = 3;
    if (!whole && (cx - w / 2 < edge || cx + w / 2 > MODEL_SIZE - edge || cy + h / 2 > MODEL_SIZE - edge)) continue;
    const k = region.size / MODEL_SIZE;
    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    const box = {
      x0: clamp((region.x + (cx - w / 2) * k) / width),
      y0: clamp((region.y + (cy - h / 2) * k) / height),
      x1: clamp((region.x + (cx + w / 2) * k) / width),
      y1: clamp((region.y + (cy + h / 2) * k) / height),
    };
    if (box.x1 <= box.x0 || box.y1 <= box.y0) continue;
    found.push({ ...box, kind, score });
  }
  found.sort((p, q) => q.score - p.score);
  const kept: Detection[] = [];
  for (const d of found) {
    if (kept.every((o) => o.kind !== d.kind || overlap(o, d) < 0.45)) kept.push(d);
  }
  return kept;
}

/** Matches new detections to known obstacles. Returns a new list. */
export function updateObstacles(known: Obstacle[], seen: Detection[], now: number): Obstacle[] {
  const next = known.filter((o) => now - o.seenAt < KEEP_MS).map((o) => ({ ...o, missed: o.missed + 1 }));
  const taken = new Set<Obstacle>();
  for (const d of seen) {
    let best: Obstacle | null = null;
    let bestOverlap = 0.25;
    for (const o of next) {
      const v = overlap(o, d);
      if (o.kind === d.kind && !taken.has(o) && v > bestOverlap) {
        best = o;
        bestOverlap = v;
      }
    }
    if (!best) {
      best = { ...d, sightings: 0, missed: 0, seenAt: now };
      next.push(best);
    }
    taken.add(best);
    const k = best.sightings === 0 ? 1 : 0.65;
    best.x0 += (d.x0 - best.x0) * k;
    best.y0 += (d.y0 - best.y0) * k;
    best.x1 += (d.x1 - best.x1) * k;
    best.y1 += (d.y1 - best.y1) * k;
    best.score = d.score;
    best.sightings++;
    best.missed = 0;
    best.seenAt = now;
  }
  return next.filter((o) => o.missed < MISSES_TO_DROP);
}

/** One sighting can be a fluke, so it takes two to show an obstacle. */
export function shown(obstacles: Obstacle[]): Obstacle[] {
  return obstacles.filter((o) => o.sightings >= SIGHTINGS_TO_SHOW);
}

/**
 * Big in the picture and in the middle of the road. This is a judgement about the
 * picture, not a measured distance, so never show it as one.
 */
export function isClose(o: Obstacle | Detection): boolean {
  const middle = o.x0 < 0.6 && o.x1 > 0.4;
  const large = o.kind === 'vehicle' ? o.x1 - o.x0 > 0.16 : o.y1 - o.y0 > 0.28;
  return middle && large && o.y1 > 0.58;
}
