"""Contact sheets of the pictures of scripts/menu-check.js --shots: python sheet.py <folder> <out> [part of a name, ...]"""
import glob, os, sys
from PIL import Image, ImageDraw
src, out = sys.argv[1], sys.argv[2]
names = sorted(glob.glob(os.path.join(src, "*.jpg")), key=os.path.getmtime)
if len(sys.argv) > 3:
    names = [n for n in names if any(x in os.path.basename(n) for x in sys.argv[3].split(","))]
os.makedirs(out, exist_ok=True)
W, H, C = 640, 360, 3
for s in range(0, len(names), C * C):
    sheet = Image.new("RGB", (W * C, (H + 20) * C), "#111")
    draw = ImageDraw.Draw(sheet)
    for i, n in enumerate(names[s:s + C * C]):
        x, y = (i % C) * W, (i // C) * (H + 20)
        sheet.paste(Image.open(n).resize((W, H), Image.LANCZOS), (x, y + 20))
        draw.text((x + 6, y + 4), os.path.basename(n)[:-4], fill="#fff")
    f = os.path.join(out, f"sheet-{s // (C * C):02d}.jpg")
    sheet.save(f, quality=85)
    print(f, len(names[s:s + C * C]))
