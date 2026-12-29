import type { SkRuntimeEffect, SkShader } from '@shopify/react-native-skia';

import type { SkApi } from './pipeline';
import { DEMO_ROAD } from './shaders';

const SIZE = 128;
const REPEAT = 1;
const LINEAR = 1;

export interface DemoRoad {
  effect: SkRuntimeEffect;
  grit: SkShader;
}

/**
 * Prepares the simulated road. Its texture noise is baked once into a small tiling
 * image: computing it in the shader made the first launch stall while it compiled.
 */
export function createDemoRoad(Sk: SkApi): DemoRoad {
  const effect = Sk.RuntimeEffect.Make(DEMO_ROAD);
  if (!effect) throw new Error('Demo shader failed to compile');
  const bytes = new Uint8Array(SIZE * SIZE * 4);
  let seed = 12345;
  for (let i = 0; i < bytes.length; i += 4) {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    const v = (seed >> 16) & 0xff;
    bytes[i] = bytes[i + 1] = bytes[i + 2] = v;
    bytes[i + 3] = 255;
  }
  const image = Sk.Image.MakeImage(
    { width: SIZE, height: SIZE, colorType: 4, alphaType: 1 },
    Sk.Data.fromBytes(bytes),
    SIZE * 4,
  );
  if (!image) throw new Error('Could not create the demo texture');
  return { effect, grit: image.makeShaderOptions(REPEAT, REPEAT, LINEAR, 0) };
}
