"""Bake public/img/ripples.webp: a seamless 512 px tile of soft noise (R swell, G ripple, B glitter) for the golden water in earth.js."""
from pathlib import Path

import numpy as np
from PIL import Image

N = 512
rng = np.random.default_rng(3)


def field(lo, hi, power):
    """Noise with waves between lo and hi per tile; built in frequency space, so it wraps perfectly."""
    fx, fy = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N)
    r = np.hypot(fx, fy)
    amp = np.where((r >= lo) & (r <= hi), 1 / np.maximum(r, 1) ** power, 0)
    f = np.fft.ifft2(amp * np.exp(2j * np.pi * rng.random((N, N)))).real
    f = (f - f.mean()) / f.std()
    return np.clip(127.5 + f * 42, 0, 255)


out = Path(__file__).resolve().parents[2] / "public" / "img" / "ripples.webp"
Image.fromarray(np.dstack([field(2, 40, 1.9), field(6, 90, 1.7), field(40, 200, .4)]).astype(np.uint8)).save(out, quality=92, method=6)
print(out.name, out.stat().st_size // 1024, "KB")
