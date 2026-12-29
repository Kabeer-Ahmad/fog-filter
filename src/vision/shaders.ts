/**
 * GPU stages of the fog pipeline, written in SkSL.
 *
 * Fog follows the scattering model  I = J * t + A * (1 - t)  where I is what the
 * camera sees, J is the clear scene, A is the fog colour ("airlight") and t is how
 * much light still gets through. We estimate A and t, then solve for J.
 */

/**
 * Shrinks the upright frame. Four bilinear samples, each blending 2x2 pixels, cover
 * the whole 4x4 block behind an output pixel when the camera gives 1280 pixels.
 */
export const DOWNSAMPLE = `
uniform shader src;
uniform float2 scale;
half4 main(float2 p) {
  half3 sum = half3(0.0);
  for (int y = 0; y < 2; y++) {
    for (int x = 0; x < 2; x++) {
      float2 o = (float2(float(x), float(y)) - 0.5) * 0.5;
      sum += src.eval((p + o) * scale).rgb;
    }
  }
  return half4(sum / 4.0, 1.0);
}`;

/** Dark channel: how bright the darkest nearby thing is, relative to the fog. */
export const DARK_CHANNEL = `
uniform shader small;
uniform float3 airlight;
half4 main(float2 p) {
  float d = 1.0;
  for (int y = -3; y <= 3; y++) {
    for (int x = -3; x <= 3; x++) {
      float3 c = float3(small.eval(p * 2.0 + float2(float(x), float(y)) * 2.0).rgb) / airlight;
      d = min(d, min(c.r, min(c.g, c.b)));
    }
  }
  return half4(half3(half(clamp(d, 0.0, 1.0))), 1.0);
}`;

/** Edge-aware blur of the dark channel, so fog removal does not leave halos. */
export const SMOOTH_DARK = `
uniform shader dark;
uniform shader small;
float luma(float3 c) { return dot(c, float3(0.299, 0.587, 0.114)); }
half4 main(float2 p) {
  float centre = luma(float3(small.eval(p * 2.0).rgb));
  float sum = 0.0;
  float total = 0.0;
  for (int y = -2; y <= 2; y++) {
    for (int x = -2; x <= 2; x++) {
      float2 o = float2(float(x), float(y)) * 2.0;
      float diff = luma(float3(small.eval((p + o) * 2.0).rgb)) - centre;
      float w = exp(-dot(o, o) / 18.0 - diff * diff / 0.005);
      sum += w * float(dark.eval(p + o).r);
      total += w;
    }
  }
  return half4(half3(half(sum / total)), 1.0);
}`;

/**
 * Packs what the CPU needs into one small readback:
 *  - top-left 80 px wide block: a tiny colour copy, for fog colour and density
 *  - rows below 'laneTop': how much each pixel looks like a painted line, meaning
 *    brighter than the road on BOTH sides, at a width that suits its distance
 */
export const ANALYSIS = `
uniform shader small;
uniform shader dark;
uniform float2 size;
uniform float laneTop;
float luma(float2 p) { return dot(float3(small.eval(p).rgb), float3(0.299, 0.587, 0.114)); }
half4 main(float2 p) {
  if (p.y < size.y / 4.0) {
    if (p.x < size.x / 4.0) { return half4(small.eval(p * 4.0).rgb, 1.0); }
    return half4(0.0, 0.0, 0.0, 1.0);
  }
  if (p.y < laneTop) { return half4(0.0, 0.0, 0.0, 1.0); }
  float near = (p.y - laneTop) / (size.y - laneTop);
  float gap = mix(3.0, 17.0, near);
  float c = (luma(p) * 2.0 + luma(p + float2(0.0, -1.0)) + luma(p + float2(0.0, 1.0))) / 4.0;
  float l = (luma(p - float2(gap, 0.0)) + luma(p - float2(gap * 1.4, 0.0))) * 0.5;
  float r = (luma(p + float2(gap, 0.0)) + luma(p + float2(gap * 1.4, 0.0))) * 0.5;
  float t = max(1.0 - 0.95 * float(dark.eval(p * 0.5).r), 0.15);
  float ridge = min(c - l, c - r) - 0.35 * abs(l - r);
  return half4(half(clamp(ridge / t * 2.0, 0.0, 1.0)), 0.0, 0.0, 1.0);
}`;

