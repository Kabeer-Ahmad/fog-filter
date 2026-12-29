import assert from 'node:assert/strict';
import test from 'node:test';
import { confirmTrack, linesCross, HITS_TO_SHOW, isShown, MAX_HELD, MISSES_TO_HIDE, updateTrack, type LaneTrack } from '../src/vision/analysis';
import { uprightTransform } from '../src/vision/orientation';

const line = (a = 50) => ({ a, b: 1.4, top: 100, bottom: 180 });

test('a line shows only after repeated agreement and hides soon after it is lost', () => {
  const t: LaneTrack = { line: null, hits: 0, misses: 0, held: 0 };
  for (let i = 1; i < HITS_TO_SHOW; i++) {
    updateTrack(t, line(), 180);
    assert.equal(isShown(t), false);
  }
  updateTrack(t, line(), 180);
  assert.equal(isShown(t), true);
  for (let i = 0; i < MISSES_TO_HIDE; i++) updateTrack(t, null, 180);
  assert.equal(isShown(t), false);
});

test('a sudden jump must prove itself again before it is shown', () => {
  const t: LaneTrack = { line: null, hits: 0, misses: 0, held: 0 };
  for (let i = 0; i < 10; i++) updateTrack(t, line(), 180);
  for (let i = 0; i < MISSES_TO_HIDE; i++) updateTrack(t, line(120), 180);
  assert.equal(isShown(t), false);
});

test('sparse paint keeps a known line for a limited time, and never starts one', () => {
  const px = new Uint8Array(320 * 180 * 4);
  for (let y = 96; y < 116; y++) px[(y * 320 + Math.round(50 + 1.4 * y)) * 4] = 200;
  const none: LaneTrack = { line: null, hits: 0, misses: 0, held: 0 };
  assert.equal(confirmTrack(none, px, 320, 180, 94), false);
  const elsewhere: LaneTrack = { line: line(90), hits: 9, misses: 0, held: 0 };
  assert.equal(confirmTrack(elsewhere, px, 320, 180, 94), false);
  const known: LaneTrack = { line: line(), hits: 9, misses: 0, held: 0 };
  for (let i = 0; i < MAX_HELD; i++) assert.equal(confirmTrack(known, px, 320, 180, 94), true);
  assert.equal(confirmTrack(known, px, 320, 180, 94), false);
});

test('lines that cross on the road are recognised as false', () => {
  const track = (a: number, b: number): LaneTrack => ({ line: { ...line(), a, b }, hits: 9, misses: 0, held: 0 });
  assert.equal(linesCross(track(268, -1.38), track(50.5, 1.385), 180), false);
  assert.equal(linesCross(track(330, -1.2), track(-10, 1.2), 180), true);
});

test('camera buffers are turned upright, and back again', () => {
  const at = (m: number[], x: number, y: number) => [m[0] * x + m[1] * y + m[2], m[3] * x + m[4] * y + m[5]];
  // 'right' means the pixels are rotated 90 degrees clockwise, so the frame's
  // top-right corner is the scene's top-left corner.
  const right = uprightTransform(200, 100, 'right', false);
  assert.deepEqual([right.width, right.height], [100, 200]);
  assert.deepEqual(at(right.toUpright, 200, 0), [0, 0]);
  assert.deepEqual(at(uprightTransform(200, 100, 'down', false).toUpright, 200, 100), [0, 0]);
  for (const o of ['up', 'down', 'left', 'right'] as const)
    for (const mirrored of [false, true]) {
      const t = uprightTransform(200, 100, o, mirrored);
      const [x, y] = at(t.toUpright, 30, 70);
      assert.ok(x >= 0 && x <= t.width && y >= 0 && y <= t.height);
      const back = at(t.toFrame, x, y);
      assert.ok(Math.abs(back[0] - 30) < 1e-9 && Math.abs(back[1] - 70) < 1e-9, `${o} ${mirrored}`);
    }
});
