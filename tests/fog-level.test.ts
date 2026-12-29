import assert from 'node:assert/strict';
import test from 'node:test';
import { load, play } from './harness';

test('rates denser fog as denser, and leaves clear air and strength 0 alone', async () => {
  const { Sk, fx } = await load();
  const on = { strength: 0.92, lanes: false };
  const levels = [0.002, 0.02, 0.05, 0.09].map((beta) => play(Sk, fx, { beta }, on, 1).stats.fog);
  assert.deepEqual(levels, ['clear', 'light', 'moderate', 'dense']);
  const off = play(Sk, fx, { beta: 0.05 }, { strength: 0, lanes: false }, 1);
  for (let i = 0; i < off.input.length; i += 997)
    assert.ok(Math.abs(off.input[i] - off.output[i]) <= 2);
});
