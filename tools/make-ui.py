#!/usr/bin/env python3
"""Textures de la cabine (composition de l'écran « Cabin » de Ports of Call, rendu AGA) : python tools/make-ui.py
   Tout est peint à l'échelle 2 (écran 640×400 doublé) puis ramené à 6 bits par composante, comme les scènes. Demande Pillow et numpy."""
import os
import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'img')
rng = np.random.default_rng(1987)
BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]])

def noise(h, w, fy, fx):
    """bruit lisse raccordable, valeurs -1..1 ; fy, fx : nombre de cellules"""
    g = rng.random((fy, fx)); y = np.arange(h) * fy / h; x = np.arange(w) * fx / w
    y0 = y.astype(int); x0 = x.astype(int); ty = (y - y0)[:, None]; tx = (x - x0)[None, :]
    ty = ty * ty * (3 - 2 * ty); tx = tx * tx * (3 - 2 * tx); y1 = (y0 + 1) % fy; x1 = (x0 + 1) % fx
    a = g[np.ix_(y0, x0)]; b = g[np.ix_(y0, x1)]; c = g[np.ix_(y1, x0)]; d = g[np.ix_(y1, x1)]
    return ((a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty) * 2 - 1

def save(rgb, name, alpha=None):
    h, w = rgb.shape[:2]
    t = np.tile((BAYER + 0.5) / 16, (h // 4 + 1, w // 4 + 1))[:h, :w, None]
    q = np.clip(np.floor(np.clip(rgb, 0, 255) / 255 * 63 + t), 0, 63) * 255 / 63
    if alpha is not None:
        q = np.dstack([q, np.clip(alpha, 0, 1) * 255])
    im = Image.fromarray(q.round().astype('uint8')); im.save(os.path.join(OUT, name), optimize=True); print(name, im.size)

def ball(rgb, cx, cy, r, col, wrap=False):
    """rivet : ombre portée, calotte éclairée d'en haut à gauche"""
    h, w = rgb.shape[:2]; R = int(r * 2) + 3
    for y in range(int(cy) - R, int(cy) + R + 1):
        for x in range(int(cx) - R, int(cx) + R + 1):
            if wrap: yy, xx = y % h, x % w
            elif 0 <= y < h and 0 <= x < w: yy, xx = y, x
            else: continue
            s = np.hypot(x - cx - r * 0.5, y - cy - r * 0.6) / r
            if s < 1.25: rgb[yy, xx] *= 0.62 + 0.38 * max(0, (s - 0.75) / 0.5)
            d = np.hypot(x - cx, y - cy) / r
            if d < 1:
                n = np.sqrt(1 - d * d); l = 0.42 + 0.62 * max(0, (-(x - cx) - 1.2 * (y - cy)) / r * 0.55 + n * 0.62) + max(0, 1 - np.hypot(x - cx + r * .35, y - cy + r * .4) / (r * .4)) * 0.5
                a = min(1, (1 - d) * r); rgb[yy, xx] = rgb[yy, xx] * (1 - a) + np.array(col) * l * a

STEEL = np.array([168, 152, 134.]); RUST = np.array([196, 104, 50.])
def steel(h, w, cells):
    n = noise(h, w, cells, cells) * .5 + noise(h, w, cells * 4, cells * 4) * .3 + noise(h, w, cells * 16, cells * 16) * .2
    k = 1 + noise(h, w, 2, 2) * .07 + noise(h, w, 32, 32) * .035 + rng.normal(0, .018, (h, w))
    r = np.clip((n - .06) * 2.4, 0, 1) * (0.35 + 0.65 * (rng.random((h, w)) < .5))
    return (STEEL * k[..., None]) * (1 - r[..., None] * .62) + RUST * (0.9 + n[..., None] * .4) * r[..., None] * .62

# --- cloison : tôle peinte, mouchetée de rouille, joints verticaux et rivets
S = 256; im = steel(S, S, 4)
im[:, :3] *= .5; im[:, 3:6] *= 1.28; im[:, -3:] *= .78
for i in range(8):
    y = 16 + i * 32; ball(im, 20, y, 5.5, STEEL * 1.12, True); ball(im, 236, y, 5.5, STEEL * 1.12, True)
    for x in (20, 236):                                   # coulure sous le rivet
        for d in range(20):
            for e in range(-2, 3): im[(y + 6 + d) % S, x + e] = im[(y + 6 + d) % S, x + e] * (1 - .25 * (1 - d / 20)) + RUST * .25 * (1 - d / 20)
save(im, 'bulkhead.png')

# --- panneau perforé : trous ronds, bord bas éclairé
S = 64; im = np.array([206, 206, 188.]) * (1 + noise(S, S, 4, 4) * .03 + rng.normal(0, .012, (S, S)))[..., None]
for cy in range(8, S, 16):
    for cx in range(8, S, 16):
        for y in range(cy - 6, cy + 7):
            for x in range(cx - 6, cx + 7):
                d = np.hypot(x - cx, y - cy); s = (x - cx + y - cy) / 6
                if d < 3.4: im[y, x] = np.array([58, 56, 52]) * (1 + s * .5)
                elif d < 4.8: im[y, x] = im[y, x] * (1 + .16 * s)
save(im, 'pegboard.png')

# --- acajou verni : veines étirées, raccordables
H, Wd = 128, 512
v = noise(H, Wd, 32, 3) * .5 + noise(H, Wd, 64, 8) * .3 + noise(H, Wd, 128, 32) * .2; warp = np.sin((np.arange(H)[:, None] / H * 14 + noise(H, Wd, 2, 2) * 1.2) * 2 * np.pi) * .3
k = v + warp * .6; im = np.array([150, 88, 50.]) * (1 + k[..., None] * .34) + np.array([26, 8, 0.]) * k[..., None]
save(im, 'wood.png')

# --- hublot 800×496 : cadre d'acier à pans coupés, ouverture arrondie 640×400 en (80, 48), charnières, loquet
Wd, H = 800, 496; Y, X = np.mgrid[0:H, 0:Wd].astype(float); im = steel(H, Wd, 6) * 1.04; al = np.zeros((H, Wd))
def cham(x0, y0, x1, y1, c):
    """distance signée (positive dedans) à un rectangle à pans coupés"""
    dx = np.minimum(X - x0, x1 - X); dy = np.minimum(Y - y0, y1 - Y); return np.minimum(np.minimum(dx, dy), (dx + dy - c) / 1.4142)
def rrect(x0, y0, x1, y1, r):
    qx = np.abs(X - (x0 + x1) / 2) - (x1 - x0) / 2 + r; qy = np.abs(Y - (y0 + y1) / 2) - (y1 - y0) / 2 + r
    return -(np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r)
def bevel(d, wide, up):
    """éclaire un bord : up = 1 en relief, -1 en creux"""
    gy, gx = np.gradient(d); m = np.clip(1 - np.abs(d - wide / 2) / (wide / 2), 0, 1) ** .6
    im[:] = np.clip(im * (1 + (gx * .6 + gy * .8) * m * .62 * up)[..., None] + ((gx * .6 + gy * .8) * m * 34 * up)[..., None], 0, 255)
o = cham(36, 4, 764, 492, 62); al = np.clip(o, 0, 1); sh = np.clip(cham(42, 10, 770, 498, 62) / 6, 0, 1) * .5
bevel(o, 10, 1); inner = cham(62, 30, 738, 466, 44); bevel(inner, 7, -1)
hole = rrect(80, 48, 720, 448, 26); lip = rrect(70, 38, 730, 458, 32)
im[lip > 0] = im[lip > 0] * .82; bevel(lip, 8, 1)
im = im * (1 - (np.clip(1 + (hole) / 5, 0, 1) * .6))[..., None]
al = np.maximum(al, 0); im = np.where((al < 1)[..., None], im * al[..., None], im); al = np.maximum(al, sh)
for x in range(110, 720, 97): ball(im, x, 17, 5.5, STEEL * 1.15); ball(im, x, 479, 5.5, STEEL * 1.15)
for y in range(104, 420, 72): ball(im, 49, y, 5.5, STEEL * 1.15); 
def plate(x0, y0, x1, y1, c=1.0, wide=7):
    global al
    d = rrect(x0, y0, x1, y1, 5); s = rrect(x0 + 5, y0 + 6, x1 + 5, y1 + 6, 5); m = s > 0
    im[m] *= .55; al[m] = np.maximum(al[m], .45); m = d > 0; im[m] = STEEL * c * (1 + rng.normal(0, .02, (H, Wd)))[m][:, None]; al[m] = 1
    gy, gx = np.gradient(d); e = np.clip(1 - np.abs(d - wide / 2) / (wide / 2), 0, 1); im[m] = np.clip(im[m] * (1 + ((gx * .6 + gy * .8) * e * .7)[m][:, None]), 0, 255)
for y in (86, 330):
    plate(724, y, 792, y + 76, 1.02)
    for q in range(4): plate(738, y + 6 + q * 17, 758, y + 20 + q * 17, 1.2, 14)
    ball(im, 778, y + 16, 6, STEEL * 1.2); ball(im, 778, y + 60, 6, STEEL * 1.2)
plate(2, 236, 86, 258, 1.1, 20); plate(56, 220, 78, 274, 1.16, 20); ball(im, 67, 247, 10, STEEL * 1.3)
al[hole > 0] = 0; im[hole > 0] = 0; edge = (hole > -1) & (hole <= 0); al[edge] = 1
save(im, 'window.png', al)
