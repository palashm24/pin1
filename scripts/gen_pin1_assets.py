"""Generates pin1 brand assets at high quality.

Design: Classic map pin (teardrop) with the digit '1' inside, rendered with
LiberationSans-Bold and heavy supersampling for clean anti-aliased edges.
"""
from PIL import Image, ImageDraw, ImageFont
from pathlib import Path

OUT = Path(__file__).parent.parent / "frontend" / "assets" / "images"
OUT.mkdir(parents=True, exist_ok=True)

PRIMARY = (22, 163, 74, 255)        # #16A34A
WHITE = (255, 255, 255, 255)
BG = (255, 255, 255, 255)
TRANSPARENT = (0, 0, 0, 0)

FONT_PATH = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"


def render_pin(size: int) -> Image.Image:
    """Render a single pin centered in a square canvas of `size` x `size`,
    transparent background. Pin occupies roughly the central 70% of the canvas.
    """
    SUPER = 4
    s = size * SUPER
    img = Image.new("RGBA", (s, s), TRANSPARENT)
    d = ImageDraw.Draw(img)

    cx = s // 2
    # Vertical layout: head centered slightly above the geometric middle so
    # the tail tip sits near the bottom margin.
    head_r = int(s * 0.30)
    head_cy = int(s * 0.40)

    # Tail tip — distance from head center based on head_r ratio 1.95x
    tip_y = head_cy + int(head_r * 2.05)
    tail_half = int(head_r * 0.72)
    tail_left = (cx - tail_half, head_cy + int(head_r * 0.55))
    tail_right = (cx + tail_half, head_cy + int(head_r * 0.55))
    tip = (cx, tip_y)

    # Draw filled tail triangle, then the round head on top — joined cleanly
    d.polygon([tail_left, tail_right, tip], fill=PRIMARY)
    d.ellipse(
        [cx - head_r, head_cy - head_r, cx + head_r, head_cy + head_r],
        fill=PRIMARY,
    )

    # Inner white disk
    inner_r = int(head_r * 0.62)
    d.ellipse(
        [cx - inner_r, head_cy - inner_r, cx + inner_r, head_cy + inner_r],
        fill=WHITE,
    )

    # Number "1" — use Liberation Sans Bold, sized to ~95% of inner disk diameter
    font_size = int(inner_r * 1.85)
    font = ImageFont.truetype(FONT_PATH, font_size)
    text = "1"
    # Bounding box of glyph for tight optical centering
    bbox = d.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    # Anchor at the top-left such that the glyph centers on (cx, head_cy)
    tx = cx - tw // 2 - bbox[0]
    ty = head_cy - th // 2 - bbox[1]
    # Tiny optical nudge: "1" reads slightly low when math-centered
    ty -= int(s * 0.005)
    d.text((tx, ty), text, font=font, fill=PRIMARY)

    return img.resize((size, size), Image.LANCZOS)


def composite(size: int, transparent_bg: bool, pin_ratio: float) -> Image.Image:
    """Place a pin onto a `size x size` canvas. pin_ratio is the pin's height
    as a fraction of the canvas (controls how much padding around the pin)."""
    bg = TRANSPARENT if transparent_bg else BG
    canvas = Image.new("RGBA", (size, size), bg)
    pin_size = int(size * pin_ratio)
    pin = render_pin(pin_size)
    px = (size - pin_size) // 2
    py = (size - pin_size) // 2
    canvas.alpha_composite(pin, (px, py))
    return canvas


def main():
    print("Generating pin1 assets in", OUT)

    # iOS / general app icon — 1024×1024 with opaque white bg
    composite(1024, transparent_bg=False, pin_ratio=0.72).save(OUT / "icon.png")
    print("  ✓ icon.png 1024×1024")

    # Android adaptive foreground — transparent, content in inner ~66% safe area
    composite(1024, transparent_bg=True, pin_ratio=0.52).save(OUT / "adaptive-icon.png")
    print("  ✓ adaptive-icon.png 1024×1024 (transparent)")

    # Splash icon — pin only on transparent bg (Expo overlays on configured color)
    composite(1024, transparent_bg=True, pin_ratio=0.80).save(OUT / "splash-icon.png")
    print("  ✓ splash-icon.png 1024×1024 (transparent)")

    # Favicon
    composite(256, transparent_bg=False, pin_ratio=0.76).save(OUT / "favicon.png")
    print("  ✓ favicon.png 256×256")


if __name__ == "__main__":
    main()
