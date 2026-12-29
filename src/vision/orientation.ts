/** Row-major 3x3 matrix. */
export type Mat3 = number[];

export interface UprightTransform {
  width: number;
  height: number;
  /** Maps frame pixels to upright pixels. */
  toUpright: Mat3;
  /** Maps upright pixels back to frame pixels. */
  toFrame: Mat3;
}

/** Works out how to turn a raw camera buffer the right way up. */
export function uprightTransform(
  frameW: number,
  frameH: number,
  orientation: 'up' | 'down' | 'left' | 'right',
  mirrored: boolean,
): UprightTransform {
  'worklet';
  // How far the pixels are rotated clockwise, as quarter turns.
  const turns = orientation === 'right' ? 1 : orientation === 'down' ? 2 : orientation === 'left' ? 3 : 0;
  const cos = turns === 0 ? 1 : turns === 2 ? -1 : 0;
  const sin = turns === 1 ? -1 : turns === 3 ? 1 : 0;
  const sideways = turns === 1 || turns === 3;
  const width = sideways ? frameH : frameW;
  const height = sideways ? frameW : frameH;
  const m = mirrored ? -1 : 1;
  const a = m * cos;
  const b = -m * sin;
  const c = sin;
  const d = cos;
  const tx = width / 2 - (a * frameW + b * frameH) / 2;
  const ty = height / 2 - (c * frameW + d * frameH) / 2;
  return {
    width,
    height,
    toUpright: [a, b, tx, c, d, ty, 0, 0, 1],
    toFrame: [a, c, -(a * tx + c * ty), b, d, -(b * tx + d * ty), 0, 0, 1],
  };
}
