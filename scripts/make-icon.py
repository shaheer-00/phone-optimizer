#!/usr/bin/env python3
"""Build the app icon from a source image.

The source is a 1254px squircle PNG with a jagged, semi-transparent fringe
around the shape (scan/render artefacts). Dropping it straight into
electron-builder leaves specks on a dark taskbar, so this:

  1. thresholds the alpha channel and opens/closes it to delete the specks,
  2. keeps only the solid squircle as the alpha mask, feathered 1px,
  3. crops to the squircle and re-pads with even margins,
  4. resizes to 1024x1024 with Lanczos.

Usage: python scripts/make-icon.py <source.png> <out-dir>
Writes <out-dir>/icon.png (electron-builder turns this into the .ico) and
<out-dir>/icon-256.png.

Requires Pillow.
"""
import sys
from pathlib import Path

from PIL import Image, ImageFilter

CANVAS = 1024
MARGIN = 0.030  # fraction of the canvas left empty on each side


def clean_mask(alpha: Image.Image) -> Image.Image:
    """Solid squircle mask with the speckled fringe removed."""
    # Binary: anything meaningfully opaque belongs to the icon.
    mask = alpha.point(lambda v: 255 if v > 96 else 0)
    # Opening (erode then dilate) deletes specks smaller than the kernel...
    mask = mask.filter(ImageFilter.MinFilter(5))
    mask = mask.filter(ImageFilter.MaxFilter(5))
    # ...closing fills pinholes left inside the squircle.
    mask = mask.filter(ImageFilter.MaxFilter(9))
    mask = mask.filter(ImageFilter.MinFilter(9))
    return mask


def main() -> int:
    if len(sys.argv) != 3:
        print(__doc__)
        return 2
    src, out_dir = Path(sys.argv[1]), Path(sys.argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)

    im = Image.open(src).convert("RGBA")
    alpha = im.getchannel("A")
    mask = clean_mask(alpha)

    bbox = mask.getbbox()
    if bbox is None:
        print("error: nothing opaque found in the source image", file=sys.stderr)
        return 1
    print(f"source {im.size[0]}x{im.size[1]} -> squircle bbox {bbox}")

    # Crop to the squircle, then paint the cleaned mask as the alpha.
    cropped = im.crop(bbox)
    cropped.putalpha(mask.crop(bbox))

    side = max(cropped.size)
    inner = int(CANVAS * (1 - 2 * MARGIN))
    # Scale so the squircle fits the inner box, centred on a square canvas.
    scaled = cropped.resize((inner, inner), Image.LANCZOS)

    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    offset = ((CANVAS - inner) // 2, (CANVAS - inner) // 2)
    canvas.alpha_composite(scaled, offset)

    # Feather the hard mask edge so it does not alias at small sizes.
    a = canvas.getchannel("A").filter(ImageFilter.GaussianBlur(0.6))
    canvas.putalpha(a)

    icon = out_dir / "icon.png"
    canvas.save(icon, "PNG", optimize=True)
    canvas.resize((256, 256), Image.LANCZOS).save(out_dir / "icon-256.png", "PNG", optimize=True)
    print(f"wrote {icon} ({CANVAS}x{CANVAS}) and {out_dir / 'icon-256.png'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
