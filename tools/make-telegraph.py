#!/usr/bin/env python3
"""Transmetteur d'ordres de la passerelle (réglage de la vitesse) : python tools/make-telegraph.py
   Chaque pièce est un relief (hauteur en chaque point) ; la pente donne le reflet du laiton. Trois images : socle et cadran, levier, moyeu.
   Repère : 340×372 unités, axe du levier en (170, 186). Les chiffres et la case éclairée sont dessinés par le jeu. Demande Pillow et numpy."""
import os
import numpy as np
from PIL import Image, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'img')
W, H, CX, CY, K, FINAL = 340, 372, 170, 186, 5, 2.4
rng = np.random.default_rng(1912)
Y, X = np.mgrid[0:H * K, 0:W * K].astype('float32')
X = (X + .5) / K - CX; Y = (Y + .5) / K - CY                       # unités, centrées sur l'axe
R = np.hypot(X, Y); TH = np.arctan2(X, -Y)

def blur(a, u):
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(u * K))
    return np.asarray(im).astype('float32') / 255
def shift(a, dx, dy): return np.roll(a, (int(dy * K), int(dx * K)), (0, 1))
def inside(d): return np.clip(-d * K + .5, 0, 1)                   # distance signée -> couverture
def box(x, y, w, h, r):
    qx = np.abs(X - x) - w / 2 + r; qy = np.abs(Y - y) - h / 2 + r
    return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r
def dome(d, wide): t = np.clip(-d / wide, 0, 1); return wide * np.sqrt(np.clip(1 - (1 - t) ** 2, 0, 1))

def brass(h, brushed=None, grime=None):
    gy, gx = np.gradient(h, 1 / K); n = 1 / np.sqrt(1 + gx * gx + gy * gy); nx, ny = -gx * n, -gy * n
    t = -nx * .55 - ny * .83                                       # vers la lampe, en haut à gauche
    l = np.interp(t, [-1, -.75, -.5, -.25, 0, .25, .45, .65, .85, 1], [.16, .34, .2, .3, .56, .7, 1.02, .84, .62, .8])
    if brushed is not None: l = l + brushed * (n > .97)
    l = l + rng.normal(0, .012, l.shape)
    if grime is not None: l = l * (1 - grime)
    ramp = [0, .2, .45, .65, .85, 1.1]
    c = [[22, 10, 2], [74, 44, 12], [150, 104, 34], [204, 156, 66], [240, 206, 122], [255, 246, 212]]
    return np.dstack([np.interp(l, ramp, [q[i] for q in c]) for i in range(3)])

