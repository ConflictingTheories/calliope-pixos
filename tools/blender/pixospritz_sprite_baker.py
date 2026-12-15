"""
PixoSpritz - Headless / In-Blender 3D-to-2.5HD Sprite Sheet Baker
=================================================================
Upgraded from `RPG Maker Character-Pixeled.blend` & `spritesheet.blender.py`.

Loads any rigged/animated 3D character or prop in Blender, configures an
orthographic 2.5HD camera + transparent film + optional pixelation/outline
compositor, renders N evenly-spaced frames per action across 4 or 8 directions
at any target resolution (32x32, 64x64, 64x96, 96x128, 128x128, 256x256, ...),
stitches all frames into a single RGBA PNG sprite sheet, and writes a ready-to-
import PixoSpritz v2 `sprites/<name>.json` definition.

Usage (headless CLI):
  blender -b character.blend --python tools/blender/pixospritz_sprite_baker.py -- \
    --name hero --size 96x128 --dirs 8 --frames 4 --actions Idle,Walk,Attack \
    --pitch 25 --pixelate --outline --out ./baked_sprites

Usage (inside Blender Scripting tab):
  Adjust DEFAULT_CONFIG below and click "Run Script".
"""

import argparse
import json
import math
import os
import shutil
import sys

try:
    import bpy
except ImportError:
    bpy = None

try:
    from PIL import Image as PilImage
except ImportError:
    PilImage = None


DIRECTIONS_4 = [
    ("S", 0),
    ("W", 90),
    ("E", 270),
    ("N", 180),
]

DIRECTIONS_8 = [
    ("S", 0),
    ("SW", 45),
    ("W", 90),
    ("NW", 135),
    ("N", 180),
    ("NE", 225),
    ("E", 270),
    ("SE", 315),
]

DEFAULT_CONFIG = {
    "name": "character",
    "width": 96,
    "height": 128,
    "dirs": 8,
    "frames": 4,
    "actions": [],
    "pitch": 25.0,
    "fps": 8,
    "pixelate": True,
    "outline": True,
    "posterize": 0,
    "out": "./pixospritz_baked",
    "object_name": "",
    "layers": [],
    "lock_bounds": False,
}


def parse_cli_args():
    cfg = dict(DEFAULT_CONFIG)
    if "--" not in sys.argv:
        return cfg
    raw = sys.argv[sys.argv.index("--") + 1 :]
    parser = argparse.ArgumentParser(description="PixoSpritz 3D Sprite Baker")
    parser.add_argument("--name", default=cfg["name"])
    parser.add_argument("--size", default=f"{cfg['width']}x{cfg['height']}")
    parser.add_argument("--dirs", type=int, choices=[4, 8], default=cfg["dirs"])
    parser.add_argument("--frames", type=int, default=cfg["frames"])
    parser.add_argument("--actions", default="")
    parser.add_argument("--pitch", type=float, default=cfg["pitch"])
    parser.add_argument("--fps", type=int, default=cfg["fps"])
    parser.add_argument("--pixelate", action="store_true", default=cfg["pixelate"])
    parser.add_argument("--no-pixelate", dest="pixelate", action="store_false")
    parser.add_argument("--outline", action="store_true", default=cfg["outline"])
    parser.add_argument("--no-outline", dest="outline", action="store_false")
    parser.add_argument("--posterize", type=int, default=cfg["posterize"])
    parser.add_argument("--out", default=cfg["out"])
    parser.add_argument("--object", dest="object_name", default="")
    parser.add_argument("--layers", default="")
    parser.add_argument("--lock-bounds", dest="lock_bounds", action="store_true", default=False)
    ns = parser.parse_args(raw)

    parts = ns.size.lower().split("x")
    cfg["width"] = max(16, int(parts[0]))
    cfg["height"] = max(16, int(parts[1] if len(parts) > 1 else parts[0]))
    cfg["name"] = ns.name
    cfg["dirs"] = ns.dirs
    cfg["frames"] = max(1, ns.frames)
    cfg["actions"] = [a.strip() for a in ns.actions.split(",") if a.strip()]
    cfg["pitch"] = ns.pitch
    cfg["fps"] = max(1, ns.fps)
    cfg["pixelate"] = ns.pixelate
    cfg["outline"] = ns.outline
    cfg["posterize"] = max(0, ns.posterize)
    cfg["out"] = os.path.abspath(os.path.expanduser(ns.out))
    cfg["object_name"] = ns.object_name
    cfg["lock_bounds"] = ns.lock_bounds
    layers = []
    for entry in [s.strip() for s in ns.layers.split(",") if s.strip()]:
        if ":" in entry:
            obj_name, slot = entry.split(":", 1)
        else:
            obj_name, slot = entry, "outfit"
        layers.append((obj_name.strip(), slot.strip()))
    cfg["layers"] = layers
    return cfg


