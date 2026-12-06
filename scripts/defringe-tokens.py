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


def main() -> None:
    files = sys.argv[1:] or sorted(glob.glob('public/art/tokens/mon_*.webp'))
    for f in files:
        cleared, fixed = process(f)
        print(f'{f}: rim {cleared} px cleared, {fixed} edge px decontaminated')


if __name__ == '__main__':
    main()
