import assert from 'node:assert/strict';
import test from 'node:test';
import { load, play } from './harness';

test('says it is too dark, and stays quiet, at night', async () => {
  const { Sk, fx } = await load();
  const { stats } = play(Sk, fx, { beta: 0.05, light: 0.1 }, { strength: 0.92, lanes: true });
  assert.equal(stats.tooDark, true);
  assert.deepEqual([stats.left, stats.right], [false, false]);
});
