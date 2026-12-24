"""Bake public/img/earth.webp for the planet behind every page (public/earth.js).

    python tools/media/earth.py <land-50m.json from npm world-atlas> <earth-topology.png from npm three-globe>

R  distance to the coast (128 = shoreline, brighter = inland)     G  height of the land     (equirectangular, 4096 x 2048)
Coastlines: Natural Earth, public domain. Elevation: NASA, public domain.
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

W, H, S = 4096, 2048, 2
Image.MAX_IMAGE_PIXELS = None
topo = json.loads(Path(sys.argv[1]).read_text("utf8"))
sx, sy = topo["transform"]["scale"]
tx, ty = topo["transform"]["translate"]
arcs = [np.cumsum(np.array(a, np.float64), 0) * [sx, sy] + [tx, ty] for a in topo["arcs"]]


def ring(idx):
    pts = [(arcs[i] if i >= 0 else arcs[~i][::-1]) for i in idx]
    p = np.concatenate([pts[0]] + [q[1:] for q in pts[1:]]).copy()
    step = np.diff(p[:, 0])
    wrap = np.where(np.abs(step) > 180, -np.sign(step) * 360, 0) * (p[1:, 1] > -85)  # keep rings that cross the date line in one piece
    p[1:, 0] += np.cumsum(wrap)
    return np.stack([(p[:, 0] + 180) / 360 * W * S, (90 - p[:, 1]) / 180 * H * S], 1).round().astype(np.int32)


mask = np.zeros((H * S, W * S), np.uint8)
for g in topo["objects"]["land"]["geometries"]:
    for poly in (g["arcs"] if g["type"] == "MultiPolygon" else [g["arcs"]]):
        m = [ring(r) for r in poly]
        xs = np.concatenate([r[:, 0] for r in m])
        for off in (-W * S, 0, W * S):  # the part beyond one edge of the map appears on the other
            if xs.max() + off > 0 and xs.min() + off < W * S:
                cv2.fillPoly(mask, [r + [off, 0] for r in m], 255)  # even-odd: inland seas stay water
wide = np.hstack([mask[:, -256:], mask, mask[:, :256]])  # wrap around the date line before measuring distance
d = cv2.distanceTransform(wide, cv2.DIST_L2, 5) - cv2.distanceTransform(255 - wide, cv2.DIST_L2, 5)
d = cv2.resize(d[:, 256:-256], (W, H), interpolation=cv2.INTER_AREA) / S
sdf = np.clip(128 + 127 * np.sign(d) * (np.abs(d) / 48) ** .6, 0, 255)  # fine steps near the shore, coarse far away

h = np.array(Image.open(sys.argv[2]).convert("L").resize((W, H), Image.LANCZOS)).astype(np.float32)
h = cv2.GaussianBlur(h, (0, 0), 1.1) * (sdf > 126)
out = Path(__file__).resolve().parents[2] / "public" / "img" / "earth.webp"
Image.fromarray(np.dstack([sdf, h, np.zeros_like(h)]).astype(np.uint8)).save(out, quality=88, method=6, exact=True)
print(out.name, out.stat().st_size // 1024, "KB", "land", round(float((mask > 0).mean()), 3), "max height", h.max())
