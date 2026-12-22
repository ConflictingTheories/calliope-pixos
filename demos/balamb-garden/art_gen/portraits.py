"""
Soft sculpted painterly Tetsuya Nomura Final Fantasy VIII bust portraits (192x192).

Eliminates harsh thick ink outlines and flat vector polygons in favor of:
- Feathered 3D key-light & cool sky rim-light facial planes (brow, cheekbones,
  nose bridge, chin cast shadow, collarbones).
- Luminous painterly eyes (soft lash shadow, radiant vertical iris gradient,
  crisp pupil, dual catchlights, delicate tapered ink accents).
- 24-36 overlapping feathered curved watercolor hair brush strokes with soft
  arcing crown sheen — never flat horizontal stripes or thick dark roots.
- Subtle watercolor paper tooth + crisp FF8 metallic silver-blue beveled frame.
"""

from __future__ import annotations

import math
from typing import Iterable, List, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

S = 4
INNER = 184
SIZE = 192
RGB = Tuple[int, int, int]


def _pt(x: float, y: float) -> Tuple[float, float]:
  return (x * S, y * S)


def _bezier(p0, p1, p2, p3, steps: int = 24) -> List[Tuple[float, float]]:
  pts: List[Tuple[float, float]] = []
  for i in range(steps + 1):
    t = i / steps
    u = 1.0 - t
    x = (
        (u**3) * p0[0]
        + 3 * (u**2) * t * p1[0]
        + 3 * u * (t**2) * p2[0]
        + (t**3) * p3[0]
    )
    y = (
        (u**3) * p0[1]
        + 3 * (u**2) * t * p1[1]
        + 3 * u * (t**2) * p2[1]
        + (t**3) * p3[1]
    )
    pts.append((x * S, y * S))
  return pts


def _chain(segments: Iterable[Tuple[Tuple[float, float], ...]], steps: int = 20) -> List[Tuple[float, float]]:
  poly: List[Tuple[float, float]] = []
  for seg in segments:
    poly.extend(_bezier(*seg, steps=steps))
  return poly


