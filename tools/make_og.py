"""Draw the 1200 x 630 social card for Overhang Check with Pillow."""

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

W, H = 1200, 630
BG = (11, 18, 32)
PANEL = (17, 26, 44)
LINE = (31, 44, 69)
TEXT = (230, 237, 243)
MUTED = (147, 162, 184)
ACCENT = (96, 165, 250)
ORANGE = (255, 159, 67)
BODY = (86, 100, 122)
BODY_TOP = (120, 134, 156)

BOLD = "C:/Windows/Fonts/segoeuib.ttf"
REG = "C:/Windows/Fonts/segoeui.ttf"

img = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(img)

for r in range(300, 0, -8):
    a = int(14 * (1 - r / 300))
    d.ellipse([930 - r, 330 - r, 930 + r, 330 + r], fill=(BG[0] + a, BG[1] + a + 2, BG[2] + a + 6))

title_font = ImageFont.truetype(BOLD, 82)
sub_font = ImageFont.truetype(REG, 29)
tag_font = ImageFont.truetype(BOLD, 24)
small_font = ImageFont.truetype(REG, 21)

d.text((72, 86), "Overhang ", font=title_font, fill=TEXT)
w1 = d.textlength("Overhang ", font=title_font)
d.text((72 + w1, 86), "Check", font=title_font, fill=ACCENT)

d.text((74, 190), "Which faces need support, before you print.", font=sub_font, fill=MUTED)

# ---- the drawing: a part on the build plate with a 45 degree underside ----
plate_y = 470
body = [(200, plate_y), (200, 296), (742, 296), (742, 362), (664, plate_y)]
d.polygon(body, fill=BODY, outline=LINE)
d.polygon([(200, plate_y), (200, 296), (742, 296), (742, 310), (200, 310)], fill=BODY_TOP)

# The overhang: the underside that leans 45 degrees.
overhang = [(742, 362), (664, plate_y)]
d.line(overhang, fill=ORANGE, width=6)
for i in range(6):
    t = (i + 0.5) / 6
    x = 742 + (664 - 742) * t
    y = 362 + (plate_y - 362) * t
    d.line([(x, y), (x, plate_y)], fill=(60, 74, 98), width=2)

# Build plate.
d.line([(120, plate_y), (860, plate_y)], fill=(56, 70, 94), width=4)
d.text((124, plate_y + 14), "build plate", font=small_font, fill=(90, 105, 128))

# Angle mark and label.
d.arc([742 - 96, plate_y - 96, 742 + 8, plate_y + 8], start=180, end=225, fill=ORANGE, width=3)
label = "45° overhang"
lw = d.textlength(label, font=tag_font)
d.rounded_rectangle([600 - lw - 14, 402, 600 + 14, 448], radius=10, fill=PANEL, outline=ORANGE)
d.text((600 - lw, 410), label, font=tag_font, fill=ORANGE)

# ---- the numbers on the right ----
d.rounded_rectangle([806, 250, 1140, 432], radius=16, fill=PANEL, outline=LINE)
num_font = ImageFont.truetype(BOLD, 54)
d.text((832, 270), "2 faces", font=num_font, fill=ORANGE)
d.text((832, 330), "under 45°", font=tag_font, fill=TEXT)
d.text((832, 366), "16.7 % of the area", font=small_font, fill=MUTED)
d.text((832, 396), "lowest angle 45.0°", font=small_font, fill=MUTED)

d.text((74, 540), "C++ in WebAssembly · no upload · no account", font=small_font, fill=MUTED)
d.text((74, 572), "github.com/IIINouRIII/overhang-check", font=small_font, fill=(90, 105, 128))

out = Path(__file__).resolve().parent.parent / "docs" / "og.png"
img.save(out, optimize=True)
print("wrote", out, img.size)
