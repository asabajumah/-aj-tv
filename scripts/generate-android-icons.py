#!/usr/bin/env python3
"""Generate AJ TV Android launcher icons from the exact in-app AJ TV logo."""
from pathlib import Path
import sys
from PIL import Image, ImageOps

root = Path(__file__).resolve().parents[1]
source = root / "public/icons/aj-tv-radio.png"
if not source.exists():
    raise SystemExit(f"Official AJ TV logo not found: {source}")
logo = Image.open(source).convert("RGBA")
res = Path(sys.argv[1])
BG = (6, 16, 43, 255)

def make_icon(size, inset=0.84, circular=False):
    canvas = Image.new("RGBA", (size, size), BG)
    max_side = int(size * inset)
    fitted = ImageOps.contain(logo, (max_side, max_side), method=Image.Resampling.LANCZOS)
    canvas.alpha_composite(fitted, ((size-fitted.width)//2, (size-fitted.height)//2))
    if circular:
        mask = Image.new("L", (size, size), 0)
        from PIL import ImageDraw
        ImageDraw.Draw(mask).ellipse((0, 0, size-1, size-1), fill=255)
        canvas.putalpha(mask)
    return canvas

for density, size in {"mdpi":48,"hdpi":72,"xhdpi":96,"xxhdpi":144,"xxxhdpi":192}.items():
    folder = res / f"mipmap-{density}"
    folder.mkdir(parents=True, exist_ok=True)
    make_icon(size).save(folder / "ic_launcher.png")
    make_icon(size, circular=True).save(folder / "ic_launcher_round.png")

# Android adaptive foreground: override Capacitor's default robot vector.
# drawable-v24 has higher priority than drawable on Android 7+; leaving
# ic_launcher_foreground.xml here would silently replace our PNG with the robot.
drawable_v24 = res / "drawable-v24"
drawable_v24.mkdir(parents=True, exist_ok=True)
robot_vector = drawable_v24 / "ic_launcher_foreground.xml"
if robot_vector.exists():
    robot_vector.unlink()
make_icon(432, inset=0.70).save(drawable_v24 / "ic_launcher_foreground.png")

values = res / "values"
values.mkdir(parents=True, exist_ok=True)
colors = values / "colors.xml"
content = colors.read_text(encoding="utf-8") if colors.exists() else '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n</resources>\n'
import re
if 'name="aj_icon_background"' in content:
    content = re.sub(r'<color name="aj_icon_background">.*?</color>', '<color name="aj_icon_background">#06102B</color>', content)
else:
    content = content.replace("</resources>", '    <color name="aj_icon_background">#06102B</color>\n</resources>')
colors.write_text(content, encoding="utf-8")

adaptive = res / "mipmap-anydpi-v26"
adaptive.mkdir(parents=True, exist_ok=True)
xml = '''<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/aj_icon_background"/>
    <foreground android:drawable="@drawable/ic_launcher_foreground"/>
</adaptive-icon>
'''
(adaptive / "ic_launcher.xml").write_text(xml, encoding="utf-8")
(adaptive / "ic_launcher_round.xml").write_text(xml, encoding="utf-8")
print(f"Generated all launcher icon densities from {source}")
