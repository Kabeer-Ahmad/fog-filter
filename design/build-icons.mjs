/**
 * Draws the logo and every icon size from one set of shapes.
 * Run: node design/build-icons.mjs
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ck = await require('canvaskit-wasm/bin/full/canvaskit')();

// The mark, on a 1024 grid. The road's edges aim at one vanishing point behind the fog.
const VX = 512;
const VY = 236;
const TOP = 530;
const BOTTOM = 838;
const edge = (x, y) => VX + ((x - VX) * (y - VY)) / (BOTTOM - VY);
const quad = (x0, x1, y0, y1) =>
  `M${edge(x0, y0)} ${y0} L${edge(x1, y0)} ${y0} L${edge(x1, y1)} ${y1} L${edge(x0, y1)} ${y1} Z`;
const LINES = [quad(150, 262, TOP, BOTTOM), quad(762, 874, TOP, BOTTOM)];
const DASHES = [quad(470, 554, TOP, 610), quad(470, 554, 690, BOTTOM)];
const FOG = [
  { x: 372, y: 196, w: 380, o: 0.5 },
  { x: 236, y: 296, w: 440, o: 0.74 },
  { x: 330, y: 396, w: 470, o: 1 },
];
const FOG_H = 58;

const rgb = (hex, a = 1) => ck.Color(parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), a);

function drawMark(canvas, { line, dash, fog, flat }) {
  const paint = new ck.Paint();
  paint.setAntiAlias(true);
  const round = new ck.Paint();
  round.setAntiAlias(true);
  round.setStyle(ck.PaintStyle.Stroke);
  round.setStrokeJoin(ck.StrokeJoin.Round);
  round.setStrokeWidth(18);
  for (const [list, color] of [[LINES, line], [DASHES, dash]]) {
    paint.setColor(rgb(color));
    round.setColor(rgb(color));
    for (const d of list) {
      const p = ck.Path.MakeFromSVGString(d);
      canvas.drawPath(p, paint);
      canvas.drawPath(p, round);
    }
  }
  for (const f of FOG) {
    paint.setColor(rgb(fog, flat ? 1 : f.o));
    canvas.drawRRect(ck.RRectXY(ck.XYWHRect(f.x, f.y, f.w, FOG_H), FOG_H / 2, FOG_H / 2), paint);
  }
}

function render(file, size, { background, scale = 1, colors, corner = 0 }) {
  const surface = ck.MakeSurface(size, size);
  const canvas = surface.getCanvas();
  canvas.clear(ck.TRANSPARENT);
  canvas.scale(size / 1024, size / 1024);
  if (background) {
    const paint = new ck.Paint();
    paint.setAntiAlias(true);
    paint.setShader(
      ck.Shader.MakeLinearGradient([0, 0], [0, 1024], background.map((c) => rgb(c)), background.map((_, i) => i / (background.length - 1)), ck.TileMode.Clamp),
    );
    canvas.drawRRect(ck.RRectXY(ck.XYWHRect(0, 0, 1024, 1024), corner, corner), paint);
  }
  if (colors) {
    canvas.translate(512, 512);
    canvas.scale(scale, scale);
    canvas.translate(-512, -517);
    drawMark(canvas, colors);
  }
  const out = path.join(root, file);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, surface.makeImageSnapshot().encodeToBytes());
}

const BG = ['#2C5A66', '#12282F', '#0A1114'];
const FULL = { line: '#7FE3F2', dash: '#F3F5F5', fog: '#F3F5F5' };
const WHITE = { line: '#FFFFFF', dash: '#FFFFFF', fog: '#FFFFFF' };

render('assets/icon.png', 1024, { background: BG, colors: FULL });
render('assets/icon-dark.png', 1024, { colors: FULL });
render('assets/icon-tinted.png', 1024, { background: ['#000000', '#000000'], colors: WHITE });
// Android masks the outer third, so the mark sits inside the safe circle.
render('assets/android-icon-background.png', 1024, { background: BG });
render('assets/android-icon-foreground.png', 1024, { colors: FULL, scale: 0.58 });
render('assets/android-icon-monochrome.png', 1024, { colors: { ...WHITE, flat: true }, scale: 0.58 });
render('assets/splash-icon.png', 1024, { colors: FULL });
render('store/google-play/icon-512.png', 512, { background: BG, colors: FULL });
render('design/logo-mark.png', 2048, { colors: FULL });

const f = (n) => Number(n.toFixed(1));
const tidy = (d) => d.replace(/-?\d+\.\d+/g, (n) => f(Number(n)));
const group = (list, color) => `  <g fill="${color}" stroke="${color}" stroke-width="18" stroke-linejoin="round">\n${list.map((d) => `    <path d="${tidy(d)}"/>`).join('\n')}\n  </g>`;
fs.writeFileSync(
  path.join(root, 'design/logo-mark.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" role="img" aria-label="Fog Filter">\n${group(LINES, FULL.line)}\n${group(DASHES, FULL.dash)}\n  <g fill="${FULL.fog}">\n${FOG.map((b) => `    <rect x="${b.x}" y="${b.y}" width="${b.w}" height="${FOG_H}" rx="${FOG_H / 2}" opacity="${b.o}"/>`).join('\n')}\n  </g>\n</svg>\n`,
);
console.log('icons written');
