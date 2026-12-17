"""Turn the Midjourney source art into web-sized game art.

Reads art/source/*.png and writes public/art/*.webp:
  - buildings, ruins, the vampire: plain background removed, cropped, max 320px
  - map backgrounds and cutscenes (vc_cut_*): resized to 540px wide, background kept
  - questgiver portraits (vc_npc_<who>_portrait.png): resized to 256px, background kept
  - sprite and icon sheets: cut into one file per figure (man_0.webp, woman_0.webp, icon_0.webp ...)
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

# Ordinary villager sheets: sheet name -> (file prefix, manifest count) for man_0.webp, woman_0.webp ...
VILLAGER_SHEETS = {
    "vc_sprite_villagers2_sheet": ("man", "men"),
    "vc_sprite_femalevillagers_sheet": ("woman", "women"),
}

# Villager sheets that belong to a special building: sheet name -> (building, file prefix)
ROLE_SHEETS = {
    "vc_sprite_priests_sheet": ("temple", "priest"),
    "vc_sprite_fighters_sheet": ("trainingyard", "fighter"),
    "vc_sprite_watchmen_sheet": ("watchtower", "watchman"),
    "vc_sprite_scholars_sheet": ("library", "scholar"),
    "vc_sprite_herbalists_sheet": ("apothecary", "herbalist"),
    "vc_sprite_miners_sheet": ("mine", "miner"),
    "vc_sprite_prospectors_sheet": ("outpost", "prospector"),
    # Witches are not villagers, but their sheet is cut up the same way.
    "vc_sprite_witches_sheet": ("coven", "witch"),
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


def split_sheet(im, min_area_ratio=0.15, join=12, any_rows=False):
    """Cut a sheet into separate figures, ordered top-to-bottom then left-to-right.

    join: how far apart (in pixels) pieces can be and still count as one figure (e.g. a held tool).
    any_rows: find the rows from the figures themselves instead of assuming two.
    """
    cut = remove_background(im, keep_ratio=0)
    alpha = np.asarray(cut)[:, :, 3] > 0
    # join nearby fragments (e.g. a held tool) into one figure
    joined = ndimage.binary_dilation(alpha, iterations=join)
    labels, n = ndimage.label(joined)
    boxes = ndimage.find_objects(labels)
    areas = [((s[0].stop - s[0].start) * (s[1].stop - s[1].start), s) for s in boxes]
    biggest = max(a for a, _ in areas)
    figs = [s for a, s in areas if a >= biggest * min_area_ratio]
    if any_rows:
        figs.sort(key=lambda s: (s[0].start + s[0].stop) / 2)
        typical = np.median([s[0].stop - s[0].start for s in figs])
        rows, last = [], None
        for s in figs:
            mid = (s[0].start + s[0].stop) / 2
            if last is None or mid - last > typical / 2:
                rows.append([])
            rows[-1].append(s)
            last = mid
        figs = [s for row in rows for s in sorted(row, key=lambda s: s[1].start)]
    else:
        row_h = im.height / 2
        figs.sort(key=lambda s: (int(((s[0].start + s[0].stop) / 2) // row_h), s[1].start))
    out = []
    for s in figs:
        box = (s[1].start, s[0].start, s[1].stop, s[0].stop)
        out.append(crop_to_content(cut.crop(box), pad=2))
    return out


def split_row(im, expected=4):
    """Cut a one-row sheet of figures, even where neighbours touch (a shield, a robe hem).

    Figures that stand apart are found as separate shapes. If there are fewer than `expected`,
    some are touching, so the row is cut at the emptiest columns between them instead.
    """
    cut = remove_background(im, keep_ratio=0)
    alpha = np.asarray(cut)[:, :, 3] > 0
    labels, n = ndimage.label(ndimage.binary_dilation(alpha, iterations=2))
    sizes = ndimage.sum(alpha, labels, range(1, n + 1)) if n else []
    big = [i + 1 for i, sz in enumerate(sizes) if sz >= max(sizes) * 0.15]
    if len(big) >= expected:
        boxes = sorted((ndimage.find_objects((labels == i).astype(int))[0] for i in big), key=lambda b: b[1].start)
        return [crop_to_content(cut.crop((b[1].start, b[0].start, b[1].stop, b[0].stop)), pad=2) for b in boxes]
    cols = ndimage.uniform_filter1d(alpha.sum(axis=0).astype(float), 9)
    xs = np.nonzero(cols > 0)[0]
    left, right = xs[0], xs[-1]
    step = (right - left) / expected
    cuts = [left]
    for k in range(1, expected):
        lo, hi = int(left + step * (k - 0.4)), int(left + step * (k + 0.4))
        cuts.append(lo + int(np.argmin(cols[lo:hi])))
    cuts.append(right + 1)
    out = []
    for a, b in zip(cuts, cuts[1:]):
        piece = cut.crop((a, 0, b, im.height))
        # drop slivers of the neighbouring figures that crossed the cut
        pa = np.asarray(piece)[:, :, 3] > 0
        lab, m = ndimage.label(pa)
        if m > 1:
            sz = ndimage.sum(pa, lab, range(1, m + 1))
            keep = np.isin(lab, [i + 1 for i, v in enumerate(sz) if v >= sz.max() * 0.15])
            arr = np.asarray(piece).copy()
            arr[:, :, 3] = np.where(keep, arr[:, :, 3], 0)
            piece = Image.fromarray(arr, "RGBA")
        out.append(crop_to_content(piece, pad=2))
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
    manifest = {"files": [], "men": 0, "women": 0, "icons": 0, "roles": {}}
    for fname in sorted(os.listdir(SRC)):
        if not fname.endswith(".png"):
            continue
        name = fname[:-4]
        im = Image.open(os.path.join(SRC, fname))
        if name == "vc_app_logo":
            make_icons(im)
            print("ok", name)
            continue
        if name.startswith("vc_map_") or name.startswith("vc_cut_"):
            # maps and full-screen cutscenes keep their background
            out = fit(im.convert("RGB"), 540)
            save(out, name)
        elif name.startswith("vc_npc_") and name.endswith("_portrait"):
            # questgiver portraits (captain, mayor, priest ...): resized, background kept
            save(fit(im.convert("RGB"), 256), name)
        elif name in VILLAGER_SHEETS:
            # Ordinary villagers: one sheet of men, one of women. Figures stand close, so join less.
            prefix, key = VILLAGER_SHEETS[name]
            figs = split_sheet(im, join=4, any_rows=True)
            for i, f in enumerate(figs):
                save(fit(f, 96), f"{prefix}_{i}")
            manifest[key] = len(figs)
        elif name in ROLE_SHEETS:
            kind, prefix = ROLE_SHEETS[name]
            figs = split_row(im)
            for i, f in enumerate(figs):
                save(fit(f, 96), f"{prefix}_{i}")
            manifest["roles"][kind] = len(figs)
        elif name == "vc_prop_tombstones_sheet":
            # The Town Hall's graveyard: one row of stones, cut into vc_prop_tombstone_0, _1 ...
            for i, f in enumerate(split_row(im)):
                save(fit(f, 96), f"vc_prop_tombstone_{i}")
                manifest["files"].append(f"vc_prop_tombstone_{i}")
            print("ok", name)
            continue
        elif name.startswith("vc_tile_"):
            # repeating ground tiles (the graveyard's plots): resized, background kept
            save(fit(im.convert("RGB"), 512), name)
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