def setup_compositor(scene, pixelate=True, posterize=0):
    scene.use_nodes = True
    tree = scene.node_tree
    tree.nodes.clear()

    rl = tree.nodes.new("CompositorNodeRLayers")
    comp = tree.nodes.new("CompositorNodeComposite")
    last = rl

    if pixelate:
        # Sharp nearest-like crisp pixelation via small filter width on scene
        scene.render.filter_size = 0.01

    if posterize and posterize > 1:
        post = tree.nodes.new("CompositorNodePosterize")
        post.inputs["Steps"].default_value = float(posterize)
        tree.links.new(last.outputs["Image"], post.inputs["Image"])
        last = post

    tree.links.new(last.outputs["Image"], comp.inputs["Image"])


def apply_alpha_outline_pil(img, outline_rgba=(20, 22, 34, 255)):
    w, h = img.size
    src = img.load()
    out = img.copy()
    dst = out.load()
    for y in range(h):
        for x in range(w):
            r, g, b, a = src[x, y]
            if a >= 140:
                dst[x, y] = (r, g, b, 255)
            else:
                dst[x, y] = (0, 0, 0, 0)
    # 4-connected dark ink outline around solid pixels
    clean = out.load()
    result = out.copy()
    rdst = result.load()
    for y in range(h):
        for x in range(w):
            if clean[x, y][3] > 0:
                continue
            for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                if 0 <= nx < w and 0 <= ny < h and clean[nx, ny][3] > 0:
                    rdst[x, y] = outline_rgba
                    break
    return result


def stitch_sheet_blender(frame_paths, cols, rows, cell_w, cell_h, out_png, add_outline=True):
    sheet_w = cols * cell_w
    sheet_h = rows * cell_h

    if PilImage is not None:
        sheet = PilImage.new("RGBA", (sheet_w, sheet_h), (0, 0, 0, 0))
        for idx, fpath in enumerate(frame_paths):
            col = idx % cols
            row = idx // cols
            with PilImage.open(fpath).convert("RGBA") as im:
                if im.size != (cell_w, cell_h):
                    im = im.resize((cell_w, cell_h), PilImage.NEAREST)
                if add_outline:
                    im = apply_alpha_outline_pil(im)
                sheet.paste(im, (col * cell_w, row * cell_h))
        sheet.save(out_png, "PNG")
        return

    # Pure-Blender fallback (zero Pillow dependency)
    sheet_img = bpy.data.images.new(
        name="PixoSpritzSheet", width=sheet_w, height=sheet_h, alpha=True
    )
    pixels = [0.0] * (sheet_w * sheet_h * 4)
    for idx, fpath in enumerate(frame_paths):
        col = idx % cols
        row = idx // cols
        im = bpy.data.images.load(fpath, check_existing=False)
        src = list(im.pixels)
        for py in range(cell_h):
            # Blender images are bottom-up; map top row 0 to top of PNG
            dst_y = (rows - 1 - row) * cell_h + py
            for px in range(cell_w):
                dst_x = col * cell_w + px
                si = (py * cell_w + px) * 4
                di = (dst_y * sheet_w + dst_x) * 4
                pixels[di : di + 4] = src[si : si + 4]
        bpy.data.images.remove(im)
    sheet_img.pixels[:] = pixels
    sheet_img.filepath_raw = out_png
    sheet_img.file_format = "PNG"
    sheet_img.save()
    bpy.data.images.remove(sheet_img)


