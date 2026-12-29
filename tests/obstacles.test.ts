import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  ANCHOR_COUNT,
  decode,
  isClose,
  KEEP_MS,
  regionFor,
  shown,
  updateObstacles,
  type Detection,
  type Obstacle,
} from '../src/vision/obstacles';

const W = 1280;
const H = 720;
const car = (x0: number, y0: number, x1: number, y1: number): Detection => ({ x0, y0, x1, y1, kind: 'vehicle', score: 0.7 });

/** Model output with one strong square detection in the middle of cell (20, 20). */
function output(cls: number, score: number) {
  const scores = new Float32Array(ANCHOR_COUNT * 90);
  const boxes = new Float32Array(ANCHOR_COUNT * 4);
  scores[(20 * 40 + 20) * 9 * 90 + cls] = score;
  return { scores, boxes };
}

test('a box lands in the right place in the whole view and in the enlarged view', () => {
  const { scores, boxes } = output(2, 0.8);
  // The first anchor of that cell is centred on 164 and 24 pixels wide.
  for (const pass of [0, 1]) {
    const region = regionFor(pass, W, H);
    const [d] = decode(scores, boxes, region, W, H);
    const k = region.size / 320;
    assert.equal(d.kind, 'vehicle');
    assert.ok(Math.abs(d.x0 * W - (region.x + 152 * k)) < 0.01);
    assert.ok(Math.abs(d.y1 * H - (region.y + 176 * k)) < 0.01);
  }
});

test('weak results and things that are not road obstacles are ignored', () => {
  for (const [cls, score] of [[2, 0.3], [71, 0.9]]) {
    const { scores, boxes } = output(cls, score);
    assert.deepEqual(decode(scores, boxes, regionFor(0, W, H), W, H), []);
  }
});

test('an obstacle needs two sightings, follows movement, then expires', () => {
  let list: Obstacle[] = updateObstacles([], [car(0.4, 0.4, 0.5, 0.5)], 0);
  assert.equal(shown(list).length, 0);
  list = updateObstacles(list, [car(0.41, 0.4, 0.51, 0.5)], 150);
  assert.equal(shown(list).length, 1);
  assert.ok(list[0].x0 > 0.4);
  assert.equal(shown(updateObstacles(list, [], 300)).length, 1);
  assert.equal(updateObstacles(list, [], 150 + KEEP_MS).length, 0);
});

test('an obstacle only every second look can see stays shown, even at a slow pace', () => {
  let list: Obstacle[] = [];
  for (let look = 0; look < 12; look++) {
    list = updateObstacles(list, look % 2 === 0 ? [car(0.4, 0.4, 0.5, 0.5)] : [], look * 500);
    if (look >= 2) assert.equal(shown(list).length, 1, `look ${look}`);
  }
});

test('an obstacle that has gone is dropped after four quick looks', () => {
  let list = updateObstacles(updateObstacles([], [car(0.4, 0.4, 0.5, 0.5)], 0), [car(0.4, 0.4, 0.5, 0.5)], 50);
  for (let i = 1; i <= 4; i++) list = updateObstacles(list, [], 50 + i * 50);
  assert.equal(list.length, 0);
});

test('two flukes in different places do not make an obstacle', () => {
  const list = updateObstacles(updateObstacles([], [car(0.1, 0.4, 0.2, 0.5)], 0), [car(0.7, 0.4, 0.8, 0.5)], 150);
  assert.equal(shown(list).length, 0);
});

test('only large things in the middle of the road count as close', () => {
  assert.equal(isClose(car(0.38, 0.4, 0.62, 0.75)), true);
  assert.equal(isClose(car(0.48, 0.45, 0.52, 0.5)), false);
  assert.equal(isClose(car(0.0, 0.4, 0.3, 0.8)), false);
  assert.equal(isClose({ ...car(0.45, 0.35, 0.55, 0.8), kind: 'person' }), true);
});
