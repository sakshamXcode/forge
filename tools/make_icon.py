"""Draw Forge's app icon (tools/forge.ico): the sidebar logo - a hammer on a black rounded square."""
from pathlib import Path
from PIL import Image, ImageDraw

S = 1024
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
d.rounded_rectangle([40, 40, S - 40, S - 40], radius=220, fill=(12, 12, 13, 255))
k = (S - 360) / 24  # 24-unit icon grid, centred with padding
o = 180
P = lambda x, y: (o + x * k, o + y * k)
w = int(2.4 * k)
for pts, col in ((((14, 4), (4, 14), (10, 20), (20, 10)), (255, 255, 255, 255)), (((14, 4), (20, 10)), (255, 255, 255, 255)), (((3, 21), (7, 17)), (228, 87, 15, 255))):
    q = [P(*p) for p in pts]
    d.line(q, fill=col, width=w, joint="curve")
    for p in (q[0], q[-1]):
        d.ellipse([p[0] - w / 2, p[1] - w / 2, p[0] + w / 2, p[1] + w / 2], fill=col)
out = Path(__file__).with_name("forge.ico")
img.save(out, sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
img.resize((256, 256), Image.LANCZOS).save(out.with_suffix(".png"))
print(out)
