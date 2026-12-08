"""
Native 64x64 painterly HD-2D pixel-art tileset generator inspired directly by
Octopath Traveler, Dragon Warrior VII, and Final Fantasy VIII.

Every tile is rendered natively at full 64x64 1px detail (no 2x block doubling)
using multi-octave periodic fractal noise, chamfered Voronoi flagstones/cobbles,
warm sunlit highlights, cool atmospheric shadow shifts, and animated caustic webs:
- balamb_garden_tiles.png (512x512): Warm champagne sandstone travertine,
  terracotta & slate-blue Art Nouveau Main Hall ribbons, turquoise moat caustics,
  monumental marble stairs, boxwood planter shrubs, herringbone oak bridge deck.
- balamb_overworld_tiles.png (512x512): Painterly Octopath coastal turf, sunlit
  flowers, forest floor, golden sandy beach, cobalt radial Balamb Town cobbles,
  weathered timber harbor pier, Mediterranean whitewashed stucco walls, sparkling ocean.
- fire_cavern_tiles.png (512x512): Faceted volcanic basalt slabs, glowing magma
  veins, bubbling molten lava, ember-lit basalt stairs, iron chasm bridge.
"""

from __future__ import annotations

import math
from typing import Dict, List, Tuple

import numpy as np
from PIL import Image

RGB = Tuple[int, int, int]
SZ = 64  # Full native 64x64 per tile


def _fbm(seed: int, base_freq: int = 2, octaves: int = 4) -> np.ndarray:
  """Periodic seamless [0..1] multi-octave noise field on 64x64."""
  yy, xx = np.mgrid[0:SZ, 0:SZ].astype(np.float32)
  rng = np.random.default_rng(seed)
  acc = np.zeros((SZ, SZ), dtype=np.float32)
  amp = 1.0
  total_amp = 0.0
  for o in range(octaves):
    freq = base_freq * (2**o)
    for _ in range(2):
      px = rng.uniform(0, math.tau)
      py = rng.uniform(0, math.tau)
      ang = rng.uniform(0, math.tau)
      kx = int(round(math.cos(ang) * freq)) or 1
      ky = int(round(math.sin(ang) * freq)) or 1
      acc += amp * np.sin((xx * kx + yy * ky) / SZ * math.tau + px + py * 0.5)
      total_amp += amp
    amp *= 0.52
  acc /= max(1e-5, total_amp)
  lo, hi = float(acc.min()), float(acc.max())
  return (acc - lo) / max(1e-5, hi - lo)