def soft(v, xs, ys, wide):
    """profil tourné au tour : points reliés puis arrondis"""
    q = np.arange(-10, 400, .1); k = np.hanning(int(wide * 10) | 1); k /= k.sum()
    return np.interp(v, q, np.convolve(np.pad(np.interp(q, xs, ys), len(k) // 2, 'edge'), k, 'valid'))

class Piece:
    def __init__(s): s.c = np.zeros((H * K, W * K, 3), 'float32'); s.a = np.zeros((H * K, W * K), 'float32')
    def put(s, rgb, m):
        a = m + s.a * (1 - m); k = np.where(a > 0, m / np.maximum(a, 1e-6), 0)[..., None]
        s.c = s.c * (1 - k) + np.asarray(rgb, 'float32') * k; s.a = a
    def dark(s, m): s.c *= (1 - np.clip(m, 0, 1))[..., None]
    def save(s, name):
        im = Image.fromarray(np.dstack([np.clip(s.c, 0, 255), s.a * 255]).round().astype('uint8'))
        im = im.convert('RGBa').resize((int(W * FINAL), int(H * FINAL)), Image.LANCZOS).convert('RGBA')
        f = os.path.join(OUT, name); im.save(f, quality=86, method=6); print(name, im.size, os.path.getsize(f))

swirl = .17 * np.cos(2 * (TH + .7)) + .07 * np.cos(5 * TH + 1)     # métal brossé en rond : reflets en éventail
g = rng.normal(0, 1, 4000); swirl = swirl + .022 * np.interp(R, np.linspace(0, 260, 4000), g)

# --- socle et cadran
b = Piece()
half = soft(Y, [120, 140, 146, 149, 156, 159, 164, 174, 176, 186], [36, 27, 26, 33, 33, 26, 30, 50, 60, 60], 4)
col = np.abs(X) - half; u = np.clip(X / half, -1, 1)
ridge = soft(Y, [120, 144, 152.5, 161, 175, 181, 186], [0, 0, 6, 0, 9, 12, 9], 4)
b.put(brass(half * .8 * np.sqrt(np.clip(1 - u * u, .02, 1)) + ridge), inside(np.maximum(col, 110 - Y)) * inside(Y - 184))
disc = inside(R - 139)
b.dark(blur(shift(disc, 2, 7), 4) * .75 * (1 - disc))
prof = np.interp(R, [100, 111, 112, 114.5, 117, 118, 131, 132, 135.5, 139, 140], [0, 0, 1.5, 4.6, 2.4, 1.4, 1.4, 2.4, 5, 1, 0])
k = np.ones(2 * K + 1) / (2 * K + 1)                                # adoucit le profil
line = np.convolve(np.interp(np.arange(0, 150, 1 / K), np.sort(R[CY * K, CX * K:]), prof[CY * K, CX * K:]), k, 'same')
prof = np.interp(R, np.arange(0, 150, 1 / K), line)
b.put(brass(prof, swirl, .45 * np.exp(-((R - 117.5) / .9) ** 2) + .45 * np.exp(-((R - 131.5) / .9) ** 2)), disc)
for d in (0, 36, 72, 108, 180, 252, 288, 324):                     # vis à tête fendue, chacune arrêtée à son angle
    a = np.radians(d); x, y = 124.5 * np.sin(a), -124.5 * np.cos(a); r = np.hypot(X - x, Y - y); m = inside(r - 4.3)
    b.dark(np.exp(-np.maximum(r - 4.3, 0) ** 2 / 1.2) * .6 * (1 - m)); b.put(brass(dome(r - 4.3, 4.3) * .55), m)
    q = rng.uniform(0, 3.14); s = np.abs((X - x) * np.cos(q) + (Y - y) * np.sin(q)); b.dark(inside(s - .6) * m * .8)
    b.c += (np.exp(-((s - 1.1) / .3) ** 2) * m * 40)[..., None]
face = inside(R - 112)                                             # émail noir, à peine bombé
e = np.clip(1 - np.hypot(X + 45, Y + 60) / 210, 0, 1)[..., None]
b.put(np.array([13, 15, 17.]) + np.array([40, 43, 45.]) * e ** 1.6 + rng.normal(0, .8, R.shape)[..., None], face)
for r in (109, 54): b.put([196, 176, 128], np.exp(-((R - r) / .45) ** 2) * .8 * face)
hole = blur(shift(1 - face, 3, 5), 3.2); b.dark(hole * .85 * face)  # ombre de la lunette
fr = box(0, 70, 66, 38, 5); m = inside(fr)                         # fenêtre du compteur
b.dark(blur(shift(m, 1.5, 3), 2) * .7 * (1 - m)); b.put(brass(dome(fr, 3.2) * (fr > -5)), m)
w = box(0, 70, 55, 27, 2); m = inside(w); drum = np.clip((Y - 70) / 13.5, -1, 1)
b.put((np.array([236, 226, 198.])[None, None] * (.25 + .75 * np.sqrt(1 - .93 * drum ** 2))[..., None]), m)
b.dark(np.exp(-(X / .6) ** 2) * m * .75); b.dark(blur(shift(1 - m, 1, 2.5), 1.3) * m * .6)
b.save('telegraph.webp')

# --- levier, debout : index sur le cadran, étrier à cheval sur la lunette, tige et poignée de bois
p = Piece()
t = np.clip((-Y - 10) / 36, 0, 1); d = np.maximum(np.abs(X) - (4.2 - 3.4 * t), np.maximum(Y, -46 - Y))
p.put(brass(dome(d, 3)), inside(d))
d = box(0, -125, 24, 36, 5); p.put(brass(dome(d, 5) * .8), inside(d))
for y in (-113.5, -136.5):
    r = np.hypot(X, Y - y); p.dark(np.exp(-np.maximum(r - 2.6, 0) ** 2) * .5); p.put(brass(dome(r - 2.6, 2.6) * .8), inside(r - 2.6))
d = box(0, -125, 15, 11, 2); p.dark(np.exp(-(d / .5) ** 2) * .45)
gw = soft(-Y, [142, 146, 152, 160, 167], [7, 7.3, 9.6, 11.5, 12], 6) * np.sqrt(np.clip(1 - (np.maximum(-Y - 168, 0) / 14) ** 2, 0, 1))
d = np.maximum(np.abs(X) - gw, np.maximum(-182 - Y, Y + 142)); u = np.clip(X / np.maximum(gw, .1), -1, 1)
grain = np.sin(X * 2.1 + np.sin(Y * .16) * 2.2 + np.sin(Y * .07 + X * .2) * 3) * .5 + rng.normal(0, .12, X.shape)
l = .25 + .8 * np.sqrt(np.clip(1 - u * u, 0, 1)) * (1 - .35 * u) + .12 * grain
wood = np.array([116, 50, 22.]) * l[..., None]
wood += (np.exp(-((u + .42) / .13) ** 2) * np.exp(-((Y + 163) / 11) ** 4) * 130)[..., None]   # vernis
p.put(wood, inside(d))
fer = np.maximum(np.abs(X) - 8.6, np.abs(Y + 145.5) - 2.8); p.put(brass(8 * np.sqrt(np.clip(1 - (X / 8.8) ** 2, .02, 1)) + dome(fer, 2)), inside(fer))
p.save('telegraph-lever.webp')

# --- moyeu
c = Piece(); h = np.interp(R, [0, 6, 7, 8.5, 17, 20, 23, 24], [6, 6, 4.6, 5, 5, 6, 2, 0])
c.put(brass(h, swirl * 1.3, .5 * np.exp(-((R - 7.4) / .7) ** 2)), inside(R - 23))
c.dark(inside(np.abs(X * .8 + Y * .6) - .8) * inside(R - 5.4) * .8); c.save('telegraph-hub.webp')
