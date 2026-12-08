"""
Octopath Traveler / FF8 HD-2D slender pixel-art character sprites, creatures,
interactive props, and 12 hand-painted environmental diorama props.

Rendered natively at full cell resolution (64x80 for characters/mid-props,
128x128 for GF Ifrit & tall landmarks) with hue-shifted 5-tone directional
shading ramps, 1px fine selective dark outlines (NO 2x blocky doubling),
soft ambient occlusion halos, and Octopath 2.2-head slender RPG proportions.
"""

from __future__ import annotations

import math
from typing import Dict, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

RGB = Tuple[int, int, int]
Ramp5 = Tuple[RGB, RGB, RGB, RGB, RGB]  # (outline, deep_shd, mid_shd, mid, highlight)

RAMPS: Dict[str, Ramp5] = {
    "skin": ((64, 34, 38), (176, 118, 102), (218, 166, 138), (242, 198, 168), (255, 228, 206)),
    "hair_squall": ((32, 18, 22), (56, 32, 28), (88, 52, 40), (122, 76, 56), (168, 114, 84)),
    "hair_blonde": ((76, 46, 28), (154, 106, 44), (206, 152, 66), (240, 196, 94), (255, 236, 156)),
    "hair_auburn": ((56, 24, 26), (98, 42, 34), (144, 66, 44), (188, 94, 58), (228, 134, 86)),
    "fur": ((66, 58, 68), (142, 134, 128), (192, 184, 174), (228, 220, 210), (252, 248, 242)),
    "black_coat": ((16, 16, 24), (26, 28, 38), (40, 44, 58), (62, 66, 84), (96, 104, 126)),
    "crimson": ((52, 14, 22), (96, 20, 32), (142, 34, 46), (192, 52, 62), (234, 96, 98)),
    "navy": ((16, 24, 48), (28, 42, 78), (44, 66, 118), (66, 98, 162), (108, 146, 204)),
    "yellow": ((78, 48, 18), (154, 102, 24), (206, 148, 38), (244, 198, 60), (255, 238, 128)),
    "blue_denim": ((22, 28, 52), (38, 54, 88), (58, 82, 128), (84, 114, 166), (126, 160, 208)),
    "white_cloth": ((62, 68, 84), (144, 152, 172), (196, 202, 218), (234, 238, 246), (254, 255, 255)),
    "steel": ((36, 44, 62), (92, 108, 134), (144, 162, 188), (198, 214, 232), (244, 252, 255)),
    "gold": ((68, 40, 16), (138, 92, 24), (192, 136, 40), (238, 184, 68), (255, 236, 138)),
    "leather": ((44, 24, 20), (84, 46, 30), (122, 68, 42), (160, 96, 58), (198, 132, 84)),
    "wood_dark": ((32, 18, 14), (62, 36, 24), (96, 58, 38), (134, 86, 54), (168, 118, 76)),
    "pine": ((14, 34, 22), (22, 58, 34), (38, 94, 48), (64, 136, 66), (108, 182, 88)),
    "cypress": ((14, 36, 28), (24, 64, 44), (42, 96, 62), (70, 132, 82), (112, 172, 106)),
    "stone": ((38, 36, 46), (78, 76, 86), (124, 120, 128), (174, 168, 168), (218, 212, 204)),
    "iron": ((18, 20, 28), (34, 38, 48), (56, 62, 74), (86, 94, 110), (128, 138, 156)),
    "flame": ((82, 20, 14), (164, 36, 18), (222, 82, 26), (252, 156, 42), (255, 236, 112)),
    "cyan_glow": ((20, 52, 78), (36, 118, 158), (72, 178, 218), (138, 228, 248), (232, 254, 255)),
    "amber_glow": ((76, 36, 16), (156, 82, 24), (226, 146, 42), (255, 208, 86), (255, 248, 192)),
    "ifrit_hide": ((46, 14, 18), (102, 26, 22), (148, 42, 28), (196, 66, 40), (238, 112, 66)),
    "obsidian": ((18, 16, 26), (34, 30, 44), (58, 52, 72), (88, 80, 104), (134, 124, 152)),
    "emerald": ((14, 42, 30), (30, 86, 52), (52, 136, 76), (86, 182, 102), (144, 226, 144)),
}


