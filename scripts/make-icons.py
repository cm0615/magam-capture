"""앱 아이콘 생성 (한 번만 실행하면 된다): python3 scripts/make-icons.py"""
from PIL import Image, ImageDraw

ACCENT = (226, 72, 45)
PAPER = (255, 252, 245)
INK = (28, 27, 25)
S = 4  # 계단 현상을 줄이기 위한 확대 배율


def draw(size: int, pad_ratio: float, rounded: bool) -> Image.Image:
    n = size * S
    img = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    radius = int(n * 0.22) if rounded else 0
    d.rounded_rectangle([0, 0, n - 1, n - 1], radius=radius, fill=ACCENT)
    pad = int(n * pad_ratio)
    w = n - 2 * pad
    # 달력 종이
    top = pad + int(w * 0.08)
    d.rounded_rectangle([pad, top, pad + w, pad + w], radius=int(w * 0.14), fill=PAPER)
    # 달력 머리띠
    d.rounded_rectangle([pad, top, pad + w, top + int(w * 0.26)], radius=int(w * 0.14), fill=INK)
    d.rectangle([pad, top + int(w * 0.14), pad + w, top + int(w * 0.26)], fill=INK)
    # 고리
    for cx in (pad + int(w * 0.28), pad + int(w * 0.72)):
        d.rounded_rectangle(
            [cx - int(w * 0.045), pad - int(w * 0.02), cx + int(w * 0.045), top + int(w * 0.13)],
            radius=int(w * 0.045), fill=PAPER)
    # 체크 표시
    lw = int(w * 0.1)
    pts = [(pad + w * 0.26, top + w * 0.58), (pad + w * 0.44, top + w * 0.74), (pad + w * 0.76, top + w * 0.42)]
    d.line(pts, fill=ACCENT, width=lw, joint="curve")
    for x, y in pts:
        d.ellipse([x - lw / 2, y - lw / 2, x + lw / 2, y + lw / 2], fill=ACCENT)
    return img.resize((size, size), Image.LANCZOS)


draw(192, 0.2, True).save("public/icons/icon-192.png")
draw(512, 0.2, True).save("public/icons/icon-512.png")
draw(512, 0.27, False).save("public/icons/icon-maskable-512.png")
draw(180, 0.2, False).convert("RGB").save("public/icons/apple-touch-icon.png")