def build_pixospritz_json(cfg, action_names, dirs_list, layer_slot=None, sheet_name=None):
    cell_w = cfg["width"]
    cell_h = cfg["height"]
    frames_per_clip = cfg["frames"]
    total_cols = frames_per_clip * max(1, len(action_names))
    total_rows = len(dirs_list)
    out_name = sheet_name or cfg["name"]

    directions_map = {}
    frames_map = {}
    animations = {}

    for row_idx, (dir_name, _angle) in enumerate(dirs_list):
        row_coords = [
            [col * cell_w, row_idx * cell_h] for col in range(total_cols)
        ]
        directions_map[dir_name] = row_coords
        frames_map[dir_name] = row_coords

    # Ensure cardinal/diagonal aliases exist for 4-dir sheets
    if len(dirs_list) == 4:
        frames_map["SE"] = frames_map["S"]
        frames_map["SW"] = frames_map["S"]
        frames_map["NE"] = frames_map["N"]
        frames_map["NW"] = frames_map["N"]

    for clip_idx, raw_name in enumerate(action_names):
        anim_key = raw_name.lower().replace(" ", "_")
        start = clip_idx * frames_per_clip
        animations[anim_key] = {
            "frames": list(range(start, start + frames_per_clip)),
            "speed": cfg["fps"],
            "loop": anim_key not in ("attack", "skill", "hit", "death", "defeat"),
        }

    world_h = round(max(1.2, min(2.0, cell_h / 80.0)), 2)
    world_w = round(world_h * (cell_w / float(cell_h)), 2)
    src_path = (
        f"sprites/overlays/{layer_slot}/{out_name}.png"
        if layer_slot and layer_slot != "body"
        else f"sprites/{out_name}.png"
    )

    doc = {
        "type": "sprite" if (layer_slot and layer_slot != "body") else "npc",
        "src": src_path,
        "sheetSize": [total_cols * cell_w, total_rows * cell_h],
        "tileSize": [cell_w, cell_h],
        "worldSize": [world_w, world_h],
        "defaultAnimation": next(iter(animations.keys()), "idle"),
        "billboard": True,
        "anchor": [0.5, 0.92],
        "hotspotOffset": [0.5, 0.5, 0],
        "drawOffset": {
            dir_name: [-0.1, -0.1, 0] for dir_name, _angle in dirs_list
        },
        "rigProfile": {
            "id": f"rig_{cell_w}x{cell_h}_{len(dirs_list)}dir",
            "cellSize": [cell_w, cell_h],
            "directions": len(dirs_list),
            "actions": [a.lower().replace(" ", "_") for a in action_names],
            "framesPerClip": frames_per_clip,
            "anchor": [0.5, 0.92],
            "cameraPitch": cfg["pitch"],
        },
        "directions": directions_map,
        "frames": frames_map,
        "animations": animations,
    }
    if layer_slot:
        doc["layerSlot"] = layer_slot
    return doc


