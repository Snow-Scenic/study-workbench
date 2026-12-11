"""Regenerate the Windows icon. Run with Pillow installed: python scripts/build_app_icon.py."""

from pathlib import Path

from PIL import Image, ImageDraw


SIZE = 256
SCALE = 4
EDGE = SIZE * SCALE
BLUE_TOP = (50, 125, 244)
BLUE_BOTTOM = (19, 70, 192)
ICON_SIZES = [(size, size) for size in (16, 20, 24, 32, 40, 48, 64, 128, 256)]


def curve(start, control_a, control_b, end):
    points = []
    for index in range(17):
        t = index / 16
        u = 1 - t
        points.append(tuple(
            u**3 * a + 3 * u**2 * t * b + 3 * u * t**2 * c + t**3 * d
            for a, b, c, d in zip(start, control_a, control_b, end)
        ))
    return points


def build_icon():
    background = Image.new("RGBA", (EDGE, EDGE))
    shading = ImageDraw.Draw(background)
    for y in range(EDGE):
        progress = max(0, min(1, (y / SCALE - 9) / 238))
        color = tuple(round(a + (b - a) * progress) for a, b in zip(BLUE_TOP, BLUE_BOTTOM))
        shading.line((0, y, EDGE, y), fill=(*color, 255))

    mask = Image.new("L", (EDGE, EDGE))
    ImageDraw.Draw(mask).rounded_rectangle(
        (9 * SCALE, 9 * SCALE, 247 * SCALE, 247 * SCALE), radius=55 * SCALE, fill=255
    )
    background.putalpha(mask)

    # Two pages and a clear center crease stay legible in the 16px Explorer icon.
    left_page = [
        *curve((52, 79), (71, 72), (99, 75), (122, 91)),
        (122, 180),
        *curve((122, 180), (99, 166), (73, 163), (52, 170)),
        *curve((52, 170), (47, 172), (43, 168), (43, 163)),
        (43, 89),
        *curve((43, 89), (43, 84), (46, 81), (52, 79)),
    ]
    draw = ImageDraw.Draw(background)
    draw.polygon([(round(x * SCALE), round(y * SCALE)) for x, y in left_page], fill="#FFFFFF")
    draw.polygon([(round((SIZE - x) * SCALE), round(y * SCALE)) for x, y in left_page], fill="#DDEBFF")
    return background.resize((SIZE, SIZE), Image.Resampling.LANCZOS)


if __name__ == "__main__":
    destination = Path(__file__).resolve().parents[1] / "favicon.ico"
    build_icon().save(destination, sizes=ICON_SIZES)
