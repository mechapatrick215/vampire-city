"""Turn the Midjourney source art into web-sized game art.

Reads art/source/*.png and writes public/art/*.webp:
  - buildings, ruins, the vampire: plain background removed, cropped, max 320px
  - map backgrounds: resized to 540px wide
  - captain portrait: resized to 256px, background kept
  - sprite and icon sheets: cut into one file per figure (villager_0.webp, icon_0.webp ...)
  - building villager sheets: vc_sprite_priests_sheet.png -> priest_0.webp, priest_1.webp ...

Run it again after adding or replacing art:  python3 scripts/process_art.py
Needs: pip install pillow numpy scipy
"""
import json
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

# Villager sheets that belong to a special building: sheet name -> (building, file prefix)
ROLE_SHEETS = {
    "vc_sprite_priests_sheet": ("temple", "priest"),
    "vc_sprite_fighters_sheet": ("trainingyard", "fighter"),
    "vc_sprite_watchmen_sheet": ("watchtower", "watchman"),
    "vc_sprite_scholars_sheet": ("library", "scholar"),
    "vc_sprite_herbalists_sheet": ("apothecary", "herbalist"),
}

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "art", "source")
OUT = os.path.join(ROOT, "public", "art")


def remove_background(im, tolerance=38, keep_ratio=0.03):
    """Make the plain backdrop transparent: pixels close to the border colour that touch the edge."""
    rgb = np.asarray(im.convert("RGB")).astype(np.int32)
    h, w, _ = rgb.shape
    border = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]])
    bg = np.median(border, axis=0)
    dist = np.sqrt(((rgb - bg) ** 2).sum(axis=2))
    near = dist < tolerance
    labels, _ = ndimage.label(near)
    edge_labels = set(np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))) - {0}
    background = np.isin(labels, list(edge_labels))
    # soften: grow the foreground by a pixel so we don't eat outlines, then keep the alpha hard (pixel art)
    fg = ~background
    fg = ndimage.binary_opening(fg, iterations=2)
    fg = ndimage.binary_fill_holes(fg)
    # drop small stray specks (signatures, noise) that are separate from the main picture
    labels, n = ndimage.label(fg)
    if n > 1:
        sizes = ndimage.sum(fg, labels, range(1, n + 1))
        keep = [i + 1 for i, s in enumerate(sizes) if s >= sizes.max() * keep_ratio]
        fg = np.isin(labels, keep)
    alpha = (fg * 255).astype(np.uint8)
    out = np.dstack([rgb.astype(np.uint8), alpha])
    return Image.fromarray(out, "RGBA")


def crop_to_content(im, pad=4):
    bbox = im.getbbox()
    if not bbox:
        return im
    l, t, r, b = bbox
    return im.crop((max(0, l - pad), max(0, t - pad), min(im.width, r + pad), min(im.height, b + pad)))


def fit(im, max_side):
    scale = max_side / max(im.size)
    if scale >= 1:
        return im
    return im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)


def save(im, name):
    path = os.path.join(OUT, name + ".webp")
    im.save(path, "WEBP", quality=90, method=6)
    return path


def split_sheet(im, min_area_ratio=0.15):
    """Cut a sheet into separate figures, ordered top-to-bottom then left-to-right."""
    cut = remove_background(im, keep_ratio=0)
    alpha = np.asarray(cut)[:, :, 3] > 0
    # join nearby fragments (e.g. a held tool) into one figure
    joined = ndimage.binary_dilation(alpha, iterations=12)
    labels, n = ndimage.label(joined)
    boxes = ndimage.find_objects(labels)
    areas = [((s[0].stop - s[0].start) * (s[1].stop - s[1].start), s) for s in boxes]
    biggest = max(a for a, _ in areas)
    figs = [s for a, s in areas if a >= biggest * min_area_ratio]
    row_h = im.height / 2
    figs.sort(key=lambda s: (int(((s[0].start + s[0].stop) / 2) // row_h), s[1].start))
    out = []
    for s in figs:
        box = (s[1].start, s[0].start, s[1].stop, s[0].stop)
        out.append(crop_to_content(cut.crop(box), pad=2))
    return out


def make_icons(im):
    """Home-screen icons and favicon from the app logo."""
    icons = os.path.join(ROOT, "public", "icons")
    os.makedirs(icons, exist_ok=True)
    rgb = im.convert("RGB")
    for size, name in [(512, "icon-512.png"), (192, "icon-192.png"), (180, "apple-touch-icon.png"), (32, "favicon-32.png")]:
        rgb.resize((size, size), Image.LANCZOS).save(os.path.join(icons, name), optimize=True)


def main():
    os.makedirs(OUT, exist_ok=True)
    manifest = {"files": [], "villagers": 0, "icons": 0, "roles": {}}
    for fname in sorted(os.listdir(SRC)):
        if not fname.endswith(".png"):
            continue
        name = fname[:-4]
        im = Image.open(os.path.join(SRC, fname))
        if name == "vc_app_logo":
            make_icons(im)
            print("ok", name)
            continue
        if name.startswith("vc_map_"):
            out = fit(im.convert("RGB"), 540)
            save(out, name)
        elif name == "vc_npc_captain_portrait":
            save(fit(im.convert("RGB"), 256), name)
        elif name == "vc_sprite_villagers_sheet":
            figs = split_sheet(im)
            for i, f in enumerate(figs):
                save(fit(f, 96), f"villager_{i}")
            manifest["villagers"] = len(figs)
        elif name in ROLE_SHEETS:
            kind, prefix = ROLE_SHEETS[name]
            figs = split_sheet(im)
            for i, f in enumerate(figs):
                save(fit(f, 96), f"{prefix}_{i}")
            manifest["roles"][kind] = len(figs)
        elif name.startswith("vc_sprite_"):
            print("skipped", name, "- not a sheet this script knows; check the file name")
            continue
        elif name == "vc_icon_ui_sheet":
            figs = split_sheet(im)
            for i, f in enumerate(figs):
                save(fit(f, 96), f"icon_{i}")
            manifest["icons"] = len(figs)
        else:
            out = fit(crop_to_content(remove_background(im)), 320)
            save(out, name)
        manifest["files"].append(name)
        print("ok", name)
    with open(os.path.join(ROOT, "src", "art-manifest.json"), "w") as fh:
        json.dump(manifest, fh, indent=2)
        fh.write("\n")


if __name__ == "__main__":
    sys.exit(main())
