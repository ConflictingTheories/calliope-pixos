#!/usr/bin/env python3
"""
High-craft image processing pipeline for PixoSpritz flagship genre demos.
- Color-grades genuine 1024x512 / 512x512 HD-2D tilesets, 384x1024 8-dir sprites,
  160x160/192x192 illustrated portraits, and painted skyboxes while preserving alpha
  and crisp painterly detail.
- Packs Kenney 2D Space Shooter Redux PNGs into crisp 4x4 animated billboard sheets
  with subtle engine thruster/hover motion.
"""
import json
import math
import os
import sys
from PIL import Image, ImageEnhance, ImageOps


def grade_image(src_path, dst_path, hue_shift=0.0, sat=1.0, val=1.0, tint=None, tint_strength=0.0):
    im = Image.open(src_path).convert("RGBA")
    r, g, b, a = im.split()
    rgb = Image.merge("RGB", (r, g, b))

    if abs(hue_shift) > 0.001:
        hsv = rgb.convert("HSV")
        h, s, v = hsv.split()
        shift_byte = int(round((hue_shift % 360.0) / 360.0 * 255.0))
        h = h.point(lambda p: (p + shift_byte) % 256)
        rgb = Image.merge("HSV", (h, s, v)).convert("RGB")

    if abs(sat - 1.0) > 0.001:
        rgb = ImageEnhance.Color(rgb).enhance(sat)
    if abs(val - 1.0) > 0.001:
        rgb = ImageEnhance.Brightness(rgb).enhance(val)

    if tint and tint_strength > 0.0:
        tr, tg, tb = tint
        overlay = Image.new("RGB", rgb.size, (tr, tg, tb))
        rgb = Image.blend(rgb, overlay, min(1.0, max(0.0, tint_strength)))

    out = Image.merge("RGBA", (*rgb.split(), a))
    os.makedirs(os.path.dirname(dst_path), exist_ok=True)
    out.save(dst_path, "PNG", optimize=True)


def pack_kenney_2d_billboard(src_path, dst_path, cell_w=96, cell_h=96, flip_y=False, rotate_deg=0):
    """Packs a single high-res Kenney 2D PNG into a 4x4 (384x384) animated billboard sheet."""
    base = Image.open(src_path).convert("RGBA")
    if flip_y:
        base = ImageOps.flip(base)
    if rotate_deg:
        base = base.rotate(rotate_deg, expand=True, resample=Image.Resampling.BICUBIC)

    # Fit cleanly inside 76% of the cell with centered margins
    max_w = int(cell_w * 0.78)
    max_h = int(cell_h * 0.78)
    base.thumbnail((max_w, max_h), Image.Resampling.LANCZOS)

    sheet = Image.new("RGBA", (cell_w * 4, cell_h * 4), (0, 0, 0, 0))
    for row in range(4):
        # Subtle banking/direction tilt per row (S, N, E, W)
        row_tilt = [0, 0, -8, 8][row]
        for col in range(4):
            bob_y = int(round(math.sin(col * math.pi * 0.5) * 3))
            frame = base
            if row_tilt != 0:
                frame = base.rotate(row_tilt, expand=True, resample=Image.Resampling.BICUBIC)
                frame.thumbnail((max_w, max_h), Image.Resampling.LANCZOS)
            fx = col * cell_w + (cell_w - frame.width) // 2
            fy = row * cell_h + (cell_h - frame.height) // 2 + bob_y
            sheet.alpha_composite(frame, (fx, fy))

    os.makedirs(os.path.dirname(dst_path), exist_ok=True)
    sheet.save(dst_path, "PNG", optimize=True)


def main():
    jobs = json.loads(sys.stdin.read())
    for job in jobs:
        op = job.get("op")
        if op == "grade":
            grade_image(
                job["src"],
                job["dst"],
                hue_shift=job.get("hue", 0.0),
                sat=job.get("sat", 1.0),
                val=job.get("val", 1.0),
                tint=job.get("tint"),
                tint_strength=job.get("tintStrength", 0.0),
            )
        elif op == "pack_2d":
            pack_kenney_2d_billboard(
                job["src"],
                job["dst"],
                cell_w=job.get("cellW", 96),
                cell_h=job.get("cellH", 96),
                flip_y=job.get("flipY", False),
                rotate_deg=job.get("rotateDeg", 0),
            )
        else:
            raise ValueError(f"Unknown op: {op}")


if __name__ == "__main__":
    main()
