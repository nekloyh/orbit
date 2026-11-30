#!/usr/bin/env python3
"""Vẽ icon PNG của Orbit cho PWA/iOS bằng Pillow. Chạy: pnpm icons"""
import math
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "icons"
# Màu theo Master Design: nền Vàng, hình Mực, vệ tinh trắng viền Mực.
TOP = (255, 210, 63)  # Vàng #FFD23F
BOTTOM = (255, 210, 63)
INK = (23, 23, 43, 255)  # Mực #17172B
MOON = (255, 255, 255, 255)
TILT = 28  # độ, ngược chiều kim đồng hồ


def gradient(size: int) -> Image.Image:
    vertical = Image.linear_gradient("L").resize((size, size), Image.Resampling.BICUBIC)
    horizontal = vertical.transpose(Image.Transpose.ROTATE_90)
    mask = ImageChops.add(horizontal, vertical, scale=2.0)  # (x + y) / 2: chéo từ góc trên-trái
    return Image.composite(Image.new("RGB", (size, size), BOTTOM), Image.new("RGB", (size, size), TOP), mask)


def render(size: int, scale: float = 1.0) -> Image.Image:
    s = size * 4
    c = s / 2
    img = gradient(s).convert("RGBA")
    a, b = 0.40 * s * scale, 0.15 * s * scale
    stroke = max(2, int(0.045 * s * scale))

    def ring(front_only: bool) -> Image.Image:
        layer = Image.new("RGBA", (s, s), (0, 0, 0, 0))
        ImageDraw.Draw(layer).ellipse([c - a, c - b, c + a, c + b], outline=INK, width=stroke)
        if front_only:
            keep = Image.new("L", (s, s), 0)
            ImageDraw.Draw(keep).rectangle([0, c, s, s], fill=255)
            layer.putalpha(ImageChops.multiply(layer.getchannel("A"), keep))
        return layer.rotate(TILT, resample=Image.Resampling.BICUBIC, center=(c, c))

    img.alpha_composite(ring(front_only=False))
    r = 0.19 * s * scale
    ImageDraw.Draw(img).ellipse([c - r, c - r, c + r, c + r], fill=INK)
    img.alpha_composite(ring(front_only=True))

    t, th = math.radians(35), math.radians(TILT)
    dx, dy = a * math.cos(t), b * math.sin(t)
    mx, my = c + dx * math.cos(th) + dy * math.sin(th), c - dx * math.sin(th) + dy * math.cos(th)
    mr = 0.06 * s * scale
    ImageDraw.Draw(img).ellipse([mx - mr, my - mr, mx + mr, my + mr], fill=MOON, outline=INK, width=max(2, stroke // 2))
    return img.resize((size, size), Image.Resampling.LANCZOS).convert("RGB")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    render(192).save(OUT / "icon-192.png")
    render(512).save(OUT / "icon-512.png")
    render(512, scale=0.72).save(OUT / "icon-maskable-512.png")
    render(180).save(OUT / "apple-touch-icon.png")
    print("Đã tạo icon trong", OUT)


if __name__ == "__main__":
    main()
