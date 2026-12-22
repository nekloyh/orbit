#!/usr/bin/env python3
"""Vẽ icon và màn chờ của Orbit v0.7 (D-67) bằng Pillow. Chạy: pnpm icons

Bản final v0.7 mục 2: icon nền Đêm, vòng Trăng nghiêng 18°, chấm Nắng viền Đêm ở 0,34 vòng.
Màn chờ (iPhone 12 mini 1125 × 2436, iPhone 15 Plus 1290 × 2796): nền Trăng như dải đầu Tổng quan, hình gốc ở giữa (vòng Đêm, chấm Nắng viền trắng),
để lúc app mở xong không bị chớp màu.
"""
import math
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "icons"
IOS = ROOT / "ios" / "App" / "App" / "Assets.xcassets"  # icon và màn chờ của vỏ iOS (D-136)
DEM = (23, 23, 43)  # #17172B
TRANG = (255, 240, 191)  # #FFF0BF
NANG = (242, 201, 76)  # #F2C94C
WHITE = (255, 255, 255)
SS = 4  # vẽ to gấp 4 rồi thu nhỏ cho mịn


def ring_points(cx: float, cy: float, rx: float, ry: float, tilt: float, n: int = 720):
    """Cùng công thức với src/domain/orbit.ts: t = 0 ở mép trái, đi theo chiều kim đồng hồ qua đỉnh."""
    r = math.radians(tilt)
    pts = []
    for i in range(n + 1):
        a = math.pi + (i / n) * 2 * math.pi
        x, y = rx * math.cos(a), ry * math.sin(a)
        pts.append((cx + x * math.cos(r) - y * math.sin(r), cy + x * math.sin(r) + y * math.cos(r)))
    return pts


def point(cx: float, cy: float, rx: float, ry: float, tilt: float, t: float):
    r = math.radians(tilt)
    a = math.pi + t * 2 * math.pi
    x, y = rx * math.cos(a), ry * math.sin(a)
    return cx + x * math.cos(r) - y * math.sin(r), cy + x * math.sin(r) + y * math.cos(r)


def mark(draw: ImageDraw.ImageDraw, cx: float, cy: float, unit: float, ring, dot, dot_edge, rx=40, ry=19, stroke=5, dot_r=9, edge=4):
    """Hình vòng trong hệ 120 × 120 (bản final), `unit` = số điểm ảnh cho 1 đơn vị."""
    # Nét dày vẽ bằng cách đóng dấu chấm tròn dọc đường (line dày của Pillow bị răng cưa ở chỗ cong).
    half = stroke * unit / 2
    for x, y in ring_points(cx, cy, rx * unit, ry * unit, -18, n=3000):
        draw.ellipse([x - half, y - half, x + half, y + half], fill=ring)
    mx, my = point(cx, cy, rx * unit, ry * unit, -18, 0.34)
    rr = (dot_r + edge / 2) * unit
    draw.ellipse([mx - rr, my - rr, mx + rr, my + rr], fill=dot_edge)
    rd = (dot_r - edge / 2) * unit
    draw.ellipse([mx - rd, my - rd, mx + rd, my + rd], fill=dot)


def icon(size: int, scale: float = 1.0) -> Image.Image:
    s = size * SS
    img = Image.new("RGB", (s, s), DEM)
    unit = s / 120 * scale
    mark(ImageDraw.Draw(img), s / 2, s / 2, unit, TRANG, NANG, DEM)
    return img.resize((size, size), Image.Resampling.LANCZOS)


def splash(w: int, h: int, screen_w: int | None = None) -> Image.Image:
    """`screen_w`: bề ngang màn hình khi ảnh rộng hơn màn hình (màn chờ iOS là ảnh vuông, máy cắt hai bên)."""
    img = Image.new("RGB", (w * 2, h * 2), TRANG)
    unit = ((screen_w or w) * 2) * 0.36 / 100  # hình gốc rộng khoảng 36% bề ngang
    mark(ImageDraw.Draw(img), w, h * 0.92, unit, DEM, NANG, WHITE, rx=50, ry=23, stroke=3, dot_r=9, edge=3)
    return img.resize((w, h), Image.Resampling.LANCZOS)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    icon(192).save(OUT / "icon-192.png")
    icon(512).save(OUT / "icon-512.png")
    icon(512, scale=0.78).save(OUT / "icon-maskable-512.png")  # vùng an toàn hình tròn 80%
    icon(180).save(OUT / "apple-touch-icon.png")
    for w, h in ((1125, 2436), (1290, 2796)):  # iPhone 12 mini, iPhone 15 Plus
        splash(w, h).save(OUT / f"splash-{w}x{h}.png", optimize=True)
    icon(1024).save(IOS / "AppIcon.appiconset" / "AppIcon-512@2x.png", optimize=True)
    splash(2436, 2436, screen_w=1125).save(IOS / "Splash.imageset" / "splash.png", optimize=True)
    print("Đã tạo icon và màn chờ trong", OUT)


if __name__ == "__main__":
    main()
