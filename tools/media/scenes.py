"""Turn two sunset clips into Forge's three background scenes (media/, never committed).

    python tools/media/scenes.py <wide lake clip> <vertical silhouette clip> [--only lake|stand|walk] [--preview]

lake.mp4   wide seamless loop (hero panels, Focus mode)      stand.mp4  9:16 loop of the silhouette (Fuel opening)
walk.mp4   9:16, turns and walks into the lens until black (Fuel ending)          + a .jpg poster for each

The grade maps brightness onto a metal palette (bronze > gold > ivory), so the silhouettes stay dark, the sky
turns to light, and phone-video compression noise disappears into the gradient.
"""
import argparse
import shutil
import subprocess
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "media"
FFMPEG = shutil.which("ffmpeg") or next((str(p) for p in (Path.home() / "AppData/Local/Microsoft/WinGet/Packages").glob("Gyan.FFmpeg*/**/ffmpeg.exe")), "ffmpeg")

PALETTES = {
    "flame": [(0, "050304"), (.10, "0c0506"), (.24, "4a0f02"), (.38, "b32a00"), (.52, "ff4d00"), (.68, "ff8200"), (.84, "ffb400"), (1, "fff1c4")],
    "gold": [(0, "1d1408"), (.10, "2e200b"), (.22, "6b4a15"), (.34, "b0842c"), (.48, "dcb457"), (.64, "f3da98"), (.80, "fdf2d6"), (1, "fffefa")],
}
STOPS = PALETTES["gold"]


def lut():
    xs = [s[0] * 255 for s in STOPS]
    cols = np.array([[int(h[i:i + 2], 16) for i in (4, 2, 0)] for _, h in STOPS], np.float32)  # BGR
    return np.stack([np.interp(np.arange(256), xs, cols[:, c]) for c in range(3)], 1).astype(np.float32)


LUT = lut()
RNG = np.random.default_rng(7)
GRAIN = [cv2.GaussianBlur(RNG.normal(0, 1, (1536, 1920)).astype(np.float32), (0, 0), .8) for _ in range(6)]