class HD2DCanvas:
  """Native fine-resolution HD-2D sprite canvas with 5-tone shading & 1px selective outline."""

  def __init__(self, w: int, h: int):
    self.w = w
    self.h = h
    self.rgba = np.zeros((h, w, 4), dtype=np.uint8)
    self.outline = np.zeros((h, w, 3), dtype=np.uint8)
    self.glow_mask = np.zeros((h, w, 4), dtype=np.float32)

  def plot(self, x: int, y: int, col: RGB, outline_col: RGB | None = None, alpha: int = 255) -> None:
    if 0 <= x < self.w and 0 <= y < self.h:
      self.rgba[y, x] = (col[0], col[1], col[2], alpha)
      if outline_col is not None:
        self.outline[y, x] = outline_col

  def rect(self, x0: int, y0: int, x1: int, y1: int, ramp: Ramp5, bias: int = 0) -> None:
    out_c, dsh, msh, mid, hi = ramp
    for y in range(y0, y1):
      for x in range(x0, x1):
        u = (x - x0) / max(1, x1 - x0 - 1)
        v = (y - y0) / max(1, y1 - y0 - 1)
        d = u * 0.48 + v * 0.52
        if y == y0 and u < 0.72 and bias >= 0:
          c = hi
        elif d > 0.78 or x == x1 - 1 or y == y1 - 1:
          c = dsh
        elif d > 0.56 or bias < 0:
          c = msh
        elif d < 0.24 and bias >= 0:
          c = hi
        else:
          c = mid
        self.plot(x, y, c, out_c)

  def ellipse(self, cx: float, cy: float, rx: float, ry: float, ramp: Ramp5, light_bias: float = 0.0) -> None:
    out_c, dsh, msh, mid, hi = ramp
    x0, x1 = int(math.floor(cx - rx - 1)), int(math.ceil(cx + rx + 1))
    y0, y1 = int(math.floor(cy - ry - 1)), int(math.ceil(cy + ry + 1))
    for y in range(y0, y1 + 1):
      for x in range(x0, x1 + 1):
        nx = (x - cx) / max(0.5, rx)
        ny = (y - cy) / max(0.5, ry)
        if nx * nx + ny * ny <= 1.0:
          l = -0.62 * nx - 0.75 * ny + light_bias
          c = hi if l > 0.45 else (mid if l > -0.05 else (msh if l > -0.45 else dsh))
          self.plot(x, y, c, out_c)

  def taper(self, rows: List[Tuple[int, int, int]], ramp: Ramp5, bias: int = 0) -> None:
    """Fill a custom sculpted polygon/silhouette row-by-row [(y, x0, x1), ...] with 5-tone directional shading."""
    if not rows:
      return
    out_c, dsh, msh, mid, hi = ramp
    y_min = min(r[0] for r in rows)
    y_max = max(r[0] for r in rows)
    for y, x0, x1 in rows:
      v = (y - y_min) / max(1, y_max - y_min)
      for x in range(x0, x1):
        u = (x - x0) / max(1, x1 - x0 - 1)
        d = u * 0.45 + v * 0.55
        if y == y_min and u < 0.7 and bias >= 0:
          col = hi
        elif d > 0.78 or x == x1 - 1:
          col = dsh
        elif d > 0.52 or bias < 0:
          col = msh
        elif d < 0.25 and bias >= 0:
          col = hi
        else:
          col = mid
        self.plot(x, y, col, out_c)

  def add_glow(self, cx: float, cy: float, r: float, col: RGB, strength: float = 0.7) -> None:
    yy, xx = np.mgrid[0:self.h, 0:self.w].astype(np.float32)
    dist = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / max(1.0, r)
    w = np.clip(1.0 - dist, 0.0, 1.0) ** 2.1 * strength
    for i in range(3):
      self.glow_mask[:, :, i] = np.maximum(self.glow_mask[:, :, i], col[i] * w)
    self.glow_mask[:, :, 3] = np.clip(self.glow_mask[:, :, 3] + w * 220.0, 0.0, 230.0)

  def shadow_oval(self, cx: float, cy: float, rx: float, ry: float) -> None:
    for y in range(int(cy - ry) - 1, int(cy + ry) + 2):
      for x in range(int(cx - rx) - 1, int(cx + rx) + 2):
        if 0 <= x < self.w and 0 <= y < self.h and self.rgba[y, x, 3] == 0:
          nx = (x - cx) / max(0.5, rx)
          ny = (y - cy) / max(0.5, ry)
          d2 = nx * nx + ny * ny
          if d2 <= 1.0:
            a = int(125 * (1.0 - d2 * 0.65))
            self.rgba[y, x] = (18, 20, 32, a)

  def finish(self) -> Image.Image:
    out = self.rgba.copy()
    mask = self.rgba[:, :, 3] > 180
    padded = np.pad(mask, 1, mode="constant", constant_values=False)
    for y in range(self.h):
      for x in range(self.w):
        if mask[y, x]:
          continue
        for dx, dy, py, px in ((0, -1, y, x + 1), (0, 1, y + 2, x + 1), (-1, 0, y + 1, x), (1, 0, y + 1, x + 2)):
          if padded[py, px]:
            oc = self.outline[y + dy, x + dx]
            out[y, x] = (int(oc[0]), int(oc[1]), int(oc[2]), 255) if oc.any() else (28, 22, 32, 255)
            break

    base = Image.fromarray(out, mode="RGBA")
    if self.glow_mask[:, :, 3].max() > 2.0:
      glow_img = Image.fromarray(np.clip(self.glow_mask, 0, 255).astype(np.uint8), mode="RGBA")
      # Layer soft glow behind opaque character/lamp where empty, and additive halo around lamp
      combined = glow_img.copy()
      combined.alpha_composite(base)
      return combined
    return base


CHARACTER_STYLES = {
    "squall": {
        "hair": RAMPS["hair_squall"],
        "coat": RAMPS["black_coat"],
        "shirt": RAMPS["white_cloth"],
        "legs": RAMPS["black_coat"],
        "eyes": (72, 152, 226),
        "scar": True,
        "fur_collar": True,
        "weapon": "gunblade",
        "spikes": "swept",
    },
    "quistis": {
        "hair": RAMPS["hair_blonde"],
        "coat": RAMPS["crimson"],
        "shirt": RAMPS["navy"],
        "legs": RAMPS["black_coat"],
        "eyes": (58, 166, 192),
        "glasses": True,
        "long_hair": True,
        "skirt": RAMPS["black_coat"],
        "weapon": "whip",
        "spikes": "parted",
    },
    "zell": {
        "hair": RAMPS["hair_blonde"],
        "coat": RAMPS["crimson"],
        "shirt": RAMPS["white_cloth"],
        "legs": RAMPS["blue_denim"],
        "eyes": (74, 178, 98),
        "tattoo": True,
        "gloves": RAMPS["crimson"],
        "weapon": "fists",
        "spikes": "spiky",
    },
    "selphie": {
        "hair": RAMPS["hair_squall"],
        "coat": RAMPS["yellow"],
        "shirt": RAMPS["white_cloth"],
        "legs": RAMPS["skin"],
        "eyes": (68, 182, 112),
        "halter_straps": True,
        "flipped_bob": True,
        "skirt": RAMPS["yellow"],
        "weapon": "nunchaku",
        "spikes": "bob",
    },
    "cadet_m": {
        "hair": RAMPS["hair_squall"],
        "coat": RAMPS["navy"],
        "shirt": RAMPS["white_cloth"],
        "legs": RAMPS["navy"],
        "eyes": (76, 132, 192),
        "gold_trim": True,
        "weapon": "none",
        "spikes": "neat",
    },
    "cadet_f": {
        "hair": RAMPS["hair_auburn"],
        "coat": RAMPS["navy"],
        "shirt": RAMPS["white_cloth"],
        "legs": RAMPS["navy"],
        "eyes": (74, 162, 106),
        "gold_trim": True,
        "ribbon": True,
        "ponytail": True,
        "skirt": RAMPS["navy"],
        "weapon": "none",
        "spikes": "neat",
    },
}


