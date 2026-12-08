#!/usr/bin/env python3
"""
Generate all upgraded Final Fantasy VIII Balamb Garden pixel-art sprites,
12 Octopath/DW7 environmental props, 64x64 painterly tilesets, and Nomura-style
portraits into packages/demos/balamb-garden/assets/art/.
"""

from __future__ import annotations

import os
import sys

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
  sys.path.insert(0, HERE)

from art_gen.portraits import PORTRAIT_RENDERERS
from art_gen.sprites import (
    CHARACTER_STYLES,
    TALL_PROPS,
    render_character_sheet,
    render_ifrit_sheet,
    render_monster_sheet,
    render_prop_sheet,
    render_tall_prop_sheet,
)
from art_gen.tilesets import TILESET_RENDERERS

MID_PROPS = (
    "draw_point",
    "save_point",
    "directory_kiosk",
    "zone_portal",
    "prop_bollard_lamp",
    "prop_holo_console",
    "prop_dock_crates",
    "prop_town_bench",
    "prop_cavern_brazier",
    "prop_magma_crystal",
)


def _frame_raw_portrait(raw_path: str, size: int = 256) -> Image.Image:
  src = Image.open(raw_path).convert("RGBA")
  inner_sz = size - 4
  w, h = src.size
  side = min(w, h)
  left = (w - side) // 2
  top = (h - side) // 2
  cropped = src.crop((left, top, left + side, top + side)).resize(
      (inner_sz, inner_sz), Image.Resampling.LANCZOS
  )
  out = Image.new("RGBA", (size, size), (24, 30, 44, 255))
  out.paste(cropped, (2, 2))
  d = ImageDraw.Draw(out)
  d.rectangle([0, 0, size - 1, size - 1], outline=(38, 48, 68, 255))
  d.rectangle([1, 1, size - 2, size - 2], outline=(188, 208, 230, 255))
  return out


def main() -> None:
  out_root = os.path.join(HERE, "assets", "art")
  portraits_dir = os.path.join(out_root, "portraits")
  raw_portraits_dir = os.path.join(out_root, "portraits_raw")
  sprites_dir = os.path.join(out_root, "sprites")
  tiles_dir = os.path.join(out_root, "tiles")
  for d in (portraits_dir, sprites_dir, tiles_dir):
    os.makedirs(d, exist_ok=True)

  raw_ids = set()
  if os.path.isdir(raw_portraits_dir):
    for fname in os.listdir(raw_portraits_dir):
      stem, ext = os.path.splitext(fname)
      if ext.lower() in (".jpg", ".jpeg", ".png"):
        raw_ids.add(stem)

  all_portrait_ids = list(dict.fromkeys([*PORTRAIT_RENDERERS.keys(), *sorted(raw_ids)]))
  for pid in all_portrait_ids:
    fn = PORTRAIT_RENDERERS.get(pid)
    raw_jpg = os.path.join(raw_portraits_dir, f"{pid}.jpg")
    raw_jpeg = os.path.join(raw_portraits_dir, f"{pid}.jpeg")
    raw_png = os.path.join(raw_portraits_dir, f"{pid}.png")
    if os.path.exists(raw_jpg):
      img = _frame_raw_portrait(raw_jpg, size=256)
    elif os.path.exists(raw_jpeg):
      img = _frame_raw_portrait(raw_jpeg, size=256)
    elif os.path.exists(raw_png):
      img = _frame_raw_portrait(raw_png, size=256)
    elif fn is not None:
      img = fn().resize((256, 256), Image.Resampling.LANCZOS)
    else:
      continue
    out_path = os.path.join(portraits_dir, f"{pid}.png")
    img.save(out_path, "PNG")
    print(f"Saved portrait {pid}: {img.size[0]}x{img.size[1]}")

  for cid in CHARACTER_STYLES:
    img = render_character_sheet(cid)
    img.save(os.path.join(sprites_dir, f"{cid}.png"), "PNG")
    print(f"Saved character sprite {cid}: {img.size[0]}x{img.size[1]}")

  for mid in ("bite_bug", "bomb"):
    img = render_monster_sheet(mid)
    img.save(os.path.join(sprites_dir, f"{mid}.png"), "PNG")
    print(f"Saved creature sprite {mid}: {img.size[0]}x{img.size[1]}")

  ifrit_img = render_ifrit_sheet()
  ifrit_img.save(os.path.join(sprites_dir, "ifrit.png"), "PNG")
  print(f"Saved boss sprite ifrit: {ifrit_img.size[0]}x{ifrit_img.size[1]}")

  for prop_id in MID_PROPS:
    img = render_prop_sheet(prop_id)
    img.save(os.path.join(sprites_dir, f"{prop_id}.png"), "PNG")
    print(f"Saved prop sprite {prop_id}: {img.size[0]}x{img.size[1]}")

  for tall_id in TALL_PROPS:
    img = render_tall_prop_sheet(tall_id)
    img.save(os.path.join(sprites_dir, f"{tall_id}.png"), "PNG")
    print(f"Saved tall prop sprite {tall_id}: {img.size[0]}x{img.size[1]}")

  for tid, fn in TILESET_RENDERERS.items():
    img = fn()
    img.save(os.path.join(tiles_dir, f"{tid}.png"), "PNG")
    print(f"Saved tileset {tid}: {img.size[0]}x{img.size[1]}")


if __name__ == "__main__":
  main()
