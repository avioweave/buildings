#!/usr/bin/env python3
"""Contact sheet from screenshots: scripts/contact-sheet.py <out.png> <cols> <thumb_w> <img> [label] ... (label via name)."""
import sys
from PIL import Image, ImageDraw, ImageFont

out, cols, tw = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
files = sys.argv[4:]
imgs = [Image.open(f).convert('RGB') for f in files]
th = int(tw * imgs[0].height / imgs[0].width)
rows = (len(imgs) + cols - 1) // cols
sheet = Image.new('RGB', (cols * tw, rows * (th + 18)), (15, 26, 36))
d = ImageDraw.Draw(sheet)
try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 13)
except OSError:
    font = ImageFont.load_default()
for i, (im, f) in enumerate(zip(imgs, files)):
    r, c = divmod(i, cols)
    sheet.paste(im.resize((tw, th), Image.Resampling.LANCZOS), (c * tw, r * (th + 18) + 18))
    name = f.rsplit('/', 1)[-1].rsplit('.', 1)[0].replace('type-', '').replace('_', ' ')
    d.text((c * tw + 6, r * (th + 18) + 2), name, fill=(230, 237, 243), font=font)
sheet.save(out, optimize=True)
print(out, sheet.size)
