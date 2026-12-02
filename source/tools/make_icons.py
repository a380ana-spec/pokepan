#!/usr/bin/env python3
"""アプリのアイコン一式を source/public/icon-source.png（元のデザイン画像）から作ります。

    python3 source/tools/make_icons.py

- 元画像は角の外側が白い「角丸の四角」。白い角をまわりの緑で埋めて、全面の正方形にする
  （iPhone・Android はそれぞれ自分で角を丸めるため、白い角が残らないように）
- icon-192.png / icon-512.png / apple-touch-icon.png : 全面の正方形
- icon-maskable-512.png : Android の丸・しずく形の切り抜き用。白い絵と文字だけを取り出し、中央80%の円に収まる大きさで、なめらかな緑の上に配置
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

here = os.path.dirname(os.path.abspath(__file__))
pub = os.path.join(here, '..', 'public')
src = Image.open(os.path.join(pub, 'icon-source.png')).convert('RGB')
a = np.asarray(src).astype(np.float32)

# 1) find the rounded square: saturated green pixels on the middle row / column
sat = (a.max(2) - a.min(2)) / np.maximum(a.max(2), 1)
green = (sat > 0.12) & (a[..., 1] > a[..., 0])
H, W = green.shape
cols = np.where(green[H // 2])[0]
rows = np.where(green[:, W // 2 + W // 5])[0]
x0, x1, y0, y1 = cols[0], cols[-1], rows[0], rows[-1]
side = min(x1 - x0, y1 - y0) + 1
box = src.crop((x0, y0, x0 + side, y0 + side))
# corner radius from how far along the diagonal the green starts: inset = r * (1 - 1/sqrt(2))
d = 0
while not green[y0 + d, x0 + d]:
    d += 1
radius = int(d / (1 - 2 ** -0.5))

# 2) fill the white corners with the surrounding colours (normalised blur = smooth extension)
mask = Image.new('L', (side, side), 0)
ImageDraw.Draw(mask).rounded_rectangle([3, 3, side - 4, side - 4], radius=max(1, radius - 3), fill=255)
m = np.asarray(mask).astype(np.float32) / 255
b = np.asarray(box).astype(np.float32)
fill = np.zeros_like(b)
for blur in (25, 60, 120):
    num = np.asarray(Image.fromarray((b * m[..., None]).clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(blur))).astype(np.float32)
    den = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(blur))).astype(np.float32) / 255
    est = num / np.maximum(den, 1e-3)[..., None]
    ok = den > 0.02
    fill[ok & (fill.sum(2) == 0)] = est[ok & (fill.sum(2) == 0)]
soft = np.asarray(mask.filter(ImageFilter.GaussianBlur(2))).astype(np.float32)[..., None] / 255
full = Image.fromarray((b * soft + fill * (1 - soft)).clip(0, 255).astype(np.uint8))

def save(img, name, size):
    img.resize((size, size), Image.LANCZOS).save(os.path.join(pub, name), optimize=True)

save(full, 'icon-512.png', 512)
save(full, 'icon-192.png', 192)
save(full, 'apple-touch-icon.png', 180)

# 3) maskable: the white artwork (bubbles + name) lifted off, at 74% on a smooth green made from the design
S = 1024
base = full.resize((S, S), Image.LANCZOS)
fa = np.asarray(base).astype(np.float32)
s_ = (fa.max(2) - fa.min(2)) / np.maximum(fa.max(2), 1)
alpha = np.clip((0.20 - s_) / 0.14, 0, 1) * (fa.min(2) > 150)          # white = unsaturated and light
# smooth green: blur only the green parts (weights = 1 - white), so the white artwork leaves no haze
w = np.where(alpha > 0.02, 0.0, 1.0).astype(np.float32)
num = np.asarray(Image.fromarray((fa * w[..., None]).clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(90))).astype(np.float32)
den = np.asarray(Image.fromarray((w * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(90))).astype(np.float32) / 255
bg = Image.fromarray((num / np.maximum(den, 1e-3)[..., None]).clip(0, 255).astype(np.uint8))
fg = Image.new('RGBA', (S, S), (250, 250, 244, 0))
fg.putalpha(Image.fromarray((alpha * 255).astype(np.uint8)))
inner = int(S * 0.74)
fg = fg.resize((inner, inner), Image.LANCZOS)
bg = bg.convert('RGBA')
bg.alpha_composite(fg, ((S - inner) // 2, (S - inner) // 2))
bg = bg.convert('RGB')
save(bg, 'icon-maskable-512.png', 512)
print(f'rounded square {x0},{y0} size {side}, corner radius ~{radius}px -> icons written')
