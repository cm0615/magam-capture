"""브라우저 테스트용 이미지 생성: python3 tests/make-fixtures.py (Pillow, Noto Sans CJK 필요)"""
import os
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(__file__), "fixtures")
os.makedirs(OUT, exist_ok=True)
FONT = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"


def render(name, lines, size=(1080, 1300)):
    img = Image.new("RGB", size, "white")
    d = ImageDraw.Draw(img)
    y = 90
    for text, px in lines:
        d.text((70, y), text, font=ImageFont.truetype(FONT, px, index=1), fill=(20, 20, 20))
        y += int(px * 2.1)
    img.save(os.path.join(OUT, name))


render("notice.png", [
    ("자료구조 기말 보고서 제출 안내", 60),
    ("공지일: 2026년 12월 10일", 44),
    ("제출 마감: 2026년 12월 22일 23:59까지", 44),
    ("발표 자료는 12월 18일까지 업로드", 44),
    ("문의는 조교에게 메일로 보내 주세요.", 44),
])
render("single.png", [
    ("운영체제 과제 제출", 60),
    ("제출 기한: 2026년 12월 29일 18:00", 44),
], size=(1080, 500))
render("nodate.png", [
    ("동아리 회의록", 60),
    ("다음 안건은 추후 공지합니다.", 44),
], size=(1080, 500))

# 빈 파일, 이미지가 아닌 파일, 머리말만 PNG인 깨진 파일
open(os.path.join(OUT, "empty.png"), "wb").close()
with open(os.path.join(OUT, "not-image.png"), "wb") as f:
    f.write("이 파일은 이미지가 아닙니다.".encode("utf-8"))
with open(os.path.join(OUT, "corrupt.png"), "wb") as f:
    f.write(b"\x89PNG\r\n\x1a\n" + bytes((i * 37) % 251 for i in range(4096)))