def setup_ortho_camera(scene, target, pitch_deg, aspect_ratio):
    cam = scene.camera
    if cam is None or cam.type != "CAMERA":
        cam_data = bpy.data.cameras.new(name="PixoSpritzOrthoCam")
        cam = bpy.data.objects.new("PixoSpritzOrthoCam", cam_data)
        scene.collection.objects.link(cam)
        scene.camera = cam

    cam.data.type = "ORTHO"
    try:
        from mathutils import Vector
        bbox = [target.matrix_world @ Vector(corner) for corner in target.bound_box]
        min_v = Vector((min(v.x for v in bbox), min(v.y for v in bbox), min(v.z for v in bbox)))
        max_v = Vector((max(v.x for v in bbox), max(v.y for v in bbox), max(v.z for v in bbox)))
        center = (min_v + max_v) * 0.5
        span_x = max(0.5, max_v.x - min_v.x)
        span_y = max(0.5, max_v.y - min_v.y)
        span_z = max(0.5, max_v.z - min_v.z)
    except Exception:
        center = tuple(target.location)
        span_x = span_y = span_z = 2.0

    cx, cy, cz = center[0], center[1], center[2]
    cam.data.ortho_scale = max(span_z, max(span_x, span_y) * aspect_ratio) * 1.25
    pitch_rad = math.radians(max(0.0, min(85.0, float(pitch_deg))))
    dist = max(4.0, max(span_x, span_y, span_z) * 3.0)
    cam.location = (
        cx,
        cy - dist * math.cos(pitch_rad),
        cz + dist * math.sin(pitch_rad),
    )
    cam.rotation_euler = (math.radians(90.0 - float(pitch_deg)), 0.0, 0.0)
    return cam


