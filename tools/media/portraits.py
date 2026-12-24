"""Prepare the learner's own photos for Forge's white and gold look (all local; output in media/p, never committed).

    python tools/media/portraits.py <folder with photos> media/portraits.spec.json [id ...]

Every photo becomes <id>.jpg (for the Fuel stories) and, with "head", <id>-cut.webp: the person without the background,
in natural light, with the head at the same size in every picture. Where the head sits goes into media/p/cuts.json, so the
pages can place all of them alike. Only light, colour, background and crop change; the person never does.

spec: [{"id": "mile", "file": "p09.jpg", "flip": true, "head": [113, 677, 327], "base": 1200, "skin": true}]
  head  top of the hair, chin and middle of the face, in pixels of the original     base   cut the body here (pixels)
  flip  mirror selfies back so text on clothes reads properly                        skin   0-1: how far to undo coloured light
  cheek [x, y, radius] of lit skin, when the face is tilted or partly in shadow      expose 0-1: how far to correct the brightness
  tint  last correction per colour, black: deepen the shadows again
  lift  brighten dark photos (1 = as it is)     cool  0-1: turn blue light into gold  erase  small text overlays to paint out
"""
import json
import os
import sys
from pathlib import Path

os.environ.setdefault("OMP_NUM_THREADS", "4")  # leave the computer usable while the model runs
import cv2
import numpy as np
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "media" / "p"
HEAD = 300  # pixels from hair to chin in every cut-out
SKIN = np.float32([174, 127, 104])  # the learner's skin in neutral light (measured in the evenly lit mirror photo)


def matte(rgb, cache):
    if cache.exists():
        return np.array(Image.open(cache).convert("L")).astype(np.float32) / 255
    from rembg import new_session, remove
    global _S
    if "_S" not in globals():
        _S = new_session("birefnet-general-lite")
    m = remove(Image.fromarray(rgb), session=_S, only_mask=True, post_process_mask=False)
    cache.parent.mkdir(parents=True, exist_ok=True)
    m.save(cache)
    return np.array(m).astype(np.float32) / 255


def to_linear(x):
    return (np.clip(x, 0, 255) / 255) ** 2.2


def to_screen(x):
    return 255 * np.clip(x, 0, None) ** (1 / 2.2)


def relight(rgb, p, face=None):
    """Take coloured light out of the picture, open the shadows, and finish everything with the same warm white."""
    x = to_linear(rgb.astype(np.float32))
    if p.get("skin") and face is not None:
        now = np.float32([np.median(x[..., k][face]) for k in range(3)])
        gain = to_linear(SKIN) / np.maximum(now, 1e-3)
        light = gain.mean()
        x = x * (1 + (gain / light - 1) * p["skin"]) * light ** p.get("expose", .7)
    y = to_screen(x) / 255
    lift = p.get("lift", 1.0)
    y = np.clip(y, 0, None) ** (1 / lift)
    y = np.where(y > .8, .8 + (1 - np.exp(-(y - .8) / .2)) * .2, y)  # bright spots roll off instead of burning out
    if p.get("cool"):
        hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32)  # judged on the original, where the blue is strongest
        blue = np.clip(1.5 - np.abs(hsv[..., 0] - 116) / 24, 0, 1) * np.clip(hsv[..., 1] / 255 * 3 - .35, 0, 1) * np.clip(hsv[..., 2] / 60, 0, 1)
        g = (y @ np.float32([.30, .52, .18]))[..., None]
        gold = np.clip(np.concatenate([g * 1.34 + .03, g * 1.08 + .01, g * .60], 2), 0, 1)
        m = np.clip(cv2.GaussianBlur(blue, (0, 0), 1.6) * p["cool"] * 1.25, 0, 1)[..., None]
        y = y * (1 - m) + gold * m
    g = (y @ np.float32([.30, .59, .11]))[..., None]
    y = g + (y - g) * p.get("sat", .94)
    y = y * (1 - .05) + .05 * (g * np.float32([1.05, 1.0, .88]))  # one shared warmth
    y = y * np.float32(p.get("tint", [1, 1, 1]))
    y = y - p.get("black", 0) * np.clip(1 - y * 4, 0, 1)  # keep black black after brightening
    y = y + .07 * (y - .5) * (1 - np.abs(2 * np.clip(y, 0, 1) - 1))
    return np.clip(y * 255, 0, 255).astype(np.uint8)


