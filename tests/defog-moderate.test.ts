import assert from 'node:assert/strict';
import test from 'node:test';
import { load, play, W, H } from './harness';

function mean(px: Uint8Array, x0: number, y0: number, x1: number, y1: number) {
  let sum = 0;
  let n = 0;
  for (let y = Math.round(y0 * H); y < y1 * H; y++)
    for (let x = Math.round(x0 * W); x < x1 * W; x++) {
      const i = (y * W + x) * 4;
      sum += (px[i] + px[i + 1] + px[i + 2]) / 3;
      n++;
    }
  return sum / n;
}
const car = (p: Uint8Array) => mean(p, 0.49, 0.45, 0.51, 0.46);
const sky = (p: Uint8Array) => mean(p, 0.34, 0.03, 0.46, 0.15);

test('makes the car ahead stand out more, without a glaring sky (moderate fog)', async () => {
  const { Sk, fx } = await load();
  for (const [beta, factor] of [[0.05, 1.8]]) {
    const { input, output } = play(Sk, fx, { beta }, { strength: 0.92, lanes: false }, 3);
    const before = sky(input) - car(input);
    const after = sky(output) - car(output);
    assert.ok(after > before * factor, `beta ${beta}: contrast ${before.toFixed(1)} -> ${after.toFixed(1)}`);
    assert.ok(sky(output) < sky(input) + 12, `beta ${beta}: sky ${sky(input)} -> ${sky(output)}`);
  }
});