def _painted_poly(
    canvas: Image.Image,
    poly: List[Tuple[float, float]],
    top_col: RGB,
    bot_col: RGB,
    y0: float,
    y1: float,
    spot: Tuple[float, float, float, RGB, int] | None = None,
    rim_col: RGB | None = None,
    edge_blur: float = 1.4,
    outline: Tuple[int, int, int, int] | None = None,
) -> None:
  """Render smoothly shaded watercolor-cel polygon with subtle soft rim bounce."""
  w, h = canvas.size
  mask = Image.new("L", (w, h), 0)
  ImageDraw.Draw(mask).polygon(poly, fill=255)
  if edge_blur > 0:
    mask = mask.filter(ImageFilter.GaussianBlur(radius=edge_blur))

  ys = np.linspace(0, 1, h, dtype=np.float32)[:, None]
  sy0 = max(0.0, y0 * S / h)
  sy1 = min(1.0, max(sy0 + 0.01, y1 * S / h))
  t = np.clip((ys - sy0) / (sy1 - sy0), 0.0, 1.0)
  arr = np.zeros((h, w, 4), dtype=np.float32)
  for c in range(3):
    arr[:, :, c] = top_col[c] * (1.0 - t) + bot_col[c] * t

  if spot is not None:
    hx, hy, hr, hcol, ha = spot
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dist = np.sqrt((xx - hx * S) ** 2 + (yy - hy * S) ** 2) / max(1.0, hr * S)
    ws = np.clip(1.0 - dist, 0.0, 1.0) ** 1.5 * (ha / 255.0)
    for c in range(3):
      arr[:, :, c] = arr[:, :, c] * (1.0 - ws) + hcol[c] * ws

  if rim_col is not None:
    # Detect soft rim near right silhouette edge
    m_arr = np.array(mask, dtype=np.float32) / 255.0
    rim = np.clip((m_arr - np.roll(m_arr, -int(3 * S), axis=1)) * m_arr, 0.0, 1.0) * 0.45
    for c in range(3):
      arr[:, :, c] = arr[:, :, c] * (1.0 - rim) + rim_col[c] * rim

  arr[:, :, 3] = np.array(mask, dtype=np.float32)
  canvas.alpha_composite(Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGBA"))
  if outline is not None:
    d = ImageDraw.Draw(canvas)
    d.line(poly + [poly[0]], fill=outline, width=max(2, int(0.85 * S)), joint="curve")


def _brush_strand(
    canvas: Image.Image,
    p_root: Tuple[float, float],
    p_c1: Tuple[float, float],
    p_c2: Tuple[float, float],
    p_tip: Tuple[float, float],
    half_w: float,
    root_col: RGB,
    tip_col: RGB,
    sheen_col: RGB | None = None,
    ink_alpha: int = 75,
    taper_root: bool = True,
) -> None:
  """Paint a feathered Nomura hair lock (pointed root inside cap or broad root for spiky tufts)."""
  r_off = half_w * 0.16 if taper_root else half_w * 0.92
  mid1 = ((p_c1[0] - half_w, p_c1[1]), (p_c2[0] - half_w * 0.42, p_c2[1]))
  mid2 = ((p_c1[0] + half_w, p_c1[1]), (p_c2[0] + half_w * 0.42, p_c2[1]))
  c1 = _bezier((p_root[0] - r_off, p_root[1]), mid1[0], mid1[1], p_tip, steps=18)
  c2 = _bezier((p_root[0] + r_off, p_root[1]), mid2[0], mid2[1], p_tip, steps=18)
  poly = c1 + list(reversed(c2))
  _painted_poly(
      canvas,
      poly,
      root_col,
      tip_col,
      min(p_root[1], p_tip[1]),
      max(p_root[1], p_tip[1]),
      spot=(p_c1[0], p_c1[1], half_w * 1.45, sheen_col, 95) if sheen_col else None,
      edge_blur=1.4,
  )
  if ink_alpha > 0:
    d = ImageDraw.Draw(canvas)
    ink_c = (max(0, tip_col[0] - 42), max(0, tip_col[1] - 34), max(0, tip_col[2] - 28), ink_alpha)
    d.line(c1[4:] + [c1[-1]], fill=ink_c, width=max(2, int(0.6 * S)), joint="curve")


def _backdrop(top: RGB, bot: RGB, glow: RGB, spark_seed: int = 99) -> Image.Image:
  w, h = INNER * S, INNER * S
  yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
  ty = yy / max(1, h - 1)
  arr = np.zeros((h, w, 4), dtype=np.float32)
  for c in range(3):
    arr[:, :, c] = top[c] * (1.0 - ty) + bot[c] * ty
  dx = (xx - w * 0.5) / (w * 0.44)
  dy = (yy - h * 0.42) / (h * 0.44)
  halo = np.exp(-(dx * dx + dy * dy) * 2.1) * 0.48
  for c in range(3):
    arr[:, :, c] = arr[:, :, c] * (1.0 - halo) + glow[c] * halo
  rng = np.random.default_rng(spark_seed)
  arr[:, :, :3] = np.clip(arr[:, :, :3] + rng.normal(0.0, 2.2, (h, w, 1)), 0, 255)
  arr[:, :, 3] = 255.0
  return Image.fromarray(arr.astype(np.uint8), mode="RGBA")


def _sculpted_face(
    canvas: Image.Image,
    cx: float = 92.0,
    skin_hi: RGB = (254, 228, 208),
    skin_mid: RGB = (238, 198, 174),
    skin_shd: RGB = (196, 140, 126),
    cheek_w: float = 34.5,
    neck_w: float = 12.2,
) -> None:
  # Tapered neck & trapezius with soft cast jaw shadow
  neck = _chain([
      ((cx - neck_w, 108), (cx - neck_w * 0.9, 128), (cx - neck_w * 1.15, 146), (cx - neck_w * 1.7, 160)),
      ((cx - neck_w * 1.7, 160), (cx, 168), (cx, 168), (cx + neck_w * 1.7, 160)),
      ((cx + neck_w * 1.7, 160), (cx + neck_w * 1.15, 146), (cx + neck_w * 0.9, 128), (cx + neck_w, 108)),
  ])
  _painted_poly(canvas, neck, skin_shd, skin_mid, 108, 164, spot=(cx, 142, 16, skin_hi, 75), edge_blur=1.6)

  # Soft chin cast shadow feathered onto neck
  jaw_shd = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
  ImageDraw.Draw(jaw_shd).ellipse([(cx - 16) * S, 110 * S, (cx + 16) * S, 130 * S], fill=(142, 88, 86, 115))
  canvas.alpha_composite(jaw_shd.filter(ImageFilter.GaussianBlur(radius=9.0)))

  # Sculpted face oval with delicate chin taper
  chin_y = 119.5
  face = _chain([
      ((cx - cheek_w, 66), (cx - cheek_w * 1.02, 86), (cx - cheek_w * 0.88, 101), (cx - 15.0, 113.0)),
      ((cx - 15.0, 113.0), (cx - 7.0, chin_y - 1.2), (cx - 2.5, chin_y + 0.6), (cx, chin_y)),
      ((cx, chin_y), (cx + 2.5, chin_y + 0.6), (cx + 7.0, chin_y - 1.2), (cx + 15.0, 113.0)),
      ((cx + 15.0, 113.0), (cx + cheek_w * 0.88, 101), (cx + cheek_w * 1.02, 86), (cx + cheek_w, 66)),
      ((cx + cheek_w, 66), (cx + cheek_w * 0.72, 34), (cx - cheek_w * 0.72, 34), (cx - cheek_w, 66)),
  ])
  _painted_poly(
      canvas,
      face,
      skin_mid,
      skin_hi,
      46,
      120,
      spot=(cx - 6.0, 88.0, 30.0, skin_hi, 135),
      rim_col=(188, 212, 244),
      outline=(86, 52, 48, 140),
  )

  # Soft atmospheric cheekbone flush + brow ridge shading
  shade = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
  sd = ImageDraw.Draw(shade)
  for sx in (-1, 1):
    sd.ellipse([(cx + sx * 17.5 - 10) * S, 91 * S, (cx + sx * 17.5 + 10) * S, 102 * S], fill=(224, 128, 118, 48))
  sd.ellipse([(cx - 12) * S, 82 * S, (cx - 2) * S, 96 * S], fill=(255, 240, 224, 48))
  canvas.alpha_composite(shade.filter(ImageFilter.GaussianBlur(radius=10.0)))


def _painterly_eye(
    canvas: Image.Image,
    cx: float,
    cy: float,
    w: float,
    h: float,
    iris_top: RGB,
    iris_bot: RGB,
    is_left: bool,
    brow_y: float = -7.6,
    brow_tilt: float = 0.0,
    brow_col: RGB = (74, 48, 38),
    intense: bool = False,
) -> None:
  sign = -1.0 if is_left else 1.0
  # Feathered eye socket shadow
  sock = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
  ImageDraw.Draw(sock).ellipse([(cx - w * 0.72) * S, (cy - h * 0.92) * S, (cx + w * 0.72) * S, (cy + h * 0.42) * S], fill=(154, 106, 102, 58))
  canvas.alpha_composite(sock.filter(ImageFilter.GaussianBlur(radius=4.0)))

  w2, h2 = w * 0.5, h * 0.5
  sclera = _chain([
      ((cx - w2, cy + 0.4), (cx - w2 * 0.42, cy - h2 * 1.1), (cx + w2 * 0.42, cy - h2 * 1.1), (cx + w2, cy + 0.3)),
      ((cx + w2, cy + 0.3), (cx + w2 * 0.48, cy + h2 * 0.85), (cx - w2 * 0.48, cy + h2 * 0.85), (cx - w2, cy + 0.4)),
  ])
  _painted_poly(canvas, sclera, (214, 212, 226), (252, 248, 246), cy - h2, cy + h2, edge_blur=0.8)

  iris_l = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
  iw, ih = w * 0.34, h * (0.58 if not intense else 0.53)
  icy = cy + (0.4 if intense else 0.2)
  ipoly = [((cx + math.cos(a) * iw) * S, (icy + math.sin(a) * ih) * S) for a in np.linspace(0, math.tau, 32, endpoint=False)]
  _painted_poly(iris_l, ipoly, iris_top, iris_bot, icy - ih, icy + ih, spot=(cx + 1.0, icy + ih * 0.36, iw * 0.9, (238, 252, 255), 135), edge_blur=0.7)
  idraw = ImageDraw.Draw(iris_l)
  pr = iw * 0.42
  idraw.ellipse([(cx - pr) * S, (icy - pr * 1.1) * S, (cx + pr) * S, (icy + pr * 1.1) * S], fill=(22, 20, 32, 255))
  idraw.polygon([_pt(cx - w2, cy - h2 * 0.65), _pt(cx + w2, cy - h2 * 0.65), _pt(cx + w2 * 0.8, cy - h2 * 0.1), _pt(cx - w2 * 0.8, cy - h2 * 0.1)], fill=(38, 30, 48, 68))

  smask = Image.new("L", canvas.size, 0)
  ImageDraw.Draw(smask).polygon(sclera, fill=255)
  r, g, b, a = iris_l.split()
  canvas.alpha_composite(Image.merge("RGBA", (r, g, b, Image.fromarray(np.minimum(np.array(a), np.array(smask)), mode="L"))))

  d = ImageDraw.Draw(canvas)
  outer_x = cx + (-w2 if is_left else w2)
  inner_x = cx + (w2 if is_left else -w2)
  lash = _bezier((outer_x - sign * 1.8, cy + 0.3), (cx - sign * w2 * 0.38, cy - h2 * 1.12), (cx + sign * w2 * 0.52, cy - h2 * 1.02), (inner_x, cy + 0.5), steps=22)
  d.line(lash, fill=(52, 32, 34, 235), width=max(2, int((1.8 if intense else 1.55) * S)), joint="curve")
  d.ellipse([(cx - iw * 0.62) * S, (icy - ih * 0.56) * S, (cx - iw * 0.06) * S, (icy - ih * 0.04) * S], fill=(255, 255, 255, 250))
  d.ellipse([(cx + iw * 0.18) * S, (icy + ih * 0.24) * S, (cx + iw * 0.48) * S, (icy + ih * 0.54) * S], fill=(255, 250, 242, 215))

  iy = cy + brow_y + brow_tilt
  oy = cy + brow_y - brow_tilt * 0.55
  brow = _bezier((inner_x, iy), (cx + sign * w2 * 0.2, iy - 2.0), (cx - sign * w2 * 0.45, oy - 1.6), (outer_x - sign * 1.8, oy + 0.7), steps=14)
  d.line(brow, fill=(brow_col[0], brow_col[1], brow_col[2], 220), width=max(2, int((1.4 if intense else 1.15) * S)), joint="curve")


def _painterly_nose_mouth(canvas: Image.Image, cx: float = 92.0, smile: float = 0.0, lip_col: RGB = (196, 122, 118)) -> None:
  sh = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
  ImageDraw.Draw(sh).polygon([_pt(cx + 0.8, 83), _pt(cx - 2.5, 97.5), _pt(cx + 1.8, 99)], fill=(184, 126, 116, 105))
  canvas.alpha_composite(sh.filter(ImageFilter.GaussianBlur(radius=2.6)))
  d = ImageDraw.Draw(canvas)
  d.line([_pt(cx - 2.2, 97.0), _pt(cx + 0.8, 98.4)], fill=(78, 46, 42, 175), width=max(2, int(0.95 * S)), joint="curve")
  my = 108.0
  if smile > 0.35:
    mt = _bezier((cx - 7.8, my - 0.6), (cx - 2.5, my + 0.8), (cx + 2.5, my + 0.8), (cx + 7.8, my - 0.8), steps=14)
    mb = _bezier((cx - 7.8, my - 0.6), (cx - 3.0, my + 4.4), (cx + 3.0, my + 4.4), (cx + 7.8, my - 0.8), steps=14)
    d.polygon(mt + list(reversed(mb)), fill=(252, 248, 246, 238))
    d.line(mt, fill=(76, 44, 42, 210), width=max(2, int(0.95 * S)), joint="curve")
    d.line(mb, fill=(lip_col[0], lip_col[1], lip_col[2], 200), width=max(2, int(0.9 * S)), joint="curve")
  else:
    m = _bezier((cx - 6.2, my), (cx - 2.0, my - smile * 1.1), (cx + 2.0, my - smile * 1.1), (cx + 6.2, my - smile * 1.3), steps=12)
    d.line(m, fill=(76, 44, 42, 200), width=max(2, int(1.05 * S)), joint="curve")


def _crown_halo(canvas: Image.Image, cx: float, cy: float, rx: float, col: RGB) -> None:
  """Soft slanted Nomura hair highlight sheen arc masked cleanly inside top dome."""
  gl = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
  gd = ImageDraw.Draw(gl)
  pts = _bezier((cx - rx * 0.78, cy + 4), (cx - rx * 0.25, cy - 3), (cx + rx * 0.35, cy - 2), (cx + rx * 0.72, cy + 5), steps=18)
  gd.line(pts, fill=(col[0], col[1], col[2], 62), width=max(2, int(3.2 * S)), joint="curve")
  canvas.alpha_composite(gl.filter(ImageFilter.GaussianBlur(radius=4.5)))


def _frame(inner_hi: Image.Image) -> Image.Image:
  inner = inner_hi.resize((INNER, INNER), Image.Resampling.LANCZOS)
  out = Image.new("RGBA", (SIZE, SIZE), (24, 30, 44, 255))
  out.paste(inner, (4, 4))
  d = ImageDraw.Draw(out)
  d.rectangle([0, 0, SIZE - 1, SIZE - 1], outline=(42, 52, 72, 255))
  d.rectangle([1, 1, SIZE - 2, SIZE - 2], outline=(192, 212, 234, 255))
  d.rectangle([2, 2, SIZE - 3, SIZE - 3], outline=(110, 134, 166, 255))
  d.rectangle([3, 3, SIZE - 4, SIZE - 4], outline=(28, 36, 52, 255))
  for px, py in ((2, 2), (SIZE - 4, 2), (2, SIZE - 4), (SIZE - 4, SIZE - 4)):
    d.rectangle([px, py, px + 1, py + 1], fill=(240, 248, 255, 255))
  return out


def render_squall_portrait() -> Image.Image:
  cx = 92.0
  c = _backdrop((36, 52, 78), (18, 26, 42), (118, 168, 218), spark_seed=801)

  # Layered back chestnut hair mass
  back = _chain([
      ((cx - 44, 96), (cx - 50, 52), (cx - 32, 16), (cx, 16)),
      ((cx, 16), (cx + 32, 16), (cx + 50, 52), (cx + 44, 96)),
      ((cx + 44, 96), (cx + 34, 114), (cx + 18, 108), (cx, 102)),
      ((cx, 102), (cx - 18, 108), (cx - 34, 114), (cx - 44, 96)),
  ])
  _painted_poly(c, back, (96, 58, 44), (42, 24, 22), 16, 114, spot=(cx - 10, 32, 28, (148, 96, 72), 115), rim_col=(132, 178, 224))

  # Cropped leather bomber + tee + Griever cross
  jacket = _chain([
      ((26, 184), (30, 146), (48, 134), (72, 132)),
      ((72, 132), (112, 132), (112, 132), (112, 132)),
      ((112, 132), (136, 134), (154, 146), (158, 184)),
      ((158, 184), (26, 184), (26, 184), (26, 184)),
  ])
  _painted_poly(c, jacket, (56, 62, 74), (22, 24, 30), 132, 184, rim_col=(118, 152, 198))
  _painted_poly(c, [_pt(72, 134), _pt(112, 134), _pt(105, 184), _pt(79, 184)], (242, 244, 248), (190, 198, 212), 134, 184)
  d = ImageDraw.Draw(c)
  d.line([_pt(75, 136), _pt(92, 168), _pt(109, 136)], fill=(176, 188, 206, 225), width=max(2, int(1.2 * S)))
  d.polygon([_pt(92, 163), _pt(98, 171), _pt(92, 181), _pt(86, 171)], fill=(214, 226, 242, 255))

  _sculpted_face(c, cx=cx, cheek_w=33.5, neck_w=12.2)

  # Lush textured shearling fur collar framing open bomber jacket
  fur_poly = _chain([
      ((48, 144), (56, 126), (72, 128), (82, 138)),
      ((82, 138), (92, 142), (102, 138), (102, 138)),
      ((102, 138), (112, 128), (128, 126), (136, 144)),
      ((136, 144), (118, 152), (92, 156), (66, 152)),
      ((66, 152), (56, 148), (50, 146), (48, 144)),
  ])
  _painted_poly(c, fur_poly, (248, 240, 228), (176, 158, 140), 126, 156, spot=(cx, 136, 26, (255, 250, 240), 90), edge_blur=2.0)

  _painterly_eye(c, cx - 15.0, 81.5, 15.6, 9.2, (34, 76, 128), (118, 188, 236), True, brow_y=-7.6, brow_tilt=1.9, brow_col=(68, 42, 32), intense=True)
  _painterly_eye(c, cx + 15.0, 81.5, 15.6, 9.2, (34, 76, 128), (118, 188, 236), False, brow_y=-7.6, brow_tilt=1.9, brow_col=(68, 42, 32), intense=True)
  _painterly_nose_mouth(c, cx=cx, smile=-0.16)

  scar = _bezier((cx + 2.5, 65.5), (cx + 5.5, 74.0), (cx + 8.8, 82.0), (cx + 12.2, 91.5), steps=14)
  ImageDraw.Draw(c).line(scar, fill=(186, 72, 70, 225), width=max(2, int(1.35 * S)), joint="curve")

  # Crown cap + tapering feathered chestnut bangs inside silhouette (zero boxy forehead corners)
  cap = _chain([
      ((cx - 44, 74), (cx - 46, 36), (cx - 26, 17), (cx, 17)),
      ((cx, 17), (cx + 26, 17), (cx + 46, 36), (cx + 44, 74)),
      ((cx + 44, 74), (cx + 32, 46), (cx + 12, 38), (cx, 44)),
      ((cx, 44), (cx - 12, 38), (cx - 32, 46), (cx - 44, 74)),
  ])
  ht, hb, sh = (116, 72, 52), (58, 34, 24), (176, 122, 92)
  _painted_poly(c, cap, ht, hb, 17, 74, spot=(cx - 8, 30, 24, sh, 95))
  for args in [
      ((cx - 34, 42), (cx - 42, 68), (cx - 42, 90), (cx - 30, 112), 7.5),
      ((cx + 34, 42), (cx + 42, 68), (cx + 42, 90), (cx + 30, 112), 7.5),
      ((cx - 22, 32), (cx - 26, 54), (cx - 24, 72), (cx - 18, 88), 6.2),
      ((cx - 8, 28), (cx - 12, 48), (cx - 10, 66), (cx - 6, 82), 5.8),
      ((cx + 5, 28), (cx + 8, 48), (cx + 6, 66), (cx + 1, 80), 5.8),
      ((cx + 18, 30), (cx + 24, 50), (cx + 22, 68), (cx + 16, 86), 6.0),
      ((cx + 28, 36), (cx + 34, 54), (cx + 32, 70), (cx + 26, 86), 5.2),
  ]:
    _brush_strand(c, *args, ht, hb, sh)
  _crown_halo(c, cx - 2, 30, 22, (198, 144, 112))
  return _frame(c)


def render_quistis_portrait() -> Image.Image:
  cx = 92.0
  c = _backdrop((54, 42, 68), (24, 20, 38), (194, 134, 142), spark_seed=802)

  back = _chain([
      ((cx - 46, 82), (cx - 48, 34), (cx - 24, 18), (cx, 18)),
      ((cx, 18), (cx + 24, 18), (cx + 48, 34), (cx + 46, 82)),
      ((cx + 46, 82), (cx + 48, 128), (cx + 38, 156), (cx + 26, 158)),
      ((cx + 26, 158), (cx, 140), (cx, 140), (cx - 26, 158)),
      ((cx - 26, 158), (cx - 38, 156), (cx - 48, 128), (cx - 46, 82)),
  ])
  _painted_poly(c, back, (242, 204, 124), (174, 128, 66), 18, 158, spot=(cx - 10, 42, 30, (255, 232, 168), 110))

  tunic = _chain([
      ((28, 184), (32, 146), (52, 134), (74, 130)),
      ((74, 130), (110, 130), (110, 130), (110, 130)),
      ((110, 130), (132, 134), (152, 146), (156, 184)),
      ((156, 184), (28, 184), (28, 184), (28, 184)),
  ])
  _painted_poly(c, tunic, (188, 48, 60), (112, 22, 34), 130, 184)
  d = ImageDraw.Draw(c)
  d.polygon([_pt(72, 130), _pt(92, 162), _pt(82, 174), _pt(60, 140)], fill=(38, 48, 76, 255))
  d.polygon([_pt(112, 130), _pt(92, 162), _pt(102, 174), _pt(124, 140)], fill=(38, 48, 76, 255))
  d.line([_pt(62, 138), _pt(92, 166), _pt(122, 138)], fill=(234, 198, 96, 235), width=max(2, int(1.35 * S)))

  _sculpted_face(c, cx=cx, skin_hi=(255, 228, 210), cheek_w=32.5, neck_w=11.0)
  _painterly_eye(c, cx - 14.5, 81.5, 15.2, 9.0, (34, 98, 128), (112, 198, 218), True, brow_y=-8.2, brow_tilt=0.8, brow_col=(148, 108, 62))
  _painterly_eye(c, cx + 14.5, 81.5, 15.2, 9.0, (34, 98, 128), (112, 198, 218), False, brow_y=-8.2, brow_tilt=0.8, brow_col=(148, 108, 62))
  _painterly_nose_mouth(c, cx=cx, smile=0.22, lip_col=(208, 122, 126))

  glass = Image.new("RGBA", c.size, (0, 0, 0, 0))
  gd = ImageDraw.Draw(glass)
  for sx in (-1, 1):
    ex = cx + sx * 15.0
    gd.rounded_rectangle([(ex - 11.0) * S, 74.8 * S, (ex + 11.0) * S, 89.0 * S], radius=3 * S, fill=(214, 238, 255, 36), outline=(146, 164, 190, 220), width=max(2, int(1.1 * S)))
    gd.line([_pt(ex - 7, 76), _pt(ex - 1, 88)], fill=(255, 255, 255, 95), width=max(2, int(1.2 * S)))
  gd.line([_pt(cx - 4.0, 80.5), _pt(cx + 4.0, 80.5)], fill=(146, 164, 190, 230), width=max(2, int(1.1 * S)))
  c.alpha_composite(glass)

  ht, hb, sh = (248, 216, 134), (184, 136, 70), (255, 242, 186)
  cap_q = _chain([
      ((cx - 44, 72), (cx - 44, 34), (cx - 24, 18), (cx, 18)),
      ((cx, 18), (cx + 24, 18), (cx + 44, 34), (cx + 44, 72)),
      ((cx + 44, 72), (cx + 28, 44), (cx + 8, 38), (cx, 44)),
      ((cx, 44), (cx - 8, 38), (cx - 28, 44), (cx - 44, 72)),
  ])
  _painted_poly(c, cap_q, ht, hb, 18, 72, spot=(cx - 8, 28, 24, sh, 95))
  for args in [
      ((cx - 34, 42), (cx - 42, 74), (cx - 40, 112), (cx - 28, 148), 7.2),
      ((cx + 34, 42), (cx + 42, 74), (cx + 40, 112), (cx + 28, 148), 7.2),
      ((cx - 4, 26), (cx - 18, 42), (cx - 24, 60), (cx - 20, 76), 6.5),
      ((cx + 6, 26), (cx + 18, 42), (cx + 24, 60), (cx + 18, 76), 6.5),
  ]:
    _brush_strand(c, *args, ht, hb, sh)
  _crown_halo(c, cx, 29, 22, (255, 244, 198))
  return _frame(c)


def render_zell_portrait() -> Image.Image:
  cx = 92.0
  c = _backdrop((64, 40, 38), (28, 20, 26), (224, 132, 92), spark_seed=803)

  crown = _chain([
      ((cx - 34, 72), (cx - 42, 52), (cx - 42, 32), (cx - 28, 24)),
      ((cx - 28, 24), (cx - 18, 10), (cx - 6, 12), (cx, 20)),
      ((cx, 20), (cx + 8, 8), (cx + 24, 10), (cx + 24, 24)),
      ((cx + 24, 24), (cx + 40, 20), (cx + 46, 38), (cx + 34, 60)),
      ((cx + 34, 60), (cx, 54), (cx, 54), (cx - 34, 72)),
  ])
  _painted_poly(c, crown, (254, 224, 120), (196, 144, 54), 10, 72, spot=(cx - 8, 28, 24, (255, 244, 176), 115))

  shoulders = _chain([
      ((26, 184), (32, 146), (52, 134), (72, 132)),
      ((72, 132), (112, 132), (112, 132), (112, 132)),
      ((112, 132), (132, 134), (152, 146), (158, 184)),
      ((158, 184), (26, 184), (26, 184), (26, 184)),
  ])
  _painted_poly(c, shoulders, (198, 50, 48), (116, 24, 26), 132, 184)
  d = ImageDraw.Draw(c)
  d.polygon([_pt(68, 134), _pt(116, 134), _pt(110, 184), _pt(74, 184)], fill=(246, 246, 248, 255))
  d.polygon([_pt(52, 136), _pt(68, 134), _pt(74, 184), _pt(54, 184)], fill=(30, 32, 40, 255))
  d.polygon([_pt(116, 134), _pt(132, 136), _pt(130, 184), _pt(110, 184)], fill=(30, 32, 40, 255))

  _sculpted_face(c, cx=cx, skin_hi=(252, 218, 192), skin_mid=(236, 192, 166), cheek_w=33.5, neck_w=12.6)
  ImageDraw.Draw(c).rectangle([_pt(78, 128), _pt(106, 134)], fill=(28, 30, 38, 255))

  _painterly_eye(c, cx - 15.0, 81.5, 15.8, 9.6, (42, 112, 74), (124, 198, 126), True, brow_y=-8.6, brow_tilt=-1.2, brow_col=(168, 120, 46))
  _painterly_eye(c, cx + 15.0, 81.5, 15.8, 9.6, (42, 112, 74), (124, 198, 126), False, brow_y=-8.6, brow_tilt=-1.2, brow_col=(168, 120, 46))
  _painterly_nose_mouth(c, cx=cx, smile=0.72)

  td = ImageDraw.Draw(c)
  td.line([_pt(cx + 21, 66), _pt(cx + 28, 72), _pt(cx + 24, 83), _pt(cx + 30, 93), _pt(cx + 22, 101)], fill=(28, 34, 64, 230), width=max(2, int(1.8 * S)))
  td.line([_pt(cx + 18, 76), _pt(cx + 25, 81), _pt(cx + 19, 91)], fill=(28, 34, 64, 230), width=max(2, int(1.35 * S)))

  # Organic golden swept pompadour tufts overlapping forehead cleanly without flat blocky bar
  front_spikes = _chain([
      ((cx - 35, 62), (cx - 34, 48), (cx - 26, 40), (cx - 20, 44)),
      ((cx - 20, 44), (cx - 22, 32), (cx - 18, 20), (cx - 16, 15)),
      ((cx - 16, 15), (cx - 12, 26), (cx - 10, 34), (cx - 8, 40)),
      ((cx - 8, 40), (cx - 5, 24), (cx - 1, 14), (cx + 1, 9)),
      ((cx + 1, 9), (cx + 4, 22), (cx + 6, 32), (cx + 8, 40)),
      ((cx + 8, 40), (cx + 12, 24), (cx + 16, 15), (cx + 19, 12)),
      ((cx + 19, 12), (cx + 20, 26), (cx + 21, 34), (cx + 22, 42)),
      ((cx + 22, 42), (cx + 30, 36), (cx + 36, 44), (cx + 35, 60)),
      ((cx + 35, 60), (cx + 22, 46), (cx - 20, 46), (cx - 35, 62)),
  ])
  _painted_poly(c, front_spikes, (254, 226, 122), (196, 142, 54), 9, 62, spot=(cx - 6, 30, 24, (255, 246, 188), 115))
  _crown_halo(c, cx, 32, 20, (255, 248, 206))
  return _frame(c)


def render_selphie_portrait() -> Image.Image:
  cx = 92.0
  c = _backdrop((46, 64, 86), (26, 40, 56), (242, 212, 118), spark_seed=804)

  bob = _chain([
      ((cx - 46, 110), (cx - 44, 62), (cx - 32, 18), (cx, 18)),
      ((cx, 18), (cx + 32, 18), (cx + 44, 62), (cx + 46, 110)),
      ((cx + 46, 110), (cx + 54, 116), (cx + 50, 126), (cx + 34, 120)),
      ((cx + 34, 120), (cx, 108), (cx, 108), (cx - 34, 120)),
      ((cx - 34, 120), (cx - 50, 126), (cx - 54, 116), (cx - 46, 110)),
  ])
  _painted_poly(c, bob, (128, 80, 56), (66, 36, 28), 18, 126, spot=(cx - 8, 38, 26, (176, 118, 86), 105))

  shoulders = _chain([
      ((38, 184), (44, 148), (58, 142), (76, 144)),
      ((76, 144), (92, 154), (92, 154), (108, 144)),
      ((108, 144), (126, 142), (140, 148), (146, 184)),
      ((146, 184), (38, 184), (38, 184), (38, 184)),
  ])
  _painted_poly(c, shoulders, (250, 214, 72), (218, 158, 34), 142, 184)
  _sculpted_face(c, cx=cx, skin_hi=(255, 228, 210), cheek_w=32.5, neck_w=10.8)
  d = ImageDraw.Draw(c)
  # Crisp white halter top straps sloping cleanly toward chest
  d.polygon([_pt(74, 144), _pt(82, 142), _pt(90, 174), _pt(83, 174)], fill=(246, 246, 250, 255))
  d.polygon([_pt(110, 144), _pt(102, 142), _pt(94, 174), _pt(101, 174)], fill=(246, 246, 250, 255))

  _painterly_eye(c, cx - 14.5, 81.5, 16.0, 10.4, (46, 124, 84), (132, 214, 134), True, brow_y=-8.8, brow_tilt=-1.2, brow_col=(92, 56, 38))
  _painterly_eye(c, cx + 14.5, 81.5, 16.0, 10.4, (46, 124, 84), (132, 214, 134), False, brow_y=-8.8, brow_tilt=-1.2, brow_col=(92, 56, 38))
  _painterly_nose_mouth(c, cx=cx, smile=0.82, lip_col=(218, 128, 126))

  ht, hb, sh = (138, 86, 58), (70, 40, 28), (192, 134, 98)
  cap_s = _chain([
      ((cx - 42, 68), (cx - 42, 32), (cx - 24, 18), (cx, 18)),
      ((cx, 18), (cx + 24, 18), (cx + 42, 32), (cx + 42, 68)),
      ((cx + 42, 68), (cx + 26, 44), (cx + 10, 38), (cx, 42)),
      ((cx, 42), (cx - 10, 38), (cx - 26, 44), (cx - 42, 68)),
  ])
  _painted_poly(c, cap_s, ht, hb, 18, 68, spot=(cx - 6, 28, 22, sh, 95))
  for args in [
      ((cx - 32, 48), (cx - 38, 82), (cx - 42, 104), (cx - 48, 118), 7.0),
      ((cx + 32, 48), (cx + 38, 82), (cx + 42, 104), (cx + 48, 118), 7.0),
      ((cx - 16, 32), (cx - 18, 48), (cx - 16, 58), (cx - 14, 68), 6.0),
      ((cx - 2, 30), (cx - 2, 46), (cx, 58), (cx, 66), 6.0),
      ((cx + 14, 32), (cx + 16, 48), (cx + 16, 58), (cx + 16, 68), 6.0),
  ]:
    _brush_strand(c, *args, ht, hb, sh)
  _crown_halo(c, cx, 29, 20, (206, 152, 116))
  return _frame(c)


def render_cadet_portrait(is_female: bool) -> Image.Image:
  cx = 92.0
  c = _backdrop((36, 54, 78), (20, 30, 48), (112, 174, 214), spark_seed=805 if not is_female else 806)
  uniform = _chain([
      ((28, 184), (34, 144), (54, 134), (72, 132)),
      ((72, 132), (112, 132), (112, 132), (112, 132)),
      ((112, 132), (130, 134), (150, 144), (156, 184)),
      ((156, 184), (28, 184), (28, 184), (28, 184)),
  ])
  _painted_poly(c, uniform, (44, 72, 122), (24, 40, 74), 132, 184)
  d = ImageDraw.Draw(c)
  d.polygon([_pt(68, 134), _pt(116, 134), _pt(108, 176), _pt(76, 176)], fill=(238, 240, 246, 255))
  d.line([_pt(44, 140), _pt(68, 136)], fill=(228, 192, 88, 245), width=max(2, int(2.0 * S)))
  d.line([_pt(116, 136), _pt(140, 140)], fill=(228, 192, 88, 245), width=max(2, int(2.0 * S)))
  if is_female:
    d.polygon([_pt(92, 152), _pt(82, 144), _pt(82, 160)], fill=(196, 48, 56, 255))
    d.polygon([_pt(92, 152), _pt(102, 144), _pt(102, 160)], fill=(196, 48, 56, 255))
    ponytail = _chain([
        ((118, 44), (138, 52), (146, 78), (138, 116)),
        ((138, 116), (128, 110), (122, 92), (118, 44)),
    ])
    _painted_poly(c, ponytail, (168, 86, 58), (96, 42, 30), 44, 116)

  _sculpted_face(c, cx=cx, cheek_w=32.0 if is_female else 33.5, neck_w=11.0 if is_female else 12.2)
  et, eb = ((62, 106, 74), (138, 196, 126)) if is_female else ((54, 78, 114), (124, 164, 212))
  ht, hb = ((168, 86, 58), (118, 54, 38)) if is_female else ((94, 62, 46), (62, 38, 30))
  _painterly_eye(c, cx - 14.5, 81.5, 15.2, 9.4, et, eb, True, brow_col=hb)
  _painterly_eye(c, cx + 14.5, 81.5, 15.2, 9.4, et, eb, False, brow_col=hb)
  _painterly_nose_mouth(c, cx=cx, smile=0.45 if is_female else 0.12)
  cap_c = _chain([
      ((cx - 40, 70), (cx - 40, 34), (cx - 22, 18), (cx, 18)),
      ((cx, 18), (cx + 22, 18), (cx + 40, 34), (cx + 40, 70)),
      ((cx + 40, 70), (cx + 24, 44), (cx + 8, 38), (cx, 42)),
      ((cx, 42), (cx - 8, 38), (cx - 24, 44), (cx - 40, 70)),
  ])
  _painted_poly(c, cap_c, ht, hb, 18, 70)
  for bx, end_y in ((-20, 68), (-6, 62), (8, 62), (22, 68)):
    _brush_strand(c, (cx + bx, 32), (cx + bx - 2, 46), (cx + bx - 1, 56), (cx + bx, end_y), 5.8, ht, hb, ink_alpha=24)
  _crown_halo(c, cx, 30, 20, (min(255, ht[0] + 45), min(255, ht[1] + 40), min(255, ht[2] + 34)))
  return _frame(c)


def render_ifrit_portrait() -> Image.Image:
  cx = 92.0
  c = _backdrop((40, 12, 14), (14, 6, 8), (244, 118, 38), spark_seed=807)

  # Swirling multi-tongue flame mane aura anchored behind shoulders
  for fx, cx_off, top_y, rx in ((48, -10, 32, 12), (68, -4, 14, 14), (92, 4, 6, 16), (116, 6, 14, 14), (136, 10, 32, 12)):
    _brush_strand(c, (fx, 152), (fx + cx_off, 92), (fx - cx_off, 48), (fx + cx_off * 0.6, top_y), rx, (196, 36, 18), (255, 206, 66), (255, 244, 156), ink_alpha=0)

  shoulders = _chain([
      ((26, 184), (28, 142), (46, 126), (68, 130)),
      ((68, 130), (92, 144), (92, 144), (116, 130)),
      ((116, 130), (138, 126), (156, 142), (158, 184)),
      ((158, 184), (26, 184), (26, 184), (26, 184)),
  ])
  _painted_poly(c, shoulders, (186, 58, 36), (82, 20, 18), 126, 184, rim_col=(255, 168, 56))

  face = _chain([
      ((54, 58), (48, 86), (58, 116), (76, 130)),
      ((76, 130), (86, 138), (98, 138), (108, 130)),
      ((108, 130), (126, 116), (136, 86), (130, 58)),
      ((130, 58), (110, 42), (74, 42), (54, 58)),
  ])
  _painted_poly(c, face, (206, 72, 42), (112, 26, 22), 42, 138, spot=(92, 82, 28, (248, 132, 68), 120), rim_col=(255, 186, 72), outline=(44, 14, 14, 185))

  # Sculpted beast brow ridges & nasal bridge planes
  _painted_poly(c, [_pt(86, 74), _pt(98, 74), _pt(102, 102), _pt(82, 102)], (232, 98, 54), (146, 42, 28), 74, 102, edge_blur=1.8)

  for sx in (-1, 1):
    horn = _chain([
        ((cx + sx * 22, 54), (cx + sx * 46, 26), (cx + sx * 74, 24), (cx + sx * 78, 56)),
        ((cx + sx * 78, 56), (cx + sx * 68, 40), (cx + sx * 46, 44), (cx + sx * 32, 66)),
        ((cx + sx * 32, 66), (cx + sx * 26, 60), (cx + sx * 24, 56), (cx + sx * 22, 54)),
    ])
    _painted_poly(c, horn, (84, 72, 82), (26, 20, 26), 24, 66, rim_col=(244, 148, 72), edge_blur=1.0)

  d = ImageDraw.Draw(c)
  for sx in (-1, 1):
    ex = cx + sx * 17.0
    d.line([_pt(ex - sx * 10, 70), _pt(ex + sx * 10, 79)], fill=(38, 12, 12, 235), width=max(2, int(2.0 * S)))
    d.polygon([_pt(ex - sx * 9, 75), _pt(ex + sx * 8, 82), _pt(ex - sx * 5, 86)], fill=(255, 228, 76, 255))
    d.ellipse([(ex - 1.5) * S, 78 * S, (ex + 1.5) * S, 84 * S], fill=(255, 112, 20, 255))
  d.polygon([_pt(70, 109), _pt(92, 104), _pt(114, 109), _pt(105, 126), _pt(79, 126)], fill=(40, 12, 12, 255))
  for fx, fh in ((75, 119), (83, 122), (101, 122), (109, 119)):
    d.polygon([_pt(fx - 2.3, 108), _pt(fx + 2.3, 108), _pt(fx, fh)], fill=(252, 244, 226, 255))
  return _frame(c)


PORTRAIT_RENDERERS = {
    "squall": render_squall_portrait,
    "quistis": render_quistis_portrait,
    "zell": render_zell_portrait,
    "selphie": render_selphie_portrait,
    "cadet_m": lambda: render_cadet_portrait(False),
    "cadet_f": lambda: render_cadet_portrait(True),
    "ifrit": render_ifrit_portrait,
}
