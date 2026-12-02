"""A wide test picture for "One across all": sky, sun and three mountain ridges, 8640 x 2780."""
import math
import sys

from PIL import Image, ImageDraw

W, H = 8640, 2780
img = Image.new("RGB", (W, H))
d = ImageDraw.Draw(img)
for y in range(H):
    t = y / H
    d.line([(0, y), (W, y)], fill=(int(30 + 200 * t), int(40 + 120 * t), int(90 + 60 * t)))
d.ellipse([W * 0.62 - 260, H * 0.42 - 260, W * 0.62 + 260, H * 0.42 + 260], fill=(255, 214, 150))
for i, (col, base, amp) in enumerate([((70, 60, 110), 0.62, 0.16), ((45, 38, 80), 0.74, 0.12), ((22, 18, 40), 0.86, 0.08)]):
    pts = [(0, H)]
    for x in range(0, W + 40, 40):
        y = H * base - amp * H * (0.5 + 0.5 * math.sin(x / (700 + 300 * i) + i)) * (0.6 + 0.4 * math.sin(x / 2300 + i * 2))
        pts.append((x, y))
    pts.append((W, H))
    d.polygon(pts, fill=col)
# Faint grid every 1000 px so continuity across screens is easy to check.
for x in range(0, W, 1000):
    d.line([(x, 0), (x, H)], fill=(255, 255, 255), width=3)
img.save(sys.argv[1], quality=88)
