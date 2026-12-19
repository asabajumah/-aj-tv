#!/usr/bin/env python3
"""Generate AJ TV branded Android launcher icons for Capacitor APK builds."""
from pathlib import Path
import re
import sys
import cairosvg
from PIL import Image

root = Path(__file__).resolve().parents[1]
svg_path = root / "public/icons/aj-tv-icon.svg"
res = Path(sys.argv[1])
svg = svg_path.read_text(encoding="utf-8")

# Standard launcher icons use the complete official AJ TV logo.
for density, size in {
    "mdpi": 48, "hdpi": 72, "xhdpi": 96,
    "xxhdpi": 144, "xxxhdpi": 192
}.items():
    folder = res / f"mipmap-{density}"
    folder.mkdir(parents=True, exist_ok=True)
    png = cairosvg.svg2png(bytestring=svg.encode(), output_width=size, output_height=size)
    (folder / "ic_launcher.png").write_bytes(png)
    (folder / "ic_launcher_round.png").write_bytes(png)

# Adaptive icon foreground: remove the baked background, then fit the AJ mark
# inside Android's central safe area so launcher masks cannot crop it.
transparent_svg = re.sub(r'<rect width="512" height="512" rx="112" fill="url\(#bg\)"/>', "", svg, count=1)
raw = cairosvg.svg2png(bytestring=transparent_svg.encode(), output_width=512, output_height=512)
mark = Image.open(__import__("io").BytesIO(raw)).convert("RGBA")
bbox = mark.getbbox()
if bbox:
    mark = mark.crop(bbox)
mark.thumbnail((300, 300), Image.Resampling.LANCZOS)
foreground = Image.new("RGBA", (432, 432), (0, 0, 0, 0))
foreground.alpha_composite(mark, ((432-mark.width)//2, (432-mark.height)//2))
drawable = res / "drawable"
drawable.mkdir(parents=True, exist_ok=True)
foreground.save(drawable / "ic_launcher_foreground.png")

values = res / "values"
values.mkdir(parents=True, exist_ok=True)
colors = values / "colors.xml"
if colors.exists():
    content = colors.read_text(encoding="utf-8")
    if 'name="aj_icon_background"' not in content:
        content = content.replace("</resources>", '    <color name="aj_icon_background">#06102B</color>\n</resources>')
else:
    content = '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="aj_icon_background">#06102B</color>\n</resources>\n'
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
print(f"Generated official AJ TV launcher icons in {res}")
