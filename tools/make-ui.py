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

# ================================================================ une cabine par type de navire
# Même ouverture 640×400 en (80, 48) que le hublot d'acier (la cabine du cargo) : la vue n'est jamais déformée.
Wd, H = 800, 496; Y, X = np.mgrid[0:H, 0:Wd].astype(float)

def planks(h, w, col, n, vertical=True, groove=.45):
    """lames de bois verni, veinées dans leur longueur, raccordables"""
    a, b = (h, w) if vertical else (w, h)
    v = noise(b, a, 32, 3) * .5 + noise(b, a, 64, 4) * .3 + noise(b, a, 128, 16) * .2
    v = (v.T if vertical else v)[:h, :w]
    k = np.arange(w if vertical else h); pw = len(k) / n; i = (k / pw).astype(int); f = k - i * pw
    tone = (1 + (rng.random(n) - .5) * .22)[i % n]
    line = np.where(f < 3, 1 - groove, np.where(f < 5, 1.18, 1.0))
    m = (tone * line)[None, :] if vertical else (tone * line)[:, None]
    return np.array(col, float) * ((1 + v * .24) * m)[..., None]

def blank():
    return np.zeros((H, Wd, 3)), np.zeros((H, Wd))

def lay(im, al, d, tex, up=1, wide=9):
    """pose une pièce de forme d (distance signée) : ombre portée, matière, arête éclairée"""
    gy, gx = np.gradient(d)
    sh = np.clip(np.roll(np.roll(d, 7, 0), 5, 1) / 9 + .5, 0, 1) * (d <= 0)
    im *= (1 - sh * .5)[..., None]; al[:] = np.maximum(al, sh * .55)
    a = np.clip(d + .5, 0, 1)
    e = np.clip(1 - np.abs(d - wide / 2) / (wide / 2), 0, 1) ** .6
    lit = np.clip(tex * (1 + ((gx * .6 + gy * .8) * e * .6 * up)[..., None]) + ((gx * .6 + gy * .8) * e * 36 * up)[..., None], 0, 255)
    im[:] = im * (1 - a[..., None]) + lit * a[..., None]; al[:] = np.maximum(al, a)

def paint(col, grain=.018, vary=.05):
    return np.array(col, float) * (1 + noise(H, Wd, 4, 4) * vary + rng.normal(0, grain, (H, Wd)))[..., None]

def ring(x0, y0, x1, y1, r, thick):
    """anneau rectangulaire arrondi, de l'extérieur (x0…y1) sur une épaisseur thick"""
    return np.minimum(rrect(x0, y0, x1, y1, r), -rrect(x0 + thick, y0 + thick, x1 - thick, y1 - thick, max(2, r - thick)))

def shade_glass(im, al):
    """l'ombre que le cadre porte sur le bord de la vue"""
    hole = rrect(80, 48, 720, 448, 18)
    s = np.clip(1 - np.minimum(hole, rrect(84, 56, 724, 456, 18)) / 22, 0, 1) * .55 * (hole > 0) * (al < .01)
    al[:] = np.maximum(al, s)

def screws(im, al, pts, r, col):
    for x, y in pts:
        ball(im, x, y, r, np.array(col, float)); np.maximum(al, np.clip(r + .5 - np.hypot(X - x, Y - y), 0, 1), out=al)

BRASS = (206, 166, 88)

# --- cabotier : timonerie en teck, équerres et vis de laiton
teak = planks(H, Wd, (168, 104, 56), 16, False, .16)
im, al = blank()
lay(im, al, ring(40, 10, 760, 486, 34, 44), teak, 1, 12)
lay(im, al, ring(68, 36, 732, 460, 24, 16), teak * .72, 1, 8)
brass = paint(BRASS, .02, .09)
for sx, sy in ((0, 0), (1, 0), (0, 1), (1, 1)):
    cx, cy = (42 if not sx else 758), (12 if not sy else 484); dx, dy = (1 if not sx else -1), (1 if not sy else -1)
    arm = np.maximum(rrect(min(cx, cx + dx * 108), min(cy, cy + dy * 30), max(cx, cx + dx * 108), max(cy, cy + dy * 30), 12),
                     rrect(min(cx, cx + dx * 30), min(cy, cy + dy * 108), max(cx, cx + dx * 30), max(cy, cy + dy * 108), 12))
    lay(im, al, arm, brass, 1, 8)
    screws(im, al, [(cx + dx * 16, cy + dy * 16), (cx + dx * 88, cy + dy * 15), (cx + dx * 15, cy + dy * 88)], 6.5, BRASS)