def grade(f, i, lo, hi, amount=.80):
    f = f.astype(np.float32)
    y = cv2.cvtColor(f / 255, cv2.COLOR_BGR2GRAY) * 255
    n = np.clip((y - lo) / (hi - lo), 0, 1) ** .92 * 255
    k = n.astype(np.int32)
    fr = (n - k)[..., None]
    mapped = LUT[k] * (1 - fr) + LUT[np.minimum(k + 1, 255)] * fr  # interpolated: no banding
    out = mapped * amount + np.clip((f - y[..., None]) * 1.5 + n[..., None], 0, 255) * (1 - amount)
    h, w = f.shape[:2]
    small = cv2.resize(np.maximum(mapped - 120, 0), (w // 8, h // 8), interpolation=cv2.INTER_AREA)
    glow = cv2.resize(cv2.GaussianBlur(small, (0, 0), w / 336), (w, h), interpolation=cv2.INTER_LINEAR)  # bloom from the sky
    out = 255 - (255 - np.clip(out, 0, 255)) * (255 - np.clip(glow * .62, 0, 255)) / 255
    return np.clip(out + GRAIN[i % 6][:h, :w, None] * 2.2, 0, 255).astype(np.uint8)


def read(src, t0, t1, crop, size, fps=30):
    """Denoised, cropped, upscaled frames as a list."""
    w, h, x, y = crop
    vf = f"crop={w}:{h}:{x}:{y},hqdn3d=8:6:22:22,scale={size[0]}:{size[1]}:flags=bicubic,smartblur=2.2:.8:12,fps={fps}"  # no sharpening: it drew rings around every branch
    p = subprocess.Popen([FFMPEG, "-v", "error", "-ss", str(t0), "-t", str(t1 - t0), "-i", str(src), "-vf", vf, "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], stdout=subprocess.PIPE)
    n = size[0] * size[1] * 3
    frames = []
    while len(b := p.stdout.read(n)) == n:
        frames.append(np.frombuffer(b, np.uint8).reshape(size[1], size[0], 3))
    return frames


def write(name, frames, size, crf, fps=30):
    OUT.mkdir(exist_ok=True)
    p = subprocess.Popen([FFMPEG, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{size[0]}x{size[1]}", "-r", str(fps), "-i", "-", "-an",
                          "-c:v", "libx264", "-preset", "medium", "-crf", str(crf), "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(OUT / f"{name}.mp4")], stdin=subprocess.PIPE)
    poster = None
    for i, f in enumerate(frames):
        if poster is None:
            poster = f
        p.stdin.write(f.tobytes())
    p.stdin.close()
    p.wait()
    cv2.imwrite(str(OUT / f"{name}.jpg"), poster, [cv2.IMWRITE_JPEG_QUALITY, 86])
    print(f"{name}.mp4 {(OUT / f'{name}.mp4').stat().st_size / 1e6:.1f} MB", flush=True)


def lake(src):
    """The open water only (the shot swings to a dark tower block earlier on), played there and back: it slows down before it turns, so nobody sees a seam."""
    size = (1600, 700)
    fr = read(src, 19.3, 26.6, (1180, 516, 0, 22), size)
    n = 22 * 24

    def at(i):
        x = (len(fr) - 1) * (1 - np.cos(2 * np.pi * i / n)) / 2
        k = min(int(x), len(fr) - 2)
        return cv2.addWeighted(fr[k], 1 - (x - k), fr[k + 1], x - k, 0)

    write("lake", (grade(at(i), i, 12, 146) for i in range(n)), size, 25, 24)


def stand(src):
    size = (810, 1440)
    fr = read(src, 3.4, 8.3, (560, 996, 0, 150), size, 24)
    write("stand", (grade(f, i, 12, 205) for i, f in enumerate(fr + fr[-2:0:-1])), size, 25, 24)  # there and back = seamless


def walk(src):
    size = (810, 1440)
    fr = read(src, 8.9, 13.2, (560, 996, 0, 150), size, 30)

    def gen():
        n = len(fr)
        for i, f in enumerate(fr):
            k = max(0, (i - (n - 26)) / 25)  # last 0.9 s: push into the silhouette and fall to black
            if k:
                z = 1 + 1.9 * k * k
                cx, cy = size[0] * .36, size[1] * .62
                f = cv2.warpAffine(f, np.float32([[z, 0, cx - z * cx], [0, z, cy - z * cy]]), size, flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
            g = grade(f, i, 12, 205)
            yield (g * (1 - k ** 2.4)).astype(np.uint8) if k else g
        for _ in range(4):
            yield np.zeros((size[1], size[0], 3), np.uint8)
    write("walk", gen(), size, 24, 30)


def cheers(src):
    """Short selfie clip for "day complete": mirrored back so text reads, kept natural, played there and back."""
    import importlib.util
    import sys
    spec = importlib.util.spec_from_file_location("portraits", Path(__file__).with_name("portraits.py"))
    P = importlib.util.module_from_spec(spec)
    argv, sys.argv = sys.argv, ["x"]
    spec.loader.exec_module(P)
    sys.argv = argv
    size = (720, 1280)
    fr = [f[:, ::-1] for f in read(src, 0, 2.35, (480, 853, 0, 5), size, 24)]
    write("cheers", (P.relight(cv2.cvtColor(np.ascontiguousarray(f), cv2.COLOR_BGR2RGB), {"lift": 1.12, "sat": .9})[..., ::-1].copy() for f in fr + fr[-2:0:-1]), size, 24, 24)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("lake")
    ap.add_argument("silhouette")
    ap.add_argument("--cheers", help="optional third clip")
    ap.add_argument("--only")
    a = ap.parse_args()
    for name, fn, src in (("lake", lake, a.lake), ("stand", stand, a.silhouette), ("walk", walk, a.silhouette)):
        if not a.only or a.only == name:
            fn(src)
    if a.cheers and a.only in (None, "cheers"):
        cheers(a.cheers)
