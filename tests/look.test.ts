import assert from 'node:assert/strict';
import { test } from 'node:test';

import { regionFor } from '../src/vision/obstacles';
import { createState, processFrame, type Look } from '../src/vision/pipeline';
import { H, load, renderRoad, W } from './harness';

test('the obstacle model gets the right part of the picture', async () => {
  const { Sk, fx } = await load();
  const frame = renderRoad(Sk, { beta: 0.03 }, 2)!;
  const src = frame.makeShaderOptions(0, 0, 1, 0);
  const out = Sk.Surface.Make(W, H)!;
  const state = createState();
  for (const pass of [0, 1]) {
    const look: Look = { region: regionFor(pass, W, H), pixels: null };
    processFrame(Sk, fx, state, out.getCanvas(), src, W, H, 0, { strength: 0, lanes: false }, look);
    const original = frame.readPixels(0, 0, { width: W, height: H, colorType: 4, alphaType: 2 }) as Uint8Array;
    const px = look.pixels!;
    assert.equal(px.length, 320 * 320 * 4);
    const k = look.region.size / 320;
    let error = 0;
    let n = 0;
    for (let y = 2; y < 318; y += 7) {
      for (let x = 2; x < 318; x += 7) {
        const fx0 = Math.floor(look.region.x + (x + 0.5) * k);
        const fy0 = Math.floor(look.region.y + (y + 0.5) * k);
        const at = (y * 320 + x) * 4;
        if (fy0 > H + 4) assert.equal(px[at] + px[at + 1] + px[at + 2], 0, 'below the frame is black');
        if (fy0 >= H - 4) continue;
        error += Math.abs(px[at + 1] - original[(fy0 * W + fx0) * 4 + 1]);
        n++;
      }
    }
    assert.ok(error / n < 8, `mean difference ${error / n}`);
  }
});