def _draw_hd2d_weapon(c: HD2DCanvas, weapon: str, direction: str, frame: int, oy: int, hand_x: int) -> None:
  swing = -1 if frame == 1 else (1 if frame == 3 else 0)
  if weapon == "gunblade":
    hx = hand_x
    hy = 46 + oy + swing
    c.rect(hx - 1, hy - 1, hx + 2, hy + 2, RAMPS["leather"])
    c.rect(hx, hy - 2, hx + 3, hy + 1, RAMPS["gold"])
    step = -1 if direction == "W" else 1
    for i in range(1, 12):
      px = hx + step * i
      py = hy - i - 1
      c.plot(px, py, RAMPS["steel"][4], RAMPS["steel"][0])
      c.plot(px, py + 1, RAMPS["steel"][3], RAMPS["steel"][0])
      if i < 9:
        c.plot(px, py + 2, RAMPS["steel"][1], RAMPS["steel"][0])
  elif weapon == "whip":
    hx = hand_x
    hy = 46 + oy + swing
    for i in range(9):
      ang = i * 0.55
      sx = int(round(hx + (-1 if direction == "W" else 1) * (1 + math.sin(ang) * 3.5)))
      sy = hy + i
      c.plot(sx, sy, RAMPS["leather"][3 if i % 2 == 0 else 2], RAMPS["leather"][0])
  elif weapon == "nunchaku":
    hx = hand_x
    hy = 45 + oy + swing
    c.rect(hx - 1, hy, hx + 1, hy + 4, RAMPS["gold"])
    c.plot(hx, hy + 4, RAMPS["steel"][3], RAMPS["steel"][0])
    c.rect(hx, hy + 5, hx + 2, hy + 9, RAMPS["gold"])


