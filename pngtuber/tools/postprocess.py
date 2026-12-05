"""PNGtuber post-process: dump JSON(s) from render-kit -> cropped PNGs, sticker versions and sheets.

usage: python -I postprocess.py <pngtuber dir> <dump1.json> [dump2.json ...]
writes <dir>/poses/<id>.png        transparent, 2048x2048, character centred (same crop for every pose)
       <dir>/poses/sticker/<id>.png same + white sticker outline + soft edge
       <dir>/sheet-labelled.png, <dir>/sheet-transparent.png   (2048x2048 grids of the poses)
"""
import base64, io, json, os, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

root = sys.argv[1]
shots = {}
for f in sys.argv[2:]:
    d = json.loads(open(f, encoding='utf8').read())
    if isinstance(d, str): d = json.loads(d)
    shots.update(d)
spec = json.load(open(os.path.join(root, 'poses.json'), encoding='utf8'))
order = [p['id'] for p in spec['poses']] + [a['id'] for a in spec['angles']]
names = {p['id']: p['name'] for p in spec['poses']} | {a['id']: a['name'] for a in spec['angles']}
ims = {k: Image.open(io.BytesIO(base64.b64decode(v.split(',', 1)[1]))).convert('RGBA') for k, v in shots.items() if v}

# One shared square crop around the union of all silhouettes, so poses swap without the character jumping.
boxes = [im.getchannel('A').getbbox() for im in ims.values()]
x0, y0 = min(b[0] for b in boxes), min(b[1] for b in boxes)
x1, y1 = max(b[2] for b in boxes), max(b[3] for b in boxes)
side = max(x1 - x0, y1 - y0) * 1.12
cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
crop = tuple(int(v) for v in (cx - side / 2, cy - side / 2, cx + side / 2, cy + side / 2))

def sticker(im, r=18):
    """White outline (dilated alpha) with a faint grey outer edge, like printed stickers."""
    a = im.getchannel('A')
    outer = a.filter(ImageFilter.MaxFilter(r * 2 + 1)).filter(ImageFilter.GaussianBlur(1.2))
    edge = a.filter(ImageFilter.MaxFilter(r * 2 + 5)).filter(ImageFilter.GaussianBlur(3))
    base = Image.new('RGBA', im.size, (0, 0, 0, 0))
    base.paste((120, 130, 150, 90), mask=edge)
    base.paste((255, 255, 255, 255), mask=outer)
    base.alpha_composite(im)
    return base

os.makedirs(os.path.join(root, 'poses', 'sticker'), exist_ok=True)
final = {}
for k in order:
    if k not in ims: continue
    c = ims[k].crop(crop).resize((2048, 2048), Image.LANCZOS)
    c.save(os.path.join(root, 'poses', f'{k}.png'))
    s = sticker(c); s.save(os.path.join(root, 'poses', 'sticker', f'{k}.png'))
    final[k] = s

try: font = ImageFont.truetype('C:/Windows/Fonts/segoeuib.ttf', 22)
except Exception: font = ImageFont.load_default()
ids = [k for k in order if k in final]
cols = 6; rows = -(-len(ids) // cols); cw = 2048 // cols; ch = 2048 // rows
for labelled in (False, True):
    sheet = Image.new('RGBA', (2048, 2048), (91, 107, 138, 255) if labelled else (0, 0, 0, 0))
    dr = ImageDraw.Draw(sheet)
    for i, k in enumerate(ids):
        x, y = (i % cols) * cw, (i // cols) * ch
        size = min(cw, ch - (30 if labelled else 0))
        sheet.alpha_composite(final[k].resize((size, size), Image.LANCZOS), (x + (cw - size) // 2, y))
        if labelled:
            t = names.get(k, k); tw = dr.textlength(t, font=font)
            dr.text((x + cw / 2 - tw / 2, y + size + 2), t, fill=(255, 255, 255, 255), font=font)
    sheet.save(os.path.join(root, 'sheet-labelled.png' if labelled else 'sheet-transparent.png'))
print('crop', crop, 'poses', len(ids))