/** Full-resolution fog removal. */
export const DEHAZE = `
uniform shader src;
uniform shader darkMap;
uniform float2 mapScale;
uniform float3 airlight;
uniform float strength;
uniform float gain;
uniform float split;
half4 main(float2 p) {
  float3 c = float3(src.eval(p).rgb);
  float3 n = c / airlight;
  float own = min(n.r, min(n.g, n.b));
  float d = min(float(darkMap.eval(p * mapScale).r), own);
  // Pixels that already match the fog hold no detail, so do not amplify their noise.
  float k = p.x < split ? 0.0 : strength;
  float t = max(1.0 - k * d, mix(0.16, 0.36, smoothstep(0.95, 1.0, own)));
  float3 j = (c - airlight) / t + airlight;
  // Brighten the recovered scene, not the fog itself, so the sky never glares or
  // glows around dark objects.
  j *= mix(1.0, gain, k * (1.0 - max(d, min(own, 1.0))));
  float grey = dot(j, float3(0.299, 0.587, 0.114));
  j = mix(float3(grey), j, 1.0 + 0.15 * k);
  return half4(half3(clamp(j, 0.0, 1.0)), 1.0);
}`;

/**
 * Lane markings drawn over the picture: lines that taper with distance like real
 * paint, and a faint carpet between them when both sides are known.
 * Each line is x = line.x + line.y * y, from line.z down, visible when line.w > 0.
 */
export const LANE_OVERLAY = `
uniform float2 size;
uniform float4 left;
uniform float4 right;
float2 stroke(float2 p, float4 l, float near, float fade) {
  float d = abs(p.x - (l.x + l.y * p.y)) / sqrt(1.0 + l.y * l.y);
  float w = size.x * mix(0.0012, 0.0050, near);
  float core = 1.0 - smoothstep(w, w + 1.5, d);
  float glow = exp(-d / (w * 2.2));
  return float2(core, glow) * fade * l.w;
}
half4 main(float2 p) {
  float top = min(left.w > 0.0 ? left.z : size.y, right.w > 0.0 ? right.z : size.y);
  float near = clamp((p.y - top) / (size.y - top), 0.0, 1.0);
  float fade = smoothstep(0.0, 0.22, near);
  float2 s = max(stroke(p, left, near, fade), stroke(p, right, near, fade));
  float inside = step(left.x + left.y * p.y, p.x) * step(p.x, right.x + right.y * p.y) * left.w * right.w;
  float carpet = inside * fade * 0.13;
  float a = clamp(max(s.x * 0.95, max(s.y * 0.38, carpet)), 0.0, 1.0);
  float3 c = mix(float3(0.10, 0.72, 0.86), float3(0.62, 0.97, 1.0), s.x);
  return half4(half3(c * a), half(a));
}`;

/**
 * Simulated foggy road for demo mode, and for tests with a known right answer: lane
 * lines at 1.8 m either side of a camera 1.3 m up.
 */
