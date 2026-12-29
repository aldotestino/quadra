# /// script
# requires-python = ">=3.12"
# dependencies = ["pillow==12.0.0"]
# ///
"""Makes Windows' icon from the Mac's. Run it after `icon.swift`:

    uv run assets/ico.py

macOS icons have an empty margin around them, and Windows' don't."""

from pathlib import Path

from PIL import Image

SIZES = [16, 20, 24, 32, 40, 48, 64, 256]

assets = Path(__file__).parent
icon = Image.open(assets / "icon.png").convert("RGBA")
# Without the shadow, which is faint.
left, top, right, bottom = icon.getchannel("A").point(lambda alpha: 255 if alpha > 200 else 0).getbbox()
side = max(right - left, bottom - top)
x, y = (left + right - side) // 2, (top + bottom - side) // 2
icon.crop((x, y, x + side, y + side)).save(assets / "icon.ico", sizes=[(size, size) for size in SIZES])