def _draw_hd2d_character(spec: dict, direction: str, frame: int) -> Image.Image:
  """Slender sculpted 16-bit SNES/Octopath 2.3-head character on native 64x80 canvas."""
  c = HD2DCanvas(64, 80)
  cx = 31
  bob = -2 if frame in (1, 3) else 0
  oy = bob
  stride = -2 if frame == 1 else (2 if frame == 3 else 0)

  # Soft contact shadow anchored at y=72
  c.shadow_oval(cx, 72.5, 11.0, 3.8)

  # Articulated legs & flared cuffed leather boots anchored cleanly to waist
  shoe_ramp = RAMPS["leather"]
  leg_ramp = spec["legs"]
  if direction in ("S", "N"):
    lx, rx = cx - 4, cx + 4
    ly0 = 49 + (oy // 2) + (0 if stride >= 0 else -1)
    ry0 = 49 + (oy // 2) + (0 if stride <= 0 else -1)
    for leg_x, y_start in ((lx, ly0), (rx, ry0)):
      c.taper([(y, leg_x - 2, leg_x + 2) for y in range(y_start, y_start + 13)], leg_ramp)
      c.rect(leg_x - 2, y_start + 12, leg_x + 2, y_start + 14, RAMPS["steel"], bias=-1)
      boot_rows = [(y_start + 14 + dy, leg_x - 2, leg_x + 2 + (1 if dy >= 4 else 0)) for dy in range(7)]
      c.taper(boot_rows, shoe_ramp)
  else:
    facing = -1 if direction == "W" else 1
    fx = cx + stride * 2
    bx = cx - stride * 2
    y_hip = 48 + (oy // 2)
    c.taper([(y, bx - 2, bx + 2) for y in range(y_hip, 64)], leg_ramp, bias=-1)
    c.taper([(y, bx - 2 + (facing if y >= 68 else 0), bx + 3 + (facing if y >= 68 else 0)) for y in range(64, 71)], shoe_ramp, bias=-1)
    c.taper([(y, fx - 2, fx + 2) for y in range(y_hip, 64)], leg_ramp)
    c.taper([(y, fx - 2 + (facing if y >= 67 else 0), fx + 3 + (facing if y >= 67 else 0)) for y in range(64, 71)], shoe_ramp)

  # Coat tails / skirt / belted hip waist
  hr = spec["hair"]
  if spec.get("long_hair") and direction in ("S", "W", "E"):
    if direction == "S":
      c.taper([(y, cx - 10, cx + 11) for y in range(24 + oy, 42 + oy)], hr, bias=-1)
    else:
      bx0 = cx + 1 if direction == "W" else cx - 7
      c.taper([(y, bx0, bx0 + 6 + (y - (22 + oy)) // 8) for y in range(22 + oy, 42 + oy)], hr, bias=-1)

  wh_l = 8 if direction in ("S", "N") else 5
  wh_r = 9 if direction in ("S", "N") else 6
  if "skirt" in spec:
    skirt_rows = [(y, cx - wh_l - (y - (49 + oy)) // 3, cx + wh_r + (y - (49 + oy)) // 3) for y in range(49 + oy, 56 + oy)]
    c.taper(skirt_rows, spec["skirt"])
  elif spec["coat"] == RAMPS["black_coat"]:
    # Squall/trouser long coat hem flare
    c.taper([(y, cx - wh_l, cx + wh_r) for y in range(49 + oy, 54 + oy)], spec["coat"], bias=-1)
  belt_ramp = RAMPS["gold"] if spec.get("gold_trim") else RAMPS["steel"]
  c.rect(cx - wh_l + 1, 47 + oy, cx + wh_r - 1, 50 + oy, belt_ramp)

  # Sculpted shoulders -> tapered torso waist + swinging arms
  hand_x = cx + 10
  if direction in ("S", "N"):
    torso_rows = []
    for dy in range(14):
      y = 34 + oy + dy
      hw = 5 if dy < 2 else (8 if dy < 6 else (7 if dy < 11 else 6))
      torso_rows.append((y, cx - hw, cx + hw + 1))
    c.taper(torso_rows, spec["coat"])
    if direction == "S":
      if spec.get("halter_straps"):
        c.rect(cx - 4, 34 + oy, cx - 2, 39 + oy, RAMPS["white_cloth"])
        c.rect(cx + 3, 34 + oy, cx + 5, 39 + oy, RAMPS["white_cloth"])
        c.rect(cx - 2, 34 + oy, cx + 3, 39 + oy, RAMPS["skin"])
      else:
        c.rect(cx - 2, 36 + oy, cx + 3, 47 + oy, spec["shirt"])
      if spec.get("ribbon"):
        c.rect(cx - 1, 38 + oy, cx + 2, 41 + oy, RAMPS["crimson"])
      if spec.get("gold_trim"):
        c.rect(cx - 7, 36 + oy, cx - 5, 38 + oy, RAMPS["gold"])
        c.rect(cx + 6, 36 + oy, cx + 8, 38 + oy, RAMPS["gold"])
      if spec.get("fur_collar"):
        c.taper([
            (32 + oy, cx - 7, cx + 8),
            (33 + oy, cx - 8, cx + 9),
            (34 + oy, cx - 8, cx + 9),
            (35 + oy, cx - 7, cx + 8),
            (36 + oy, cx - 5, cx + 6),
        ], RAMPS["fur"])
        c.plot(cx, 36 + oy, RAMPS["fur"][1], RAMPS["fur"][0])
    arm_l_y = 35 + oy + (2 if stride < 0 else 0)
    arm_r_y = 35 + oy + (2 if stride > 0 else 0)
    arm_ramp = RAMPS["skin"] if spec.get("gloves") or spec.get("halter_straps") else spec["coat"]
    c.taper([(y, cx - 10, cx - 7) for y in range(arm_l_y, arm_l_y + 10)], arm_ramp)
    c.taper([(y, cx + 8, cx + 11) for y in range(arm_r_y, arm_r_y + 10)], arm_ramp)
    hramp_hand = spec.get("gloves", RAMPS["skin"])
    c.rect(cx - 10, arm_l_y + 9, cx - 7, arm_l_y + 12, hramp_hand)
    c.rect(cx + 8, arm_r_y + 9, cx + 11, arm_r_y + 12, hramp_hand)
    hand_x = cx + 10
  else:
    facing = -1 if direction == "W" else 1
    c.taper([(34 + oy + dy, cx - (4 if dy < 2 else 5), cx + (5 if dy < 2 else 6)) for dy in range(14)], spec["coat"])
    if spec.get("fur_collar"):
      c.taper([(33 + oy + dy, cx - 6, cx + 7) for dy in range(4)], RAMPS["fur"])
    ax = cx - stride
    arm_ramp = RAMPS["skin"] if spec.get("gloves") or spec.get("halter_straps") else spec["coat"]
    c.taper([(y, ax - 2, ax + 3) for y in range(36 + oy, 46 + oy)], arm_ramp)
    c.rect(ax - 2, 45 + oy, ax + 3, 49 + oy, spec.get("gloves", RAMPS["skin"]))
    hand_x = ax + facing * 3

  # Detailed sculpted head, feathered anime bangs & hair rim highlights (y=13..34)
  if spec.get("long_hair") and direction == "N":
    c.taper([(y, cx - 10, cx + 11) for y in range(24 + oy, 43 + oy)], hr, bias=-1)

  if direction == "N":
    c.ellipse(cx, 23.5 + oy, 9.2, 9.6, hr)
    if spec.get("ponytail"):
      c.taper([(y, cx - 2, cx + 3) for y in range(26 + oy, 39 + oy)], hr)
  else:
    fshift = 0 if direction == "S" else (-1 if direction == "W" else 1)
    c.ellipse(cx + fshift, 25 + oy, 7.8, 8.0, RAMPS["skin"])
    c.ellipse(cx, 18.2 + oy, 9.4, 5.8, hr)
    if spec["spikes"] == "spiky":
      for sx, sh in ((-6, 5), (-2, 6), (2, 7), (6, 5)):
        c.taper([(y, cx + sx - 1, cx + sx + 2 - (1 if y < 14 + oy else 0)) for y in range(13 + oy - sh // 2, 19 + oy)], hr)
    elif spec["spikes"] == "swept":
      # Feathered asymmetric tapered strands overlapping brow cleanly
      for bx, tip_dx, b_len in ((-5, -1, 7), (0, -1, 6), (5, 1, 7)):
        c.taper([(17 + oy + dy, cx + bx - (1 if dy < 4 else 0) + (tip_dx if dy > 4 else 0), cx + bx + 2 - (1 if dy > 4 else 0)) for dy in range(b_len)], hr)

    if direction == "S":
      c.taper([(19 + oy + dy, cx - 9 + (dy // 8), cx - 6) for dy in range(11)], hr)
      c.taper([(19 + oy + dy, cx + 7, cx + 10 - (dy // 8)) for dy in range(11)], hr)
      if spec.get("flipped_bob"):
        c.rect(cx - 11, 29 + oy, cx - 7, 32 + oy, hr)
        c.rect(cx + 8, 29 + oy, cx + 12, 32 + oy, hr)
      # Crisp expressive 2x3 eyes + soft cheek blush pixels
      ec = spec["eyes"]
      for ex in (cx - 4, cx + 4):
        c.plot(ex, 25 + oy, (28, 20, 30), hr[0])
        c.plot(ex, 26 + oy, ec, hr[0])
        c.plot(ex, 27 + oy, ec, hr[0])
        c.plot(ex + (1 if ex < cx else -1), 26 + oy, (250, 252, 255), hr[0])
        c.plot(ex + (1 if ex < cx else -1), 27 + oy, (238, 242, 248), hr[0])
      c.plot(cx - 5, 29 + oy, RAMPS["skin"][2])
      c.plot(cx + 5, 29 + oy, RAMPS["skin"][2])
      if spec.get("glasses"):
        for gx in range(cx - 6, cx + 7):
          if gx != cx:
            c.plot(gx, 24 + oy, (186, 228, 250), hr[0])
      if spec.get("scar"):
        for dy in range(4):
          c.plot(cx + 2 + dy // 2, 22 + oy + dy, (192, 76, 74), RAMPS["skin"][0])
      if spec.get("tattoo"):
        c.plot(cx + 5, 25 + oy, (34, 42, 78), RAMPS["skin"][0])
        c.plot(cx + 6, 27 + oy, (34, 42, 78), RAMPS["skin"][0])
    else:
      back_side = cx + (5 if direction == "W" else -5)
      c.taper([(y, back_side - 3 + (y - (18 + oy)) // 5, back_side + 4 - (y - (18 + oy)) // 5) for y in range(18 + oy, 31 + oy)], hr)
      ex = cx + (-4 if direction == "W" else 5)
      c.plot(ex, 25 + oy, (28, 20, 30), hr[0])
      c.plot(ex, 26 + oy, spec["eyes"], hr[0])
      c.plot(ex, 27 + oy, (250, 252, 255), hr[0])
      if spec.get("ponytail"):
        tx = cx + (9 if direction == "W" else -9)
        c.taper([(y, tx - 2, tx + 2) for y in range(24 + oy, 36 + oy)], hr)

  _draw_hd2d_weapon(c, spec["weapon"], direction, frame, oy, hand_x)
  return c.finish()


def render_character_sheet(char_id: str) -> Image.Image:
  spec = CHARACTER_STYLES[char_id]
  sheet = Image.new("RGBA", (256, 320), (0, 0, 0, 0))
  for row, d in enumerate(("S", "W", "E", "N")):
    for col in range(4):
      sheet.paste(_draw_hd2d_character(spec, d, col), (col * 64, row * 80))
  return sheet


def render_ifrit_sheet() -> Image.Image:
  """Towering 128x128 native GF Ifrit boss sprite (512x512 sheet)."""
  sheet = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
  for row, d in enumerate(("S", "W", "E", "N")):
    for col in range(4):
      c = HD2DCanvas(128, 128)
      cx = 63
      hover = -2 if col in (1, 3) else 0
      fx_off = -4 if d == "W" else (4 if d == "E" else 0)
      c.shadow_oval(cx, 116.0, 28.0, 7.5)
      c.add_glow(cx, 56 + hover, 48.0, (242, 92, 24), 0.35)

      # Flickering layered flame plumes around shoulders & head
      for idx, (px, py, fh, fw) in enumerate((
          (cx - 24, 42, 22 + (col % 2) * 5, 7),
          (cx - 8, 22, 24 + ((col + 1) % 2) * 5, 7),
          (cx + 8, 20, 25 + (col % 2) * 4, 7),
          (cx + 24, 40, 22 + ((col + 1) % 2) * 5, 7),
      )):
        for dy in range(fh):
          t = dy / max(1, fh - 1)
          half = max(1, int(round(fw * (1.0 - t * 0.85))))
          col_i = 4 if t < 0.25 else (3 if t < 0.55 else (2 if t < 0.8 else 1))
          sway = int(round(math.sin(dy * 0.25 + col * 1.4 + idx) * 2.5))
          for dx in range(-half, half + 1):
            c.plot(px + dx + sway, py - dy + hover, RAMPS["flame"][col_i], RAMPS["flame"][0])

      # Fiery tail
      t_dir = -1 if d == "E" else 1
      for i in range(20):
        tx = cx + t_dir * (16 + i * 2)
        ty = 82 + hover + int(round(math.sin(i * 0.35 + col) * 4.5))
        c.ellipse(tx, ty, 2.5, 2.5, RAMPS["flame"] if i > 14 else RAMPS["ifrit_hide"])

      # Digitigrade legs & obsidian talons
      for sx in (-1, 1):
        sy = -2 if (col == 1 and sx < 0) or (col == 3 and sx > 0) else 0
        c.ellipse(cx + sx * 14, 88 + hover + sy, 8.0, 10.5, RAMPS["ifrit_hide"])
        c.rect(cx + sx * 14 - 5, 96 + hover + sy, cx + sx * 14 + 5, 110 + hover + sy, RAMPS["ifrit_hide"])
        c.rect(cx + sx * 14 - 6, 107 + hover + sy, cx + sx * 14 + 7, 114 + hover + sy, RAMPS["obsidian"])

      # Broad muscular chest, golden waist armor & massive clawed arms
      c.ellipse(cx, 74 + hover, 15.0, 9.5, RAMPS["ifrit_hide"])
      c.ellipse(cx, 56 + hover, 24.5, 16.5, RAMPS["ifrit_hide"])
      c.rect(cx - 14, 77 + hover, cx + 15, 83 + hover, RAMPS["gold"])

      for sx in (-1, 1):
        ay = 58 + hover + (2 if (col % 2 == 0) == (sx < 0) else -2)
        c.ellipse(cx + sx * 26, ay, 9.0, 10.5, RAMPS["ifrit_hide"])
        c.ellipse(cx + sx * 30, ay + 12, 8.2, 9.0, RAMPS["ifrit_hide"])
        for claw in (-4, 0, 4):
          c.rect(cx + sx * 30 + claw - 1, ay + 19, cx + sx * 30 + claw + 1, ay + 24, RAMPS["obsidian"])

      # Sculpted roaring head & soaring ridged obsidian horns
      c.ellipse(cx + fx_off, 40 + hover, 12.5, 11.0, RAMPS["ifrit_hide"])
      for sx in (-1, 1):
        for i in range(18):
          ang = 0.2 + i * 0.12
          hx = cx + fx_off + sx * (10.0 + i * 1.45)
          hy = 34 + hover - math.sin(ang * 1.25) * 18.0
          r_h = max(1.6, 4.4 - i * 0.16)
          c.ellipse(hx, hy, r_h, r_h, RAMPS["obsidian"])

      if d != "N":
        c.rect(cx + fx_off - 6, 36 + hover, cx + fx_off - 3, 39 + hover, RAMPS["amber_glow"])
        c.rect(cx + fx_off + 3, 36 + hover, cx + fx_off + 6, 39 + hover, RAMPS["amber_glow"])
        for fx in (-4, -1, 2, 5):
          c.plot(cx + fx_off + fx, 45 + hover, (255, 246, 224), RAMPS["ifrit_hide"][0])
          c.plot(cx + fx_off + fx, 46 + hover, (255, 246, 224), RAMPS["ifrit_hide"][0])

      sheet.paste(c.finish(), (col * 128, row * 128))
  return sheet


def render_monster_sheet(kind: str) -> Image.Image:
  sheet = Image.new("RGBA", (256, 320), (0, 0, 0, 0))
  for row, d in enumerate(("S", "W", "E", "N")):
    for col in range(4):
      c = HD2DCanvas(64, 80)
      bob = -4 if col in (1, 3) else -2
      c.shadow_oval(31.5, 72.0, 11.5, 4.0)

      if kind == "bomb":
        c.add_glow(31.5, 44 + bob, 22.0, (252, 112, 28), 0.5)
        for idx, (fx, fh) in enumerate(((22, 12 + (col % 2) * 3), (31, 18 + ((col + 1) % 2) * 3), (40, 12 + (col % 2) * 3))):
          for dy in range(fh):
            sway = int(round(math.sin(dy * 0.4 + col + idx) * 2.0))
            half = max(1, int(round(4.0 * (1.0 - dy / max(1, fh)))))
            col_i = 4 if dy < fh // 3 else (3 if dy < fh * 2 // 3 else 1)
            for dx in range(-half, half + 1):
              c.plot(fx + dx + sway, 34 + bob - dy, RAMPS["flame"][col_i], RAMPS["flame"][0])
        c.ellipse(31.5, 44 + bob, 14.0, 13.5, RAMPS["crimson"])
        if d != "N":
          ox = -4 if d == "W" else (4 if d == "E" else 0)
          c.rect(26 + ox, 40 + bob, 29 + ox, 43 + bob, RAMPS["amber_glow"])
          c.rect(34 + ox, 40 + bob, 37 + ox, 43 + bob, RAMPS["amber_glow"])
          for gx in range(25 + ox, 39 + ox, 2):
            c.rect(gx, 47 + bob, gx + 2, 50 + bob, RAMPS["gold"])
      else:
        wing_y = 28 + bob + (-4 if col % 2 == 0 else 2)
        c.ellipse(20, wing_y, 9.0, 5.0, RAMPS["cyan_glow"])
        c.ellipse(43, wing_y, 9.0, 5.0, RAMPS["cyan_glow"])
        c.ellipse(31.5, 48 + bob, 11.5, 9.5, RAMPS["emerald"])
        c.ellipse(31.5, 38 + bob, 8.5, 7.5, RAMPS["emerald"])
        c.rect(30, 57 + bob, 33, 62 + bob, RAMPS["gold"])
        if d != "N":
          c.rect(26, 37 + bob, 29, 40 + bob, RAMPS["amber_glow"])
          c.rect(34, 37 + bob, 37, 40 + bob, RAMPS["amber_glow"])

      sheet.paste(c.finish(), (col * 64, row * 80))
  return sheet


# ---------------------------------------------------------------------------
# Interactive Props + 12 Environmental Octopath / FF8 / DW7 Billboard Props
# ---------------------------------------------------------------------------
def render_prop_sheet(kind: str) -> Image.Image:
  sheet = Image.new("RGBA", (128, 80), (0, 0, 0, 0))
  for frame in range(2):
    c = HD2DCanvas(64, 80)
    bob = -3 if frame == 1 else 0

    if kind == "draw_point":
      c.shadow_oval(31.5, 68.0, 13.0, 4.0)
      c.add_glow(31.5, 42 + bob, 24.0, (92, 224, 255), 0.72 if frame else 0.55)
      c.ellipse(31.5, 42 + bob, 12.0, 12.0, RAMPS["cyan_glow"])
      c.ellipse(31.5, 42 + bob, 5.5, 5.5, RAMPS["white_cloth"])
      for sx, sy in ((18, 30), (45, 32), (20, 54), (43, 52)):
        c.rect(sx - 1, sy + bob - 1, sx + 2, sy + bob + 2, RAMPS["cyan_glow"])
    elif kind == "save_point":
      # Authentic FF8 glowing orbital double ring (Image #9!)
      c.shadow_oval(31.5, 68.0, 16.0, 5.0)
      c.add_glow(31.5, 48 + bob, 25.0, (92, 228, 255), 0.75)
      c.ellipse(31.5, 62.0, 14.0, 4.5, RAMPS["gold"] if frame else RAMPS["cyan_glow"])
      for deg in range(0, 360, 10):
        ang = math.radians(deg + frame * 22)
        rx = 31.5 + math.cos(ang) * 14.0
        ry = 44.0 + bob + math.sin(ang) * 7.0
        c.plot(int(round(rx)), int(round(ry)), RAMPS["gold"][4], RAMPS["gold"][0])
        rx2 = 31.5 + math.cos(ang + 1.2) * 12.0
        ry2 = 44.0 + bob - math.sin(ang + 1.2) * 10.0
        c.plot(int(round(rx2)), int(round(ry2)), RAMPS["cyan_glow"][4], RAMPS["cyan_glow"][0])
      c.ellipse(31.5, 44 + bob, 4.5, 9.0, RAMPS["cyan_glow"])
    elif kind == "directory_kiosk":
      c.shadow_oval(31.5, 70.0, 14.0, 4.5)
      c.add_glow(31.5, 32, 22.0, (86, 222, 252), 0.65)
      c.rect(20, 40, 43, 70, RAMPS["steel"])
      c.rect(22, 24, 41, 43, RAMPS["navy"])
      c.ellipse(31.5, 33, 6.5, 6.0, RAMPS["cyan_glow"])
      c.rect(28, 32, 35, 34, RAMPS["white_cloth"])
    elif kind == "zone_portal":
      c.add_glow(31.5, 58, 26.0, (98, 232, 252), 0.72 if frame else 0.52)
      c.ellipse(31.5, 62.0, 20.0, 8.0, RAMPS["gold"])
      c.ellipse(31.5, 62.0, 14.0, 5.5, RAMPS["cyan_glow"])
      for sx, sy in ((22, 48 + bob), (31, 42 + bob), (41, 48 + bob)):
        c.rect(sx - 1, sy, sx + 2, sy + 6, RAMPS["amber_glow"])
    elif kind == "prop_bollard_lamp":
      c.shadow_oval(31.5, 71.0, 9.0, 3.0)
      c.add_glow(31.5, 34, 24.0, (255, 204, 96), 0.75 if frame else 0.62)
      c.rect(26, 44, 37, 71, RAMPS["stone"])
      c.rect(27, 28, 36, 44, RAMPS["amber_glow"])
      c.rect(25, 25, 38, 29, RAMPS["steel"])
    elif kind == "prop_holo_console":
      c.shadow_oval(31.5, 70.0, 18.0, 5.0)
      c.add_glow(31.5, 36, 22.0, (92, 212, 252), 0.55)
      c.rect(14, 48, 50, 69, RAMPS["stone"])
      c.rect(16, 44, 48, 50, RAMPS["wood_dark"])
      c.rect(19, 28, 45, 44, RAMPS["navy"])
      c.ellipse(31.5, 36 + bob // 2, 7.0, 5.0, RAMPS["cyan_glow"])
    elif kind == "prop_dock_crates":
      c.shadow_oval(31.5, 70.0, 18.0, 5.0)
      c.rect(14, 48, 34, 68, RAMPS["wood_dark"])
      c.rect(34, 50, 50, 68, RAMPS["leather"])
      c.rect(22, 34, 38, 49, RAMPS["wood_dark"])
      c.rect(14, 56, 34, 59, RAMPS["iron"])
    elif kind == "prop_town_bench":
      c.shadow_oval(31.5, 71.0, 18.0, 4.5)
      c.rect(12, 46, 52, 54, RAMPS["wood_dark"])
      c.rect(12, 54, 52, 62, RAMPS["leather"])
      c.rect(14, 62, 18, 70, RAMPS["iron"])
      c.rect(46, 62, 50, 70, RAMPS["iron"])
    elif kind == "prop_cavern_brazier":
      c.shadow_oval(31.5, 71.0, 12.0, 4.0)
      c.add_glow(31.5, 32, 28.0, (255, 132, 34), 0.8 if frame else 0.65)
      c.rect(24, 52, 39, 70, RAMPS["iron"])
      c.rect(20, 42, 44, 52, RAMPS["obsidian"])
      for fx, fh in ((25, 14 + frame * 3), (31, 18 - frame * 2), (37, 13 + frame * 3)):
        c.ellipse(fx, 40 - fh // 2, 4.0, fh / 2.0, RAMPS["flame"])
    else:  # prop_magma_crystal
      c.shadow_oval(31.5, 70.0, 14.0, 4.5)
      c.add_glow(31.5, 42, 26.0, (255, 152, 48), 0.72 if frame else 0.52)
      c.ellipse(24, 52, 6.0, 15.0, RAMPS["amber_glow"])
      c.ellipse(33, 44 + bob // 2, 7.5, 22.0, RAMPS["flame"])
      c.ellipse(42, 54, 5.5, 13.0, RAMPS["amber_glow"])

    sheet.paste(c.finish(), (frame * 64, 0))
  return sheet


TALL_PROPS = (
    "prop_pine_tree",
    "prop_cypress_tree",
    "prop_potted_palm",
    "prop_fountain_statue",
    "prop_streetlamp",
    "prop_harbor_boat",
)


def render_tall_prop_sheet(kind: str) -> Image.Image:
  """Lush 256x128 (two 128x128 animated frames) Octopath/DW7 landmark billboard sprites."""
  sheet = Image.new("RGBA", (256, 128), (0, 0, 0, 0))
  for frame in range(2):
    c = HD2DCanvas(128, 128)
    sway = 1 if frame == 1 else 0

    if kind == "prop_pine_tree":
      c.shadow_oval(63.5, 114.0, 26.0, 7.0)
      c.rect(56, 86, 72, 115, RAMPS["wood_dark"])
      for tier, (y_c, rx, ry) in enumerate(((78, 35, 15), (60, 29, 14), (42, 22, 13), (25, 13, 12))):
        dx_s = sway * (tier // 2)
        c.ellipse(63.5 - rx * 0.48 + dx_s, y_c + 2, rx * 0.52, ry * 0.72, RAMPS["pine"], light_bias=-0.25)
        c.ellipse(63.5 + rx * 0.48 + dx_s, y_c + 2, rx * 0.52, ry * 0.72, RAMPS["pine"], light_bias=-0.25)
        c.ellipse(63.5 + dx_s, y_c, rx * 0.85, ry, RAMPS["pine"])
        c.ellipse(61.5 + dx_s, y_c - ry * 0.25, rx * 0.45, ry * 0.55, RAMPS["emerald"], light_bias=0.25)
    elif kind == "prop_cypress_tree":
      c.shadow_oval(63.5, 116.0, 18.0, 6.0)
      c.rect(58, 96, 70, 116, RAMPS["wood_dark"])
      for idx, (y_c, rx) in enumerate(((88, 17), (70, 15), (52, 13), (34, 10), (18, 6))):
        c.ellipse(63.5 + sway, y_c, rx, 13, RAMPS["cypress"])
        c.ellipse(58 + sway - idx * 0.3, y_c - 3, rx * 0.45, 7, RAMPS["emerald"], light_bias=0.25)
    elif kind == "prop_potted_palm":
      c.shadow_oval(63.5, 115.0, 18.0, 5.5)
      c.rect(48, 94, 80, 114, RAMPS["stone"])
      c.rect(59, 64, 69, 95, RAMPS["wood_dark"])
      for ang_deg in (-145, -110, -70, -35, 15, 165):
        ang = math.radians(ang_deg + sway * 4)
        for t in range(1, 28):
          fx = 64 + math.cos(ang) * t * 1.4
          fy = 60 + math.sin(ang) * t * 0.9 + (t * t) * 0.025
          c.ellipse(fx, fy, 4.0 - t * 0.08, 2.5, RAMPS["emerald"])
    elif kind == "prop_fountain_statue":
      c.shadow_oval(63.5, 114.0, 30.0, 8.5)
      c.add_glow(63.5, 62, 34.0, (92, 226, 248), 0.55)
      c.ellipse(63.5, 102.0, 30.0, 11.0, RAMPS["stone"])
      c.ellipse(63.5, 98.0, 24.0, 8.0, RAMPS["cyan_glow"])
      c.rect(52, 54, 76, 98, RAMPS["stone"])
      c.ellipse(63.5, 42.0, 11.0, 14.0, RAMPS["stone"])
      # Animated water arc spouting left & right
      for sx in (-1, 1):
        for i in range(16):
          wx = 64 + sx * (6 + i * 1.3)
          wy = 48 - i * 1.1 + (i * i) * 0.14 + (frame if i % 2 else 0)
          c.ellipse(wx, wy, 2.0, 2.0, RAMPS["cyan_glow"])
    elif kind == "prop_streetlamp":
      c.shadow_oval(63.5, 116.0, 12.0, 4.0)
      c.add_glow(63.5, 32, 36.0, (255, 204, 92), 0.85 if frame else 0.72)
      c.rect(56, 100, 72, 116, RAMPS["iron"])
      c.rect(60, 44, 68, 102, RAMPS["iron"])
      c.rect(52, 24, 76, 44, RAMPS["amber_glow"])
      c.rect(50, 20, 78, 25, RAMPS["iron"])
    else:  # prop_harbor_boat (sculpted multi-plank harbor boat + billowing sail & rigging)
      bob = -2 if frame == 1 else 0
      c.add_glow(63.5, 106, 36.0, (124, 214, 244), 0.38)
      # Water wake shimmer under keel
      c.ellipse(63.5, 108, 46.0, 6.0, RAMPS["cyan_glow"], light_bias=-0.25)
      # Planked timber hull with bow sheer & gunwale rail
      c.ellipse(63.5, 96 + bob, 45.0, 14.0, RAMPS["wood_dark"])
      c.ellipse(63.5, 91 + bob, 41.0, 10.5, RAMPS["leather"])
      c.rect(24, 88 + bob, 103, 93 + bob, RAMPS["wood_dark"])
      c.rect(44, 86 + bob, 50, 92 + bob, RAMPS["leather"], bias=1)
      c.rect(78, 86 + bob, 84, 92 + bob, RAMPS["leather"], bias=1)
      c.rect(28, 82 + bob, 36, 89 + bob, RAMPS["gold"])  # Stern lantern trim
      # Mast, yardarm, pennant, and shrouds
      c.rect(61, 24 + bob, 66, 90 + bob, RAMPS["wood_dark"])
      c.rect(42, 36 + bob, 90, 39 + bob, RAMPS["wood_dark"])
      c.rect(65, 22 + bob, 80 + sway * 2, 27 + bob, RAMPS["crimson"])
      for step_i in range(0, 44, 3):
        c.plot(63 - step_i // 2, 28 + bob + step_i, RAMPS["iron"][2], RAMPS["iron"][0])
        c.plot(65 + step_i // 2, 28 + bob + step_i, RAMPS["iron"][2], RAMPS["iron"][0])
      # Billowing curved square/lateen harbor sail
      for sy in range(39, 77):
        t = (sy - 39) / 38.0
        bulge = int(math.sin(t * math.pi) * (5 + sway * 2))
        lx = 46 + int(t * 6) + bulge // 2
        rx = 88 - int(t * 4) + bulge
        c.rect(lx, sy + bob, rx, sy + 1 + bob, RAMPS["white_cloth"], bias=(1 if bulge > 3 else 0))

    sheet.paste(c.finish(), (frame * 128, 0))
  return sheet
