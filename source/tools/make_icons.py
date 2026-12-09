#!/usr/bin/env python3
"""アプリのアイコン一式を source/public/icon-source.png（元のデザイン画像）から作ります。

    python3 source/tools/make_icons.py

- 元画像は角の外側が白い「角丸の四角」。白い角をまわりの緑で埋めて、全面の正方形にする
  （iPhone・Android はそれぞれ自分で角を丸めるため、白い角が残らないように）
- icon-192.png / icon-512.png / apple-touch-icon.png : 全面の正方形
- favicon-16/32.png・favicon.ico : ブラウザのタブ・ブックマーク用（角が透明な角丸のアイコン）
- og-image.png : リンクを送ったときのプレビュー画像（1200×630。中央に置くので正方形に切り取られても欠けない）
- icon-maskable-512.png : Android の丸・しずく形の切り抜き用。絵全体を82%に縮めて中央に置き、まわりは絵の端の色をなめらかに伸ばして埋める
  （文字・人物・時計台が中央80%の円に収まるので、どの形に切り抜かれても欠けない）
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

# 3) maskable: the whole design at 82% in the middle (Android cuts a circle / drop out of the middle 80%);
#    the border around it continues the design's own edge colours (same normalised-blur fill as the corners)
S = 1024
inner = int(S * 0.82)
o = (S - inner) // 2
cv = np.zeros((S, S, 3), np.float32)
cv[o:o + inner, o:o + inner] = np.asarray(full.resize((inner, inner), Image.LANCZOS)).astype(np.float32)
mk = np.zeros((S, S), np.float32)
mk[o:o + inner, o:o + inner] = 1
ext = np.zeros_like(cv)
for blur in (12, 30, 70, 160, 320):   # only where enough of the design is nearby (den > 0.2), so 8-bit rounding can't darken it
    num = np.asarray(Image.fromarray((cv * mk[..., None]).clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(blur))).astype(np.float32)
    den = np.asarray(Image.fromarray((mk * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(blur))).astype(np.float32) / 255
    est = num / np.maximum(den, 1e-3)[..., None]
    todo = (den > 0.2) & (ext.sum(2) == 0)
    ext[todo] = est[todo]
ext = np.asarray(Image.fromarray(ext.clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(10))).astype(np.float32)
soft = np.asarray(Image.fromarray((mk * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3))).astype(np.float32)[..., None] / 255
cv = np.where(mk[..., None] > 0, cv, ext)   # outside the design there is nothing to blend in but the extension
bg = Image.fromarray((cv * soft + ext * (1 - soft)).clip(0, 255).astype(np.uint8))
save(bg, 'icon-maskable-512.png', 512)
print(f'rounded square {x0},{y0} size {side}, corner radius ~{radius}px -> icons written')

# 4) the design itself with transparent corners (tabs, bookmarks, link previews)
rmask = Image.new('L', (side, side), 0)
ImageDraw.Draw(rmask).rounded_rectangle([0, 0, side - 1, side - 1], radius=radius, fill=255)
rounded = box.convert('RGBA')
rounded.putalpha(rmask)
for n in (16, 32):
    rounded.resize((n, n), Image.LANCZOS).save(os.path.join(pub, f'favicon-{n}.png'), optimize=True)
rounded.resize((48, 48), Image.LANCZOS).save(os.path.join(pub, 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48)])

# 5) link preview: 1200x630, soft green background, the icon centred (survives a square crop)
og = Image.new('RGBA', (1200, 630), (234, 246, 239, 255))
ic = rounded.resize((520, 520), Image.LANCZOS)
shadow = Image.new('RGBA', (1200, 630), (0, 0, 0, 0))
sm = Image.new('L', (520, 520), 0)
ImageDraw.Draw(sm).rounded_rectangle([0, 0, 519, 519], radius=int(radius * 520 / side), fill=70)
shadow.paste((20, 90, 55, 255), (340, 67), sm)
og.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(18)))
og.alpha_composite(ic, (340, 55))
og.convert('RGB').save(os.path.join(pub, 'og-image.png'), optimize=True)
print('favicons + og-image written')
