"""Builds the store images from design/captures. Needs Google Chrome and Pillow.
Run: python3 design/build-store-images.py"""
import io, os, subprocess, tempfile
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
SHOTS = [
    ('1-home', 'See more of the road in fog', ['home'], None),
    ('2-compare', 'One tap to cut the haze', ['filter-off', 'filter-on'], ['Filter off', 'Filter on']),
    ('3-lanes', 'Lane lines marked when visible', ['lanes'], None),
    ('4-safety', 'Glance at it. Watch the road.', ['safety'], None),
    ('5-privacy', 'Your video stays on your phone', ['privacy'], None),
]
CSS = '''*{margin:0;box-sizing:border-box}
body{width:%(w)dpx;height:%(h)dpx;overflow:hidden;color:#F3F5F5;font-family:-apple-system,Roboto,sans-serif;
background:linear-gradient(#2C5A66,#12282F 55%%,#0A1114)}'''


def shoot(html, w, h, out):
    with tempfile.TemporaryDirectory() as tmp:
        page, png = os.path.join(tmp, 'p.html'), os.path.join(tmp, 'o.png')
        open(page, 'w').write('<!doctype html><meta charset=utf-8>' + html)
        subprocess.run([CHROME, '--headless=new', '--no-first-run', '--user-data-dir=' + tmp + '/u', '--allow-file-access-from-files',
                        '--hide-scrollbars', '--force-device-scale-factor=1', f'--window-size={w},{h + 200}', '--screenshot=' + png, 'file://' + page],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60)
        # Stores reject transparency, so save plain RGB.
        Image.open(png).convert('RGB').crop((0, 0, w, h)).save(out, optimize=True)


def store_shot(name, title, images, labels, w, h, folder):
    ratio = 2868 / 1320
    top = round(h * 0.215)
    side = w * 0.045
    if len(images) == 1:
        width = min(w - 2 * side, (h - top - h * 0.05) * ratio)
    else:
        width = (w - 2 * side - w * 0.02) / 2
    height = width / ratio
    y = top + (h - top - h * 0.05 - height) / 2
    x = (w - width) / 2 if len(images) == 1 else side
    body = ''
    for i, image in enumerate(images):
        left = x + i * (width + w * 0.02)
        body += f'<img src="file://{ROOT}/design/captures/{image}.png" style="position:absolute;left:{left}px;top:{y}px;width:{width}px;height:{height}px;border-radius:{height*0.06}px;outline:{h*0.003}px solid rgba(255,255,255,.22)">'
        if labels:
            body += f'<p style="position:absolute;left:{left}px;top:{y+height+h*0.025}px;width:{width}px;text-align:center;font-size:{h*0.042}px;font-weight:600">{labels[i]}</p>'
    shoot(f'<style>{CSS % dict(w=w, h=h)}</style><h1 style="position:absolute;left:0;right:0;top:{h*0.062}px;text-align:center;font-size:{h*0.082}px;line-height:1.1;letter-spacing:-.02em;font-weight:800">{title}</h1>{body}',
          w, h, os.path.join(ROOT, folder, name + '.png'))


for shot in SHOTS:
    store_shot(*shot, 2868, 1320, 'store/app-store/iphone-6.9')
    store_shot(*shot, 1920, 1080, 'store/google-play/screenshots')

shoot(f'''<style>{CSS % dict(w=1024, h=500)}</style>
<img src="file://{ROOT}/design/logo-mark.png" style="position:absolute;left:70px;top:70px;width:360px">
<h1 style="position:absolute;left:460px;top:160px;font-size:84px;line-height:1;letter-spacing:-.03em;font-weight:800">Fog Filter</h1>
<p style="position:absolute;left:464px;top:266px;width:480px;font-size:32px;line-height:1.3">A clearer road view in fog</p>''',
      1024, 500, os.path.join(ROOT, 'store/google-play/feature-graphic.png'))
print('store images written')