def _voronoi_stones(
    seed: int,
    n_pts: int = 18,
    jitter: float = 0.72,
    grid_rows: int | None = None,
    grid_cols: int | None = None,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
  """Seamless toroidal Voronoi stone map -> (dist_edge, stone_id, stone_shade)."""
  rng = np.random.default_rng(seed)
  pts: List[Tuple[float, float]] = []
  if grid_rows and grid_cols:
    for r in range(grid_rows):
      for c in range(grid_cols):
        px = (c + 0.5 + rng.uniform(-0.32, 0.32) * jitter + (0.5 if r % 2 else 0.0)) * (SZ / grid_cols)
        py = (r + 0.5 + rng.uniform(-0.28, 0.28) * jitter) * (SZ / grid_rows)
        pts.append((px % SZ, py % SZ))
  else:
    for _ in range(n_pts):
      pts.append((rng.uniform(0, SZ), rng.uniform(0, SZ)))

  yy, xx = np.mgrid[0:SZ, 0:SZ].astype(np.float32)
  d1 = np.full((SZ, SZ), 1e6, dtype=np.float32)
  d2 = np.full((SZ, SZ), 1e6, dtype=np.float32)
  sid = np.zeros((SZ, SZ), dtype=np.int32)
  best_vec_x = np.zeros((SZ, SZ), dtype=np.float32)
  best_vec_y = np.zeros((SZ, SZ), dtype=np.float32)

  for idx, (px, py) in enumerate(pts):
    dx = (xx - px + SZ * 0.5) % SZ - SZ * 0.5
    dy = (yy - py + SZ * 0.5) % SZ - SZ * 0.5
    dist = np.sqrt(dx * dx + dy * dy)
    m1 = dist < d1
    d2 = np.where(m1, d1, np.minimum(d2, dist))
    d1 = np.where(m1, dist, d1)
    sid = np.where(m1, idx, sid)
    best_vec_x = np.where(m1, dx, best_vec_x)
    best_vec_y = np.where(m1, dy, best_vec_y)

  edge = d2 - d1
  # Directional top-left stone bevel highlight vs bottom-right shadow
  bevel = np.clip((-best_vec_x * 0.55 - best_vec_y * 0.75) / 10.0, -0.5, 0.5)
  stone_rand = np.array([rng.uniform(-0.14, 0.14) for _ in range(len(pts))], dtype=np.float32)
  return edge, bevel + stone_rand[sid], sid


def _ramp(field: np.ndarray, stops: List[RGB]) -> np.ndarray:
  """Smoothly interpolate normalized field [0..1] across painterly multi-stop color ramp."""
  f = np.clip(field, 0.0, 1.0) * (len(stops) - 1)
  idx = np.clip(np.floor(f).astype(np.int32), 0, len(stops) - 2)
  frac = (f - idx)[:, :, None]
  s_arr = np.array(stops, dtype=np.float32)
  c0 = s_arr[idx]
  c1 = s_arr[idx + 1]
  rgb = np.clip(c0 * (1.0 - frac) + c1 * frac, 0, 255).astype(np.uint8)
  out = np.empty((SZ, SZ, 4), dtype=np.uint8)
  out[:, :, :3] = rgb
  out[:, :, 3] = 255
  return out


def _place(atlas: Image.Image, col: int, row: int, buf: np.ndarray) -> None:
  atlas.paste(Image.fromarray(buf, mode="RGBA"), (col * SZ, row * SZ))


# ---------------------------------------------------------------------------
# 1. Balamb Garden Main Hall Atlas (512x512, FF8 Image #13 + #12)
# ---------------------------------------------------------------------------
def _garden_travertine(alt: bool = False) -> np.ndarray:
  grain = _fbm(10 if not alt else 14, 2, 4)
  vein = _fbm(22 if not alt else 25, 3, 3)
  vein_band = np.exp(-((vein - 0.52) * 14.0) ** 2) * 0.22
  stops = (
      [(152, 134, 118), (192, 174, 152), (222, 206, 184), (244, 232, 212)]
      if not alt
      else [(142, 146, 156), (178, 182, 192), (210, 214, 222), (236, 238, 244)]
  )
  buf = _ramp(grain * 0.72 + 0.22 - vein_band, stops)
  # Carved architectural sandstone flagstone bevel seams every 32px
  for g in (0, 32):
    buf[g, :, :3] = (118, 102, 92) if not alt else (112, 118, 132)
    buf[:, g, :3] = (118, 102, 92) if not alt else (112, 118, 132)
    buf[g + 1, 1:, :3] = stops[-1]
    buf[1:, g + 1, :3] = stops[-1]
  return buf


def _garden_ribbon_inlay() -> np.ndarray:
  """FF8 Balamb Main Hall terracotta-orange & slate-blue Art Nouveau inlay."""
  buf = _garden_travertine(False)
  yy, xx = np.mgrid[0:SZ, 0:SZ]
  # Slate border + glowing burnt terracotta-amber centerpiece ribbon (Image #13)
  buf[(yy >= 10) & (yy <= 53), :3] = (72, 86, 112)
  buf[(yy >= 14) & (yy <= 49), :3] = (188, 106, 56)
  buf[(yy >= 18) & (yy <= 45), :3] = (224, 138, 72)
  # Fine cream inlay pin-stripes
  buf[yy == 15, :3] = (238, 224, 196)
  buf[yy == 48, :3] = (238, 224, 196)
  return buf


def _garden_light_strip() -> np.ndarray:
  buf = _garden_travertine(True)
  yy, _ = np.mgrid[0:SZ, 0:SZ]
  buf[(yy >= 23) & (yy <= 40), :3] = (54, 68, 86)
  buf[(yy >= 26) & (yy <= 37), :3] = (92, 206, 232)
  buf[(yy >= 29) & (yy <= 34), :3] = (224, 254, 255)
  return buf


def _garden_parapet_wall(arched: bool = False) -> np.ndarray:
  n = _fbm(31, 2, 4)
  stops = [(76, 82, 98), (118, 126, 144), (168, 174, 188), (218, 220, 226)]
  buf = _ramp(n * 0.45 + 0.35, stops)
  # Brushed steel & amber horizontal trim (Image #13 & #12)
  buf[0:3, :, :3] = (232, 230, 226)
  buf[60:64, :, :3] = (52, 56, 72)
  buf[28:32, :, :3] = (72, 194, 222)
  buf[:, 31:33, :3] = (62, 68, 84)
  if arched:
    yy, xx = np.mgrid[0:SZ, 0:SZ]
    in_glass = (np.abs(xx - 31.5) <= 20) & (yy >= 8) & (yy <= 48) & ((yy >= 22) | ((xx - 31.5) ** 2 + (yy - 22) ** 2 <= 400))
    sky = _ramp((1.0 - yy / 52.0) * 0.65 + n * 0.2, [(188, 226, 252), (128, 186, 238), (74, 138, 208)])
    buf[in_glass] = sky[in_glass]
    buf[in_glass & ((yy == 26) | (xx == 31)), :3] = (58, 66, 84)
  return buf


def _garden_planter_shrub(with_curb: bool) -> np.ndarray:
  n = _fbm(41, 4, 4)
  leaf = _ramp(n, [(22, 64, 34), (44, 108, 48), (74, 154, 62), (128, 198, 84)])
  # Fine crisp Octopath pixel leaf blades + blossoms
  rng = np.random.default_rng(42)
  for _ in range(44):
    bx, by = int(rng.integers(2, SZ - 3)), int(rng.integers(2, SZ - 4))
    leaf[by, bx, :3] = (146, 212, 98)
    leaf[by + 1, bx, :3] = (34, 86, 40)
  for _ in range(9):
    fx, fy = int(rng.integers(5, SZ - 5)), int(rng.integers(5, SZ - 5))
    leaf[fy, fx, :3] = (255, 242, 144) if _ % 2 else (255, 206, 222)
  if with_curb:
    yy, xx = np.mgrid[0:SZ, 0:SZ]
    curb = (xx < 7) | (xx > 56) | (yy < 7) | (yy > 56)
    stone = _ramp(n * 0.35 + 0.45, [(134, 122, 110), (186, 174, 158), (226, 216, 198)])
    leaf[curb] = stone[curb]
    leaf[(xx == 7) | (yy == 7), :3] = (86, 74, 68)
    leaf[(xx == 56) | (yy == 56), :3] = (240, 232, 218)
  return leaf


def _garden_crest() -> np.ndarray:
  buf = _garden_travertine(False)
  yy, xx = np.mgrid[0:SZ, 0:SZ]
  dx, dy = xx - 31.5, yy - 31.5
  d = np.sqrt(dx * dx + dy * dy)
  buf[(d <= 25) & (d >= 21), :3] = (224, 174, 64)
  buf[d < 21, :3] = (54, 72, 108)
  buf[(d < 16) & ((np.abs(dx) <= 3) | (np.abs(dy) <= 3)), :3] = (232, 148, 66)
  buf[d < 6, :3] = (250, 224, 128)
  return buf


def _caustic_water(frame: int, pal: List[RGB], highlight: RGB) -> np.ndarray:
  """Animated Voronoi-web caustic water / magma shader texture at 64x64."""
  rng = np.random.default_rng(700)
  pts = [(rng.uniform(0, SZ), rng.uniform(0, SZ)) for _ in range(14)]
  yy, xx = np.mgrid[0:SZ, 0:SZ].astype(np.float32)
  sx = frame * (SZ / 4.0) * 0.5
  sy = frame * (SZ / 4.0) * 0.25
  d1 = np.full((SZ, SZ), 1e6, dtype=np.float32)
  d2 = np.full((SZ, SZ), 1e6, dtype=np.float32)
  for px, py in pts:
    qx = (px + sx) % SZ
    qy = (py + sy) % SZ
    dx = (xx - qx + SZ * 0.5) % SZ - SZ * 0.5
    dy = (yy - qy + SZ * 0.5) % SZ - SZ * 0.5
    dist = np.sqrt(dx * dx + dy * dy)
    m1 = dist < d1
    d2 = np.where(m1, d1, np.minimum(d2, dist))
    d1 = np.where(m1, dist, d1)
  web = np.clip(1.0 - (d2 - d1) / 4.5, 0.0, 1.0) ** 1.7
  swell = _fbm(710, 2, 3) * 0.45 + 0.18
  buf = _ramp(swell + web * 0.65, pal)
  glint = web > 0.78
  buf[glint, :3] = highlight
  return buf


def _herringbone_wood() -> np.ndarray:
  """FF8 Bridge/Classroom warm polished oak deck planks (Image #12)."""
  grain = _fbm(85, 2, 4)
  stops = [(72, 44, 28), (118, 74, 44), (158, 104, 62), (194, 136, 84)]
  buf = _ramp(grain * 0.58 + 0.25, stops)
  yy, xx = np.mgrid[0:SZ, 0:SZ]
  for row in range(0, SZ, 16):
    buf[row, :, :3] = (54, 32, 22)
    buf[(row + 1) % SZ, :, :3] = (206, 152, 98)
    off = 16 if (row // 16) % 2 else 0
    buf[row:row + 16, (off) % SZ, :3] = (54, 32, 22)
    buf[row:row + 16, (off + 32) % SZ, :3] = (54, 32, 22)
    # Warm board-to-board tone variation
    mask = (yy >= row + 2) & (yy < row + 16) & (((xx - off) // 32) % 2 == 1)
    buf[mask, :3] = np.clip(buf[mask, :3].astype(np.int16) - 10, 0, 255).astype(np.uint8)
  return buf


def _stair_64(direction: str, stops: List[RGB], trim: RGB) -> np.ndarray:
  buf = np.zeros((SZ, SZ, 4), dtype=np.uint8)
  n = _fbm(91, 3, 3)
  for step in range(4):
    s0, s1 = step * 16, (step + 1) * 16
    shade = np.full((16, SZ), (step if direction in ("S", "E") else 3 - step) * 0.22 + 0.24, dtype=np.float32)
    shade += (n[s0:s1, :] - 0.5) * 0.16
    band = _ramp(shade, stops) if False else None
    f = np.clip(shade, 0.0, 1.0) * (len(stops) - 1)
    idx = np.clip(np.floor(f).astype(np.int32), 0, len(stops) - 2)
    frac = (f - idx)[:, :, None]
    s_arr = np.array(stops, dtype=np.float32)
    band_rgb = np.clip(s_arr[idx] * (1.0 - frac) + s_arr[idx + 1] * frac, 0, 255).astype(np.uint8)
    band_rgb[0:2, :, :] = trim
    band_rgb[14:16, :, :] = stops[0]
    band_rgb[:, 0:3, :] = stops[0]
    band_rgb[:, 61:64, :] = stops[0]
    if direction in ("N", "S"):
      buf[s0:s1, :, :3] = band_rgb
    else:
      buf[:, s0:s1, :3] = np.transpose(band_rgb, (1, 0, 2))
  buf[:, :, 3] = 255
  return buf


def generate_balamb_garden_atlas() -> Image.Image:
  atlas = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
  _place(atlas, 0, 0, _garden_travertine(False))
  _place(atlas, 1, 0, _garden_travertine(True))
  _place(atlas, 2, 0, _garden_ribbon_inlay())
  _place(atlas, 3, 0, _garden_light_strip())
  _place(atlas, 4, 0, _garden_parapet_wall(False))
  _place(atlas, 5, 0, _garden_parapet_wall(True))
  # (6,0) GARDEN_DIR_PLINTH
  plinth = _garden_travertine(True)
  yy, xx = np.mgrid[0:SZ, 0:SZ]
  d = np.sqrt((xx - 31.5) ** 2 + (yy - 31.5) ** 2)
  plinth[(d >= 20) & (d <= 26), :3] = (72, 206, 232)
  plinth[d < 20, :3] = (48, 68, 98)
  _place(atlas, 6, 0, plinth)
  # (7,0) GARDEN_CREVICE_BORDER
  edge, shade, _ = _voronoi_stones(64, grid_rows=4, grid_cols=4)
  curb = _ramp(np.clip(0.55 + shade - np.where(edge < 1.6, 0.4, 0.0), 0.0, 1.0), [(48, 48, 60), (96, 98, 112), (144, 142, 152), (186, 182, 186)])
  _place(atlas, 7, 0, curb)
  _place(atlas, 0, 1, _garden_planter_shrub(False))
  _place(atlas, 1, 1, _garden_planter_shrub(True))
  _place(atlas, 2, 1, _garden_crest())
  marble_stops = [(104, 92, 84), (156, 142, 128), (206, 192, 174), (242, 230, 210)]
  for idx, dn in enumerate(("N", "S", "E", "W")):
    _place(atlas, 3 + idx, 1, _stair_64(dn, marble_stops, (92, 208, 234)))
  # (7,1) GARDEN_GLOW_PAD
  pad = _garden_travertine(True)
  for k in range(3):
    pad[16 + k * 11:20 + k * 11, 12:52, :3] = (104, 238, 252)
  _place(atlas, 7, 1, pad)
  # (0..3,2) GARDEN_WATER_1..4 (emerald-turquoise reflective moat)
  moat_pal = [(18, 72, 102), (32, 118, 148), (64, 174, 198), (138, 224, 236)]
  for f in range(4):
    _place(atlas, f, 2, _caustic_water(f, moat_pal, (236, 254, 255)))
  _place(atlas, 4, 2, _herringbone_wood())
  return atlas


# ---------------------------------------------------------------------------
# 2. Balamb Overworld & Mediterranean Harbor Town Atlas (512x512)
# ---------------------------------------------------------------------------
def _ow_grass(flowers: bool = False) -> np.ndarray:
  n = _fbm(101 if not flowers else 104, 3, 4)
  stops = [(26, 78, 38), (48, 122, 54), (82, 162, 68), (134, 202, 92)]
  buf = _ramp(n, stops)
  rng = np.random.default_rng(109)
  for _ in range(60):
    gx, gy = int(rng.integers(1, SZ - 2)), int(rng.integers(2, SZ - 2))
    buf[gy, gx, :3] = stops[3]
    buf[gy + 1, gx, :3] = stops[0]
  if flowers:
    for fx, fy, fc in (
        (10, 14, (255, 238, 112)),
        (28, 20, (255, 248, 255)),
        (46, 12, (248, 152, 182)),
        (18, 44, (255, 238, 112)),
        (44, 48, (162, 224, 255)),
        (54, 30, (252, 192, 104)),
    ):
      buf[fy - 1:fy + 2, fx, :3] = fc
      buf[fy, fx - 1:fx + 2, :3] = fc
      buf[fy, fx, :3] = (255, 252, 224)
  return buf


def _cliff_strata(top_moss: bool, volcanic: bool = False) -> np.ndarray:
  n = _fbm(122 if not volcanic else 128, 2, 4)
  edge, shade, _ = _voronoi_stones(123 if not volcanic else 129, grid_rows=5, grid_cols=3, jitter=0.9)
  f = np.clip(0.5 + shade * 0.7 + (n - 0.5) * 0.45 - np.where(edge < 1.8, 0.36, 0.0), 0.0, 1.0)
  stops = (
      [(34, 22, 28), (68, 44, 42), (108, 68, 56), (146, 94, 70)]
      if volcanic
      else [(52, 44, 48), (94, 78, 68), (134, 114, 96), (176, 154, 126)]
  )
  buf = _ramp(f, stops)
  if top_moss and not volcanic:
    buf[0:7, :, :3] = (54, 134, 58)
    buf[0:3, :, :3] = (104, 184, 82)
    buf[7:9, :, :3] = (26, 62, 34)
  return buf


def _cobalt_cobbles(sun_mosaic: bool = False) -> np.ndarray:
  """FF8 Balamb Town coastal cobalt-blue cobblestone plaza (Image #10)."""
  edge, shade, _ = _voronoi_stones(150, grid_rows=6, grid_cols=6, jitter=0.75)
  grout = edge < 1.5
  f = np.clip(0.55 + shade * 0.65, 0.0, 1.0)
  stops = [(54, 72, 116), (86, 112, 162), (124, 152, 198), (176, 198, 226)]
  buf = _ramp(f, stops)
  buf[grout, :3] = (212, 206, 196)
  if sun_mosaic:
    yy, xx = np.mgrid[0:SZ, 0:SZ]
    d = np.sqrt((xx - 31.5) ** 2 + (yy - 31.5) ** 2)
    ang = np.arctan2(yy - 31.5, xx - 31.5)
    star = d < (18 + 6 * np.cos(ang * 4))
    buf[(d >= 22) & (d <= 25), :3] = (232, 192, 92)
    buf[star, :3] = (238, 186, 78)
    buf[d < 8, :3] = (252, 232, 146)
  return buf


def _harbor_timber_pier() -> np.ndarray:
  """Octopath Harbor weathered timber dock planks (Image #2)."""
  grain = _fbm(161, 2, 5)
  stops = [(52, 34, 24), (88, 58, 38), (124, 84, 54), (158, 114, 72)]
  buf = _ramp(grain * 0.6 + 0.25, stops)
  for y in range(0, SZ, 16):
    buf[y:y + 2, :, :3] = (38, 22, 16)
    buf[(y + 2) % SZ, :, :3] = (176, 130, 82)
    buf[y + 4:y + 6, 4:6, :3] = (46, 52, 62)
    buf[y + 4:y + 6, 58:60, :3] = (46, 52, 62)
  return buf


def _mediterranean_stucco() -> np.ndarray:
  """Balamb Town whitewashed curved stucco arch & cobalt trim (Image #10)."""
  n = _fbm(172, 2, 4)
  buf = _ramp(n * 0.4 + 0.48, [(154, 158, 178), (206, 208, 220), (236, 236, 240), (250, 248, 244)])
  buf[0:4, :, :3] = (104, 128, 174)
  buf[56:64, :, :3] = (128, 122, 118)
  # Warm lit recessed arched window
  yy, xx = np.mgrid[0:SZ, 0:SZ]
  win = (np.abs(xx - 31.5) <= 10) & (yy >= 18) & (yy <= 44) & ((yy >= 28) | ((xx - 31.5) ** 2 + (yy - 28) ** 2 <= 100))
  buf[win, :3] = (242, 198, 108)
  buf[win & (np.abs(xx - 31.5) >= 9), :3] = (72, 82, 112)
  return buf


def generate_balamb_overworld_atlas() -> Image.Image:
  atlas = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
  _place(atlas, 0, 0, _ow_grass(False))
  _place(atlas, 1, 0, _ow_grass(True))
  # (2,0) OW_FOREST dappled woodland turf
  fn = _fbm(110, 4, 4)
  _place(atlas, 2, 0, _ramp(fn, [(16, 48, 28), (32, 82, 42), (56, 122, 58), (94, 164, 74)]))
  # (3,0) OW_BEACH golden coastal sand
  sn = _fbm(115, 2, 4)
  _place(atlas, 3, 0, _ramp(sn * 0.55 + 0.3, [(168, 134, 88), (208, 172, 116), (236, 206, 148), (252, 232, 182)]))
  # (4,0) OW_ROAD highway
  rn = _fbm(118, 3, 4)
  road = _ramp(rn * 0.45 + 0.35, [(68, 72, 84), (96, 102, 116), (126, 132, 146)])
  road[:, 3:6, :3] = (196, 198, 206)
  road[:, 58:61, :3] = (196, 198, 206)
  for y in range(SZ):
    if (y // 10) % 2 == 0:
      road[y, 30:34, :3] = (240, 212, 102)
  _place(atlas, 4, 0, road)
  # (5,0) OW_RAIL
  rail = _ramp(rn, [(74, 62, 54), (104, 90, 78), (138, 122, 106)])
  for y in range(0, SZ, 8):
    rail[y:y + 3, 10:54, :3] = (86, 52, 34)
  rail[:, 16:20, :3] = (188, 198, 214)
  rail[:, 44:48, :3] = (188, 198, 214)
  _place(atlas, 5, 0, rail)
  # (6,0) OW_VOLCANIC_GROUND
  vn = _fbm(120, 3, 4)
  _place(atlas, 6, 0, _ramp(vn, [(38, 28, 32), (66, 48, 46), (98, 70, 60), (132, 94, 74)]))
  _place(atlas, 7, 0, _cliff_strata(True, False))
  # (0..3,1) OW_OCEAN_1..4
  oc_pal = [(16, 56, 112), (26, 98, 162), (52, 152, 206), (124, 206, 238)]
  for f in range(4):
    _place(atlas, f, 1, _caustic_water(f, oc_pal, (242, 252, 255)))
  _place(atlas, 4, 1, _cobalt_cobbles(False))
  _place(atlas, 5, 1, _cliff_strata(False, True))
  # (6,1) OW_CAVERN_MOUTH
  mouth = _cliff_strata(False, True)
  yy, xx = np.mgrid[0:SZ, 0:SZ]
  arch = (yy >= 18) & (np.abs(xx - 31.5) <= 17.5 - np.maximum(0, 30 - yy) * 0.75)
  mouth[arch, :3] = (20, 10, 14)
  mouth[(yy >= 40) & (np.abs(xx - 31.5) <= 10), :3] = (224, 88, 26)
  mouth[(yy >= 48) & (np.abs(xx - 31.5) <= 6), :3] = (255, 192, 64)
  _place(atlas, 6, 1, mouth)
  _place(atlas, 7, 1, _harbor_timber_pier())
  _place(atlas, 0, 2, _mediterranean_stucco())
  _place(atlas, 1, 2, _cobalt_cobbles(True))
  return atlas


# ---------------------------------------------------------------------------
# 3. Fire Cavern Atlas (512x512, Octopath Image #4)
# ---------------------------------------------------------------------------
def _fc_obsidian(cracked: bool = False) -> np.ndarray:
  edge, shade, _ = _voronoi_stones(201 if not cracked else 204, grid_rows=4, grid_cols=4, jitter=0.85)
  n = _fbm(202, 3, 4)
  f = np.clip(0.5 + shade * 0.65 + (n - 0.5) * 0.3, 0.0, 1.0)
  stops = [(32, 22, 30), (58, 38, 44), (92, 58, 56), (132, 78, 66)]
  buf = _ramp(f, stops)
  grout = edge < 1.5
  if cracked:
    buf[grout, :3] = (242, 114, 30)
    buf[edge < 0.7, :3] = (255, 206, 76)
  else:
    buf[grout, :3] = (26, 16, 22)
  return buf


def generate_fire_cavern_atlas() -> Image.Image:
  atlas = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
  _place(atlas, 0, 0, _fc_obsidian(False))
  _place(atlas, 1, 0, _fc_obsidian(True))
  _place(atlas, 2, 0, _cliff_strata(False, True))
  _place(atlas, 3, 0, _cliff_strata(False, True))
  # (4,0) FC_BRIDGE
  bridge = _harbor_timber_pier()
  bridge[:, 4:7, :3] = (72, 68, 80)
  bridge[:, 57:60, :3] = (72, 68, 80)
  _place(atlas, 4, 0, bridge)
  # (5,0) FC_DAIS
  dais = _fc_obsidian(False)
  yy, xx = np.mgrid[0:SZ, 0:SZ]
  ring = ((xx >= 6) & (xx <= 57) & ((yy == 6) | (yy == 7) | (yy == 56) | (yy == 57))) | (
      (yy >= 6) & (yy <= 57) & ((xx == 6) | (xx == 7) | (xx == 56) | (xx == 57))
  )
  dais[ring, :3] = (248, 144, 42)
  _place(atlas, 5, 0, dais)
  # (6..7,0) FC_VENT_1..2
  for f in range(2):
    vent = _fc_obsidian(True)
    wob = _fbm(220 + f, 4, 3) * 4.5 - 2.2
    d = np.sqrt((xx - 31.5) ** 2 + (yy - 31.5) ** 2) + wob
    r_hot = 12.5 if f == 0 else 15.5
    vent[d <= r_hot + 3, :3] = (202, 48, 22)
    vent[d <= r_hot, :3] = (255, 168, 42)
    vent[d <= r_hot - 4, :3] = (255, 244, 158)
    _place(atlas, 6 + f, 0, vent)
  # (0..3,1) FC_LAVA_1..4
  lava_pal = [(122, 20, 16), (206, 52, 20), (248, 132, 34), (255, 222, 88)]
  for f in range(4):
    _place(atlas, f, 1, _caustic_water(f, lava_pal, (255, 250, 192)))
  # (4..7,1) FC_STAIR_N/S/E/W
  fc_stops = [(34, 22, 28), (64, 40, 44), (98, 60, 56), (138, 84, 68)]
  for idx, dn in enumerate(("N", "S", "E", "W")):
    _place(atlas, 4 + idx, 1, _stair_64(dn, fc_stops, (242, 126, 36)))
  return atlas


TILESET_RENDERERS: Dict[str, callable] = {
    "balamb_garden_tiles": generate_balamb_garden_atlas,
    "balamb_overworld_tiles": generate_balamb_overworld_atlas,
    "fire_cavern_tiles": generate_fire_cavern_atlas,
}