def crisp(rgb, scale):
    big = cv2.resize(rgb, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_LANCZOS4)
    return cv2.addWeighted(big, 1.3, cv2.GaussianBlur(big, (0, 0), 1.3), -.3, 0)


def main():
    from pymatting import estimate_foreground_ml
    src, spec = Path(sys.argv[1]), json.loads(Path(sys.argv[2]).read_text("utf8"))
    only = set(sys.argv[3:])
    OUT.mkdir(parents=True, exist_ok=True)
    index = OUT / "cuts.json"
    cuts = json.loads(index.read_text("utf8")) if index.exists() else {}
    for p in spec:
        if only and p["id"] not in only:
            continue
        im = np.array(ImageOps.exif_transpose(Image.open(src / p["file"])).convert("RGB"))
        for x, y, w, h in p.get("erase", []):
            mask = np.zeros(im.shape[:2], np.uint8)
            box = im[y:y + h, x:x + w].max(axis=2).astype(np.int16)
            mask[y:y + h, x:x + w] = cv2.dilate((box > np.median(box) + 14).astype(np.uint8) * 255, np.ones((5, 5), np.uint8))
            im = cv2.inpaint(im, mask, 5, cv2.INPAINT_TELEA)
        a, face = None, None
        if p.get("head"):
            top, chin, cx = p["head"]
            a = matte(im, src / "matte" / f"{Path(p['file']).stem}.png")
            if a.shape != im.shape[:2]:
                a = cv2.resize(a, im.shape[1::-1], interpolation=cv2.INTER_CUBIC)
            n, lab, st, _ = cv2.connectedComponentsWithStats((a > .5).astype(np.uint8))
            if n > 2:  # keep the person, drop stray bits
                a = a * cv2.dilate((lab == 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])).astype(np.uint8), np.ones((9, 9), np.uint8))
            a = np.clip((a - .06) / .88, 0, 1)
            hh = chin - top
            yy, xx = np.mgrid[:im.shape[0], :im.shape[1]]  # cheeks and nose, away from hair, glasses and beard
            face = (np.abs(xx - cx) < hh * .20) & (yy > top + hh * .60) & (yy < top + hh * .78) & (a > .95)
            if p.get("cheek"):
                face = np.hypot(xx - p["cheek"][0], yy - p["cheek"][1]) < p["cheek"][2]
        lit = relight(im, p, face)
        if p.get("flip"):
            lit = lit[:, ::-1].copy()
        Image.fromarray(crisp(lit, min(1.35, 1600 / max(lit.shape[:2])))).save(OUT / f"{p['id']}.jpg", quality=88, optimize=True)
        if a is not None:
            if p.get("flip"):
                a, cx = a[:, ::-1].copy(), im.shape[1] - cx
            base = min(p.get("base", im.shape[0]), im.shape[0])
            lit, a = lit[:base], a[:base]
            fore = np.clip(estimate_foreground_ml(lit.astype(np.float64) / 255, a.astype(np.float64)) * 255, 0, 255).astype(np.uint8)  # no old background in the hair
            ys, xs = np.where(a > .04)
            t, l, r = max(0, ys.min() - 2), max(0, xs.min() - 2), min(a.shape[1], xs.max() + 3)
            k = HEAD / hh
            f = crisp(fore[t:, l:r], k)
            m = np.clip(cv2.resize(a[t:, l:r], f.shape[1::-1], interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC), 0, 1)
            fade = np.linspace(0, 1, max(8, int(f.shape[1] * .13)), dtype=np.float32)
            fade = fade * fade * (3 - 2 * fade)
            if l == 0 and (a[:, 0] > .5).mean() > .04:  # the photo cuts the body off here: let it melt away instead of ending in a straight line
                m[:, :len(fade)] *= fade
            if r >= a.shape[1] and (a[:, -1] > .5).mean() > .04:
                m[:, -len(fade):] *= fade[::-1]
            Image.fromarray(np.dstack([f, (m * 255).astype(np.uint8)])).save(OUT / f"{p['id']}-cut.webp", quality=90, method=6)
            cuts[p["id"]] = {"w": f.shape[1], "h": f.shape[0], "x": round((cx - l) * k), "y": round((top - t) * k)}
        print(p["id"], cuts.get(p["id"], ""), flush=True)
    now = json.loads(index.read_text("utf8")) if index.exists() else {}  # several runs may work side by side
    index.write_text(json.dumps({**now, **{k: v for k, v in cuts.items() if not only or k in only}}, indent=1), "utf8")


if __name__ == "__main__":
    main()
