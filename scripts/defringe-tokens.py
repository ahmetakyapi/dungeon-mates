#!/usr/bin/env python3
"""Remove the white sticker border from the painted monster tokens.

The source paintings (credits: public/art/CREDITS.md) come as die-cut stickers:
a 3-8 px pure white rim around the figure. On the game's dark floors that rim
reads as a cheap cut-out. This pass

  1. flood-fills from the transparent background through near-white,
     low-saturation pixels (at most MAX_DEPTH px deep) and clears them,
  2. pulls the colour of the new 1-2 px boundary from the pixels just inside
     it (colour decontamination: no light halo left in the anti-aliasing),
  3. leaves everything else untouched.

Idempotent: a token without a white rim comes out the same. The dark outline
and the contrast lift are added at load time (src/game/renderer/EntityArt.ts).

    python3 scripts/defringe-tokens.py [public/art/tokens/mon_rat.webp ...]
"""
import glob
import sys
from collections import deque

import numpy as np
from PIL import Image

MAX_DEPTH = 10
WHITE_MIN = 226     # min(r, g, b) of a rim pixel
WHITE_SAT = 18      # max - min of a rim pixel
ALPHA_GONE = 24     # below this the pixel counts as background


def process(path: str) -> tuple[int, int]:
    im = Image.open(path).convert('RGBA')
    a = np.array(im, dtype=np.int16)
    h, w = a.shape[:2]
    rgb = a[:, :, :3]
    alpha = a[:, :, 3]
    lo = rgb.min(axis=2)
    hi = rgb.max(axis=2)
    rim = (lo >= WHITE_MIN) & ((hi - lo) <= WHITE_SAT) & (alpha >= ALPHA_GONE)
    # Semi-transparent light pixels at the outer edge belong to the rim too.
    rim |= (alpha < 200) & (alpha >= ALPHA_GONE) & (lo >= 190) & ((hi - lo) <= 30)

    gone = alpha < ALPHA_GONE
    depth = np.full((h, w), -1, dtype=np.int32)
    q: deque = deque()
    ys, xs = np.nonzero(gone)
    for y, x in zip(ys.tolist(), xs.tolist()):
        depth[y, x] = 0
        q.append((y, x))
    # Image border counts as background (the crop circle runs into it).
    for x in range(w):
        for y in (0, h - 1):
            if depth[y, x] < 0 and rim[y, x]:
                depth[y, x] = 1
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if depth[y, x] < 0 and rim[y, x]:
                depth[y, x] = 1
                q.append((y, x))
    cleared = 0
    while q:
        y, x = q.popleft()
        d = depth[y, x]
        if d >= MAX_DEPTH:
            continue
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            yy, xx = y + dy, x + dx
            if 0 <= yy < h and 0 <= xx < w and depth[yy, xx] < 0 and rim[yy, xx]:
                depth[yy, xx] = d + 1
                q.append((yy, xx))
    removed = (depth > 0) & rim
    cleared = int(removed.sum())
    alpha[removed] = 0

    # Decontaminate the new edge: distance from background, then pull colour
    # from the ring 3 px inside.
    bg = alpha < ALPHA_GONE
    dist = np.full((h, w), 99, dtype=np.int32)
    dist[bg] = 0
    q = deque(zip(*np.nonzero(bg)))
    while q:
        y, x = q.popleft()
        d = dist[y, x]
        if d >= 4:
            continue
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            yy, xx = y + dy, x + dx
            if 0 <= yy < h and 0 <= xx < w and dist[yy, xx] > d + 1:
                dist[yy, xx] = d + 1
                q.append((yy, xx))
    lum = rgb[:, :, 0] * 0.3 + rgb[:, :, 1] * 0.59 + rgb[:, :, 2] * 0.11
    fixed = 0
    edge_y, edge_x = np.nonzero((dist >= 1) & (dist <= 2))
    for y, x in zip(edge_y.tolist(), edge_x.tolist()):
        y0, y1 = max(0, y - 3), min(h, y + 4)
        x0, x1 = max(0, x - 3), min(w, x + 4)
        inner = (dist[y0:y1, x0:x1] >= 3) & (dist[y0:y1, x0:x1] < 99) | (dist[y0:y1, x0:x1] == 99)
        inner &= alpha[y0:y1, x0:x1] >= ALPHA_GONE
        if not inner.any():
            continue
        ref = rgb[y0:y1, x0:x1][inner]
        ref_lum = lum[y0:y1, x0:x1][inner].mean()
        if lum[y, x] > ref_lum + 28:
            rgb[y, x] = ref.mean(axis=0)
            fixed += 1
    out = np.dstack([rgb, alpha]).clip(0, 255).astype(np.uint8)
    Image.fromarray(out, 'RGBA').save(path, 'WEBP', quality=92, method=6)
    return cleared, fixed


