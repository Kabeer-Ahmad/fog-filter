import assert from 'node:assert/strict';
import test from 'node:test';
import { load, play } from './harness';

test('draws no lines when the road has none (noise)', async () => {
  const { Sk, fx } = await load();
  for (const scene of [{ beta: 0.05, noise: 0.12 }]) {
    const { stats } = play(Sk, fx, { ...scene, lanes: false }, { strength: 0.92, lanes: true });
    assert.deepEqual([stats.left, stats.right], [false, false], JSON.stringify(scene));
  }
});