def bake_in_blender(cfg):
    if bpy is None:
        raise RuntimeError("This script must be executed inside Blender (`blender -b ... --python`).")

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items else "BLENDER_EEVEE"
    scene.render.resolution_x = cfg["width"]
    scene.render.resolution_y = cfg["height"]
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"

    setup_compositor(scene, pixelate=cfg["pixelate"], posterize=cfg["posterize"])

    # Pick target armature or mesh object
    target = None
    if cfg["object_name"] and cfg["object_name"] in bpy.data.objects:
        target = bpy.data.objects[cfg["object_name"]]
    elif bpy.context.selected_objects:
        target = bpy.context.selected_objects[0]
    else:
        for obj in bpy.data.objects:
            if obj.type in ("ARMATURE", "MESH"):
                target = obj
                break
    if target is None:
        raise RuntimeError("No armature or mesh object found to bake.")

    setup_ortho_camera(scene, target, cfg["pitch"], cfg["width"] / float(cfg["height"]))

    # Apply orthographic camera pitch (--pitch) and optional locked bounding box (--lock-bounds)
    cam = scene.camera
    if cam is not None:
        pitch_rad = math.radians(max(0.0, min(89.0, float(cfg["pitch"]))))
        bbox_corners = [target.matrix_world @ mathutils.Vector(c) for c in target.bound_box] if "mathutils" in globals() else []
        if not bbox_corners:
            try:
                import mathutils as _mu
                bbox_corners = [target.matrix_world @ _mu.Vector(c) for c in target.bound_box]
            except Exception:
                bbox_corners = []
        if bbox_corners:
            xs = [v.x for v in bbox_corners]
            ys = [v.y for v in bbox_corners]
            zs = [v.z for v in bbox_corners]
            cx = (min(xs) + max(xs)) * 0.5
            cy = (min(ys) + max(ys)) * 0.5
            cz = (min(zs) + max(zs)) * 0.5
            span = max(max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs), 1.0)
            dist = span * 3.0
            cam.location = (cx, cy - dist * math.cos(pitch_rad), cz + dist * math.sin(pitch_rad))
            cam.rotation_euler = (math.radians(90.0) - pitch_rad, 0.0, 0.0)
            if cfg["lock_bounds"] and cam.data is not None:
                cam.data.type = "ORTHO"
                cam.data.ortho_scale = span * 1.25

    # Resolve actions to bake
    if cfg["actions"]:
        actions = [bpy.data.actions[a] for a in cfg["actions"] if a in bpy.data.actions]
    else:
        actions = list(bpy.data.actions)

    action_names = [a.name for a in actions] if actions else ["idle"]
    dirs_list = DIRECTIONS_8 if cfg["dirs"] == 8 else DIRECTIONS_4
    frames_per_clip = cfg["frames"]

    os.makedirs(os.path.join(cfg["out"], "textures", "sprites"), exist_ok=True)
    os.makedirs(os.path.join(cfg["out"], "sprites"), exist_ok=True)
    tmp_dir = os.path.join(cfg["out"], "_frames_tmp")
    os.makedirs(tmp_dir, exist_ok=True)

    def render_pass(sheet_name, layer_slot=None, only_object=None):
        mesh_objs = [o for o in bpy.data.objects if o.type == "MESH"]
        prev_vis = {o.name: o.hide_render for o in mesh_objs}
        if only_object is not None:
            for o in mesh_objs:
                o.hide_render = o.name != only_object

        orig_rot_z = target.rotation_euler[2]
        frame_paths = []
        try:
            for row_idx, (dir_name, angle_deg) in enumerate(dirs_list):
                target.rotation_euler[2] = orig_rot_z + math.radians(angle_deg)
                for clip_idx, clip_name in enumerate(action_names):
                    if actions:
                        act = actions[clip_idx]
                        if target.animation_data is None:
                            target.animation_data_create()
                        target.animation_data.action = act
                        f_start = int(act.frame_range[0])
                        f_end = max(f_start, int(act.frame_range[1]))
                    else:
                        f_start = scene.frame_start
                        f_end = scene.frame_end

                    for k in range(frames_per_clip):
                        t = k / float(max(1, frames_per_clip - 1)) if frames_per_clip > 1 else 0.0
                        frame_num = int(round(f_start + t * (f_end - f_start)))
                        scene.frame_set(frame_num)
                        out_frame = os.path.join(
                            tmp_dir,
                            f"{sheet_name}_r{row_idx:02d}_{dir_name}_c{clip_idx:02d}_f{k:02d}.png",
                        )
                        scene.render.filepath = out_frame
                        bpy.ops.render.render(write_still=True)
                        frame_paths.append(out_frame)
        finally:
            target.rotation_euler[2] = orig_rot_z
            for o in mesh_objs:
                o.hide_render = prev_vis[o.name]

        total_cols = frames_per_clip * len(action_names)
        total_rows = len(dirs_list)
        if layer_slot and layer_slot != "body":
            png_dir = os.path.join(cfg["out"], "textures", "sprites", "overlays", layer_slot)
            json_dir = os.path.join(cfg["out"], "sprites", "overlays", layer_slot)
        else:
            png_dir = os.path.join(cfg["out"], "textures", "sprites")
            json_dir = os.path.join(cfg["out"], "sprites")
        os.makedirs(png_dir, exist_ok=True)
        os.makedirs(json_dir, exist_ok=True)

        sheet_png = os.path.join(png_dir, f"{sheet_name}.png")
        stitch_sheet_blender(
            frame_paths,
            cols=total_cols,
            rows=total_rows,
            cell_w=cfg["width"],
            cell_h=cfg["height"],
            out_png=sheet_png,
            add_outline=cfg["outline"],
        )

        sprite_json = build_pixospritz_json(
            cfg, action_names, dirs_list, layer_slot=layer_slot, sheet_name=sheet_name
        )
        json_path = os.path.join(json_dir, f"{sheet_name}.json")
        with open(json_path, "w", encoding="utf-8") as fh:
            json.dump(sprite_json, fh, indent=2)
            fh.write("\n")
        print(f"[PixoSpritz] Baked sprite sheet -> {sheet_png}")
        print(f"[PixoSpritz] Wrote sprite definition -> {json_path}")

    try:
        if cfg.get("layers"):
            for obj_name, slot in cfg["layers"]:
                layer_name = f"{cfg['name']}_{slot}" if slot != "body" else cfg["name"]
                render_pass(layer_name, layer_slot=slot, only_object=obj_name)
        else:
            render_pass(cfg["name"])
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    bake_in_blender(parse_cli_args())