export const DEMO_ROAD = `
uniform shader grit;
uniform float2 size;
uniform float time;
uniform float beta;
uniform float lanes;
uniform float light;
uniform float noise;
float hash(float2 p) {
  p = fract(p * float2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
float soft(float2 p) { return float(grit.eval(p).r); }
float cloud(float2 p) { return soft(p) * 0.55 + soft(p * 2.3 + 7.0) * 0.30 + soft(p * 5.1 + 3.0) * 0.15; }
float rbox(float2 p, float2 c, float2 h, float r) {
  float2 q = abs(p - c) - h + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
half4 main(float2 p) {
  float horizon = size.y * 0.44;
  float focal = size.x * 0.75;
  float cam = 1.3;
  float x0 = p.x - size.x * 0.5;
  float move = time * 14.0;
  float3 fog = float3(0.76, 0.79, 0.81);
  float3 col = fog;
  float z = 900.0;
  // Woods in the distance
  float ridge = 5.0 + 6.0 * cloud(float2(x0 / size.x * 26.0, 4.0)) + 1.5 * soft(float2(x0 / size.x * 170.0, 1.0));
  if (p.y > horizon - ridge * focal / 95.0) {
    z = 95.0;
    col = float3(0.10, 0.13, 0.09) * (0.7 + 0.6 * soft(p * 0.12));
  }
  if (p.y > horizon + 0.5) {
    z = min(cam * focal / (p.y - horizon), 900.0);
    float x = x0 * z / focal;
    float zw = z + move;
    float detail = clamp(1.0 - z / 40.0, 0.0, 1.0);
    if (x > -5.9 && x < 2.6) {
      float grain = hash(floor(float2(x * 90.0, zw * 40.0)));
      col = float3(0.205, 0.21, 0.215);
      col += (cloud(float2(x * 1.6, zw * 0.35)) - 0.5) * 0.06;
      col += (grain - 0.5) * 0.09 * detail * clamp(1.0 - z / 14.0, 0.0, 1.0);
      // Darker, polished wheel tracks in both lanes
      float own = abs(abs(x) - 0.78);
      float other = abs(abs(x + 3.5) - 0.78);
      col -= 0.030 * exp(-pow(min(own, other) / 0.26, 2.0));
      // Tar seam
      col -= 0.05 * detail * (1.0 - smoothstep(0.012, 0.03, abs(x - 0.25 - 0.18 * soft(float2(zw * 0.5, 2.0)))));
      if (lanes > 0.5) {
        float aa = z / focal;
        float dash = step(fract(zw / 9.0), 0.45);
        float l = 1.0 - smoothstep(0.075, 0.075 + aa, abs(x + 1.8));
        float r = 1.0 - smoothstep(0.075, 0.075 + aa, abs(x - 1.8));
        float f = 1.0 - smoothstep(0.075, 0.075 + aa, abs(x + 5.2));
        float wear = mix(1.0, smoothstep(0.16, 0.42, cloud(float2(x * 16.0, zw * 5.0))), 0.6 * detail);
        col = mix(col, float3(0.84, 0.84, 0.80), clamp(l * dash + r + f, 0.0, 1.0) * wear);
      }
    } else {
      float off = x > 0.0 ? x - 2.6 : -5.9 - x;
      float blades = soft(float2(x * 9.0, zw * 3.0)) * detail;
      float3 grass = mix(float3(0.13, 0.17, 0.07), float3(0.27, 0.27, 0.13), cloud(float2(x * 0.7, zw * 0.3)));
      grass *= 0.75 + 0.5 * blades;
      float3 gravel = float3(0.27, 0.25, 0.22) * (0.75 + 0.5 * hash(floor(float2(x * 40.0, zw * 18.0))));
      col = mix(gravel, grass, smoothstep(0.15, 0.7, off + 0.5 * soft(float2(zw * 1.5, x))));
    }
  }
  // Everything so far is background, so fog it now and layer objects on top.
  float3 air = fog * (0.97 + 0.05 * soft(float2(x0 / size.x * 5.0 + time * 0.05, p.y / size.y * 4.0)));
  col = mix(air, col, exp(-beta * z));
  // Trees and marker posts, far to near.
  float3 post = float3(0.0);
  float zPost = 0.0;
  float gone = floor(move / 14.0);
  float ahead = mod(move, 14.0);
  for (int i = 5; i >= 0; i--) {
    float zt = 14.0 * float(i + 1) - ahead + 3.0;
    float s = focal / zt;
    float side = x0 > 0.0 ? 1.0 : -1.0;
    float seed = hash(float2((float(i) + gone) * 7.3, side * 3.1 + 5.0));
    float up = (horizon + cam * s - p.y) / s;
    float2 q = float2(x0 / s - (side > 0.0 ? 7.4 + seed * 2.0 : -12.5 - seed * 2.5), up);
    float tall = 5.4 + seed * 1.8;
    float hull = length((q - float2(0.0, tall * 0.66)) / float2(2.1, tall * 0.40));
    if (hull < 1.5 || (abs(q.x) < 0.6 && up > 0.0 && up < tall * 0.7)) {
      float edge = zt / focal;
      float bough = cloud(q * 1.7 + seed * 40.0);
      float leaf = soft(q * 8.0 + seed * 20.0);
      float crown = hull + (bough - 0.5) * 0.75 + (leaf - 0.5) * 0.28;
      float trunk = abs(q.x + 0.12 * sin(q.y * 1.3 + seed * 6.0)) - 0.17 + 0.012 * q.y;
      float wood = (1.0 - smoothstep(0.0, edge * 1.5, trunk)) * step(q.y, tall * 0.7) * step(0.0, q.y);
      float leaves = 1.0 - smoothstep(0.90, 0.96 + edge, crown);
      float lit = clamp(bough * 0.7 + q.y / tall * 0.4 - 0.15, 0.0, 1.0);
      float3 bark = float3(0.12, 0.10, 0.08) * (0.75 + 0.5 * leaf);
      float3 green = mix(float3(0.06, 0.08, 0.04), float3(0.19, 0.20, 0.10), lit) * (0.7 + 0.6 * leaf);
      col = mix(col, mix(air, mix(bark, green, leaves), exp(-beta * zt)), max(wood, leaves));
    }
    float mx = abs(x0 / s - (side > 0.0 ? 3.3 : -6.7));
    if (mx < 0.06 && up > 0.0 && up < 1.0) {
      post = up > 0.66 && up < 0.86 ? float3(0.05) : float3(0.74, 0.74, 0.71);
      if (up > 0.70 && up < 0.82 && mx < 0.035) { post = float3(0.80, 0.42, 0.08); }
      zPost = zt;
    }
  }
  if (zPost > 0.0) { col = mix(air, post, exp(-beta * zPost)); }
  // Car ahead, in metres from the middle of its rear bumper on the ground
  float zc = 34.0 + 5.0 * sin(time * 0.4);
  float sc = focal / zc;
  float2 c = float2(x0 / sc, (horizon + cam * sc - p.y) / sc);
  float px = 1.0 / sc;
  float3 paint = float3(0.05);
  float solid = 1.0 - smoothstep(0.7, 1.05, length(c / float2(1.10, 0.13)));
  solid *= 0.7;
  float half_w = c.y > 0.92 ? mix(0.80, 0.60, clamp((c.y - 0.92) / 0.52, 0.0, 1.0)) : 0.90;
  float tyre = min(rbox(c, float2(-0.70, 0.18), float2(0.11, 0.18), 0.03), rbox(c, float2(0.70, 0.18), float2(0.11, 0.18), 0.03));
  float body = min(rbox(c, float2(0.0, 0.62), float2(0.90, 0.40), 0.14), max(abs(c.x) - half_w, max(0.8 - c.y, c.y - 1.45)));
  if (tyre < 0.0) { paint = float3(0.03); solid = 1.0; }
  if (body < 0.0) {
    solid = 1.0;
    paint = float3(0.12, 0.14, 0.18) * (0.75 + 0.45 * smoothstep(0.3, 1.0, c.y));
    if (rbox(c, float2(0.0, 1.15), float2(0.58, 0.19), 0.06) < 0.0) { paint = float3(0.035, 0.045, 0.055) + 0.05 * smoothstep(1.0, 1.35, c.y); }
    if (rbox(c, float2(0.0, 0.58), float2(0.26, 0.06), 0.01) < 0.0) { paint = float3(0.62, 0.60, 0.50); }
    if (c.y < 0.38) { paint = float3(0.05); }
    if (rbox(float2(abs(c.x), c.y), float2(0.70, 0.78), float2(0.16, 0.075), 0.04) < px * 0.3) { paint = float3(0.85, 0.06, 0.04); }
  }
  col = mix(col, mix(air, paint, exp(-beta * zc)), solid);
  float lamp = length((float2(abs(c.x), c.y) - float2(0.70, 0.78)) / float2(1.4, 1.0));
  col += float3(0.30, 0.03, 0.02) * exp(-lamp * 3.5) * exp(-beta * zc * 0.7);
  col *= light;
  col += (hash(p + fract(time) * 91.0) - 0.5) * noise;
  return half4(half3(clamp(col, 0.0, 1.0)), 1.0);
}`;