# Pass 2 (wave 10): what pass 1 left. Its flood stops after MAX_DEPTH px and
# only walks near-pure white, so three things survived and read as "white
# jagged fringes" in play and on the landing bestiary:
#   - deep sticker-white wedges that reach in from the outside between legs,
#     arms and crown spikes (spider queen, Karanmir),
#   - cream / light-grey specks along the outer edge (phantom, ghosts),
#   - pale semi-transparent anti-aliasing round the cut.
# A light, low-saturation component that touches the background is taken
# when it is paper (near pure white, mean min channel >= SEAM_MIN_PURE, and
# small next to the figure: bone-white skulls stay) or a thin fringe (no
# pixel deeper than SEAM_THIN from the background): its outer SEAM_CLEAR px
# become transparent, anything deeper is repainted as a dark seam in the
# colour of the nearest painted pixel (a gap between two legs reads as
# shadow, not as paper). Light areas enclosed by paint (eyes, highlights,
# bone) do not touch the background, and a broad pale highlight that reaches
# the edge is neither paper nor thin: both stay. Running it again is safe:
# taken components are gone or dark, skipped ones are skipped again.
SEAM_LO = 172       # min(r, g, b) of a seam pixel
SEAM_SAT = 72       # max - min of a seam pixel (cream counts)
SEAM_CLEAR = 3      # px from the background that go transparent
SEAM_DARK = 0.42    # deeper seam pixels: nearest paint colour times this
PAPER_LO = 200      # paper (sticker white): min channel ...
PAPER_SAT = 40      # ... and spread, a stricter mask than the fringe one
SEAM_MIN_PURE = 232 # a paper component's mean min channel
SEAM_MAX_SHARE = 0.02  # ... and at most this share of the painted area (a white skull is not paper)
SEAM_THIN = 4       # a non-paper component is a fringe if no pixel is deeper than this


def seams(path: str) -> tuple[int, int]:
    from scipy import ndimage  # only this pass needs it

    im = Image.open(path).convert('RGBA')
    a = np.array(im, dtype=np.float32)
    rgb = a[:, :, :3]
    alpha = a[:, :, 3]
    lo = rgb.min(axis=2)
    hi = rgb.max(axis=2)
    bg = alpha < ALPHA_GONE
    light = (lo >= SEAM_LO) & ((hi - lo) <= SEAM_SAT) & ~bg
    # Pale, half-transparent edge pixels are part of the cut, whatever their hue.
    pale = (alpha < 200) & ~bg & (lo >= 150) & ((hi - lo) <= 60)
    near_bg = ndimage.binary_dilation(bg, iterations=2)
    dist = ndimage.distance_transform_edt(~bg)
    eight = np.ones((3, 3), dtype=bool)
    painted_area = max(1, int((~bg).sum()))
    # Thin fringes: light or pale components touching the background, nowhere deep.
    lab, n = ndimage.label(light | pale, structure=eight)
    thin = np.zeros_like(bg)
    if n:
        ids = np.unique(lab[near_bg & (lab > 0)])
        ids = ids[ids > 0]
        if ids.size:
            deepest = np.asarray(ndimage.maximum(dist, lab, ids))
            thin = np.isin(lab, ids[deepest <= SEAM_THIN])
    # Paper: near pure white components touching the background, small next to the figure.
    paper_mask = (lo >= PAPER_LO) & ((hi - lo) <= PAPER_SAT) & ~bg
    plab, pn = ndimage.label(paper_mask, structure=eight)
    paper = np.zeros_like(bg)
    if pn:
        ids = np.unique(plab[near_bg & (plab > 0)])
        ids = ids[ids > 0]
        if ids.size:
            mean_lo = np.asarray(ndimage.mean(lo, plab, ids))
            size = np.asarray(ndimage.sum(paper_mask, plab, ids))
            paper = np.isin(plab, ids[(mean_lo >= SEAM_MIN_PURE) & (size <= painted_area * SEAM_MAX_SHARE)])
    sel = thin | paper
    clear = sel & (dist <= SEAM_CLEAR)
    deep = paper & ~clear
    alpha[clear] = 0
    painted = ~bg & ~sel
    if deep.any() and painted.any():
        _, (iy, ix) = ndimage.distance_transform_edt(~painted, return_indices=True)
        rgb[deep] = rgb[iy[deep], ix[deep]] * SEAM_DARK
    out = np.dstack([rgb, alpha]).clip(0, 255).astype(np.uint8)
    Image.fromarray(out, 'RGBA').save(path, 'WEBP', quality=92, method=6)
    return int(clear.sum()), int(deep.sum())


def main() -> None:
    files = sys.argv[1:] or sorted(glob.glob('public/art/tokens/mon_*.webp'))
    for f in files:
        cleared, fixed = process(f)
        cut, dark = seams(f)
        print(f'{f}: rim {cleared} px cleared, {fixed} edge px decontaminated, seam {cut} cut / {dark} darkened')


if __name__ == '__main__':
    main()
