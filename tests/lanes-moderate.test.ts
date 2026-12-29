import assert from 'node:assert/strict';
import test from 'node:test';
import { load, play } from './harness';

// The simulated lines sit 1.8 m either side of a camera 1.3 m up.
const TRUE_SLOPE = 1.8 / 1.3;

test('finds both lane lines in the right place, in moderate fog', async () => {
  const { Sk, fx } = await load();
  for (const beta of [0.05]) {
    const { stats, state } = play(Sk, fx, { beta }, { strength: 0.92, lanes: true });
    assert.ok(stats.left && stats.right, `both lines shown at beta ${beta}`);
    assert.ok(Math.abs(state.left.line!.b + TRUE_SLOPE) < 0.06, `left slope at ${beta}`);
    assert.ok(Math.abs(state.right.line!.b - TRUE_SLOPE) < 0.06, `right slope at ${beta}`);
  }
});