screws(im, al, [(x, y) for x in (250, 400, 550) for y in (22, 474)] + [(x, y) for x in (53, 747) for y in (178, 318)], 5, BRASS)
lay(im, al, rrect(366, 448, 434, 470, 8), brass, 1, 9); lay(im, al, rrect(390, 438, 410, 484, 9), brass, 1, 10)
shade_glass(im, al); save(im, 'window-caboteur.png', al)
S = 256; save(planks(S, S, (112, 70, 42), 5), 'wall-caboteur.png')

# --- grand cargo : carré des officiers, acajou, jonc de laiton et rideaux verts
mahog = planks(H, Wd, (132, 52, 34), 20, False, .08)
im, al = blank()
lay(im, al, ring(34, 16, 766, 484, 8, 48), mahog, 1, 16)
lay(im, al, ring(70, 38, 730, 458, 6, 11), paint(BRASS, .02, .1), 1, 7)
screws(im, al, [(x, y) for x in (56, 744) for y in (38, 462)], 7, BRASS)
for side in (0, 1):
    u = X if not side else Wd - 1 - X                      # distance au bord gauche ou droit
    t = np.clip((Y - 40) / 416, 0, 1)
    wide = 96 - 44 * np.exp(-((t - .66) / .13) ** 2) + 14 * np.clip((t - .74) / .26, 0, 1)   # drapé noué aux deux tiers
    d = np.minimum(np.minimum(58 + wide - u, u - 52), np.minimum(Y - 34, 462 + 7 * np.sin(u / 7) - Y))
    fold = np.sin((u - 52) / np.maximum(wide, 30) * 5.2 * np.pi + noise(H, Wd, 3, 3) * .8)
    green = np.array([40, 104, 80.]) * (1 + fold * .42 + rng.normal(0, .025, (H, Wd)))[..., None]
    lay(im, al, d, green, 1, 6)
    knot = 330; x0, x1 = (52, 110) if not side else (Wd - 110, Wd - 52)
    lay(im, al, rrect(x0, knot - 8, x1, knot + 9, 8), paint(BRASS, .02, .1), 1, 8)
lay(im, al, rrect(28, 22, 772, 40, 9), paint(BRASS, .02, .12), 1, 12)
screws(im, al, [(28, 31), (772, 31)], 13, BRASS)
shade_glass(im, al); save(im, 'window-grand.png', al)
v = planks(S, S, (100, 38, 26), 4, True, .1)
for i in range(4):                                          # caissons moulurés
    for y, h2 in ((12, 150), (180, 62)):
        x = i * 64 + 10
        v[y:y + 3, x:x + 44] *= .55; v[y:y + h2, x:x + 3] *= .55; v[y + h2 - 3:y + h2, x:x + 44] *= 1.5; v[y:y + h2, x + 41:x + 44] *= 1.5
save(v, 'wall-grand.png')

# --- porte-conteneurs : passerelle moderne, aluminium sombre, joints noirs et montants
alu = paint((92, 102, 114), .012, .03)
im, al = blank()
lay(im, al, ring(40, 16, 760, 480, 30, 42), alu, 1, 12)
lay(im, al, ring(70, 38, 730, 458, 20, 12), paint((24, 26, 30), .02, .03), 1, 8)
for x in (293, 507):
    lay(im, al, rrect(x - 11, 44, x + 11, 452, 3), alu * 1.05, 1, 7)
    lay(im, al, rrect(x - 3, 46, x + 3, 450, 2), paint((24, 26, 30), .02, .03), -1, 3)
screws(im, al, [(x, y) for x in range(112, 720, 96) for y in (27, 469)] + [(x, y) for x in (54, 746) for y in (96, 248, 400)], 4, (176, 184, 194))
lay(im, al, rrect(612, 462, 700, 476, 5), paint((30, 34, 40)), 1, 5)
for x, c in ((626, (255, 150, 60)), (644, (120, 220, 130)), (662, (120, 220, 130))):
    screws(im, al, [(x, 469)], 4, c)
shade_glass(im, al); save(im, 'window-conteneur.png', al)
w = np.array([188, 194, 198.]) * (1 + noise(S, S, 4, 4) * .025 + rng.normal(0, .013, (S, S)))[..., None]
for k in (0, 128):
    w[:, k:k + 2] *= .66; w[:, k + 2:k + 4] *= 1.1; w[k:k + 2] *= .66; w[k + 2:k + 4] *= 1.1
for x in (12, 116, 140, 244):
    for y in (12, 116, 140, 244): ball(w, x, y, 3.2, np.array([168, 174, 180.]), True)
save(w, 'wall-conteneur.png')
