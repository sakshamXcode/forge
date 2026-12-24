"""White marble with fine gold veins (public/img/marble.webp) - Forge's surface texture, drawn from noise."""
from pathlib import Path

import cv2
import numpy as np

W, H = 1920, 1200
rng = np.random.default_rng(11)


def noise(cell, seed_scale=1.0):
    g = rng.random((H // cell + 3, W // cell + 3)).astype(np.float32)
    return cv2.resize(g, (W + 2 * cell, H + 2 * cell), interpolation=cv2.INTER_CUBIC)[cell:cell + H, cell:cell + W] * seed_scale


def fbm(cell, octaves=5):
    out, amp, tot = np.zeros((H, W), np.float32), 1.0, 0.0
    for _ in range(octaves):
        out += amp * noise(max(2, cell))
        tot += amp
        amp *= .5
        cell //= 2
    return out / tot


y, x = np.mgrid[0:H, 0:W].astype(np.float32)
warp = fbm(520, 6)
warp2 = fbm(300, 6)


def veins(angle, freq, width, wobble):
    t = (x * np.cos(angle) + y * np.sin(angle)) / W * freq + wobble * (warp - .5) + .35 * wobble * (warp2 - .5)
    d = np.abs(t - np.round(t)) / freq * W
    return np.exp(-(d / width) ** 1.15)


presence = np.clip((fbm(420, 4) - .44) * 5, 0, 1)
main = veins(.98, 1.7, 2.6, 1.15) * (.25 + .75 * presence)
fine = veins(.62, 3.4, 1.1, 1.5) * np.clip((fbm(360, 4) - .47) * 6, 0, 1) * .6 + veins(1.35, 2.3, 1.0, 1.7) * np.clip((fbm(300, 4) - .5) * 6, 0, 1) * .5
smoke = cv2.GaussianBlur(main + fine, (0, 0), 34)
base = 253.5 - 9 * np.clip(fbm(640, 5) - .45, 0, 1) * 2 - smoke * 42
gold = np.dstack([np.full((H, W), v, np.float32) for v in (74, 162, 200)])  # BGR
a = np.clip(main * .72 + fine * .6, 0, .82)[..., None]
img = np.dstack([base - 3.5, base - .8, base]) * (1 - a) + (gold + 46 * (warp2[..., None] - .3)) * a
out = Path(__file__).resolve().parents[2] / "public" / "img" / "marble.webp"
cv2.imwrite(str(out), np.clip(img, 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 78])
print(out.name, out.stat().st_size // 1024, "KB")
