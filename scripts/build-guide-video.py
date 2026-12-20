#!/usr/bin/env python3
"""
Tái lập video hướng dẫn kết nối Vux (`public/huong-dan-ket-noi.webm`),
ảnh bìa (`public/huong-dan-poster.webp`) và phụ đề WebVTT (`public/huong-dan-ket-noi.vtt`)
chỉ dùng Python stdlib + Pillow + cwebp + font hệ thống.
"""

from __future__ import annotations

import math
import os
import shutil
import struct
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

WIDTH = 1280
HEIGHT = 720
FRAME_STEP_MS = 500
TOTAL_DURATION_MS = 48_000  # 48.0s -> 96 frames (2 fps, exact integer ms)
FRAME_TARGET_BYTES = 22_000

ROOT_DIR = Path(__file__).resolve().parent.parent
PUBLIC_DIR = ROOT_DIR / 'public'

FONT_REGULAR_PATH = '/system/fonts/Roboto-Regular.ttf'
FONT_BOLD_PATH = '/system/fonts/SourceSansPro-Bold.ttf'
FONT_MONO_PATH = '/system/fonts/DroidSansMono.ttf'
DEFAULT_CWEBP = '/data/user/0/ai.antigem/files/usr/bin/cwebp'

# Colors (high-contrast palette)
BG_OUTER = (11, 18, 32)       # #0B1220
BG_HEADER = (15, 23, 42)      # #0F172A
BG_STAGE = (248, 250, 252)    # #F8FAFC
CARD_WHITE = (255, 255, 255)
CARD_ALT = (241, 245, 249)    # #F1F5F9
CARD_DARK = (17, 24, 39)      # #111827
BORDER_SLATE = (203, 213, 225)
INK_DARK = (15, 23, 42)       # #0F172A
INK_MUTED = (71, 85, 105)     # #475569
INK_LIGHT = (248, 250, 252)
BLUE = (37, 99, 235)          # #2563EB
BLUE_SOFT = (219, 234, 254)
BLUE_BORDER = (96, 165, 250)
INDIGO = (79, 70, 229)
GREEN = (22, 163, 74)         # #16A34A
GREEN_SOFT = (220, 252, 231)
AMBER = (217, 119, 6)
AMBER_SOFT = (254, 243, 199)
RED = (220, 38, 38)
RED_SOFT = (254, 226, 226)
CYAN = (6, 182, 212)

CHAPTERS = [
    {
        'num': 1,
        'start_ms': 0,
        'end_ms': 9_000,
        'short': '1. Không cần URL',
        'title': 'Chương 1/5: Khi nào KHÔNG cần nhập URL?',
        'caption': 'Tự học chọn "Web Độc lập" / "Học sinh -> Vào làm ngay", hoặc gửi link #share= không cần Server.'
    },
    {
        'num': 2,
        'start_ms': 9_000,
        'end_ms': 18_000,
        'short': '2. HS lấy URL',
        'title': 'Chương 2/5: Học sinh lấy URL Server ở đâu?',
        'caption': 'Mở Link Phòng học ?server=... do Giáo viên gửi để tự kết nối 1 chạm, hoặc dán URL Server.'
    },
    {
        'num': 3,
        'start_ms': 18_000,
        'end_ms': 30_000,
        'short': '3. GV lấy URL Online',
        'title': 'Chương 3/5: Giáo viên lấy URL Server Online ở đâu?',
        'caption': 'Chạy pnpm run online-server lấy https://xxxx.lhr.life, hoặc Deploy Render.com nhận link 24/7.'
    },
    {
        'num': 4,
        'start_ms': 30_000,
        'end_ms': 39_000,
        'short': '4. Wi-Fi / LAN',
        'title': 'Chương 4/5: Kết nối mạng Wi-Fi / LAN phòng máy',
        'caption': 'Chạy node server.js rồi mở thẳng http://<IP-máy-GV>:3456; không dán http://192.168... trên trang https://.'
    },
    {
        'num': 5,
        'start_ms': 39_000,
        'end_ms': 48_000,
        'short': '5. AI & Giao đề',
        'title': 'Chương 5/5: Kết nối AI tạo đề & Tải đề Web / PDF / Word',
        'caption': 'Nhập Base URL FreeLLMAPI http://localhost:3001/v1 hoặc Gemini API, bấm Giao đề gửi cả lớp.'
    }
]


def find_cwebp() -> str:
    if os.path.isfile(DEFAULT_CWEBP) and os.access(DEFAULT_CWEBP, os.X_OK):
        return DEFAULT_CWEBP
    found = shutil.which('cwebp')
    if found:
        return found
    raise RuntimeError('Không tìm thấy công cụ cwebp.')


class Fonts:
    def __init__(self) -> None:
        self.reg_cache: dict[int, ImageFont.FreeTypeFont] = {}
        self.bold_cache: dict[int, ImageFont.FreeTypeFont] = {}
        self.mono_cache: dict[int, ImageFont.FreeTypeFont] = {}

    def reg(self, size: int) -> ImageFont.FreeTypeFont:
        if size not in self.reg_cache:
            self.reg_cache[size] = ImageFont.truetype(FONT_REGULAR_PATH, size)
        return self.reg_cache[size]

    def bold(self, size: int) -> ImageFont.FreeTypeFont:
        if size not in self.bold_cache:
            self.bold_cache[size] = ImageFont.truetype(FONT_BOLD_PATH, size)
        return self.bold_cache[size]

    def mono(self, size: int) -> ImageFont.FreeTypeFont:
        if size not in self.mono_cache:
            self.mono_cache[size] = ImageFont.truetype(FONT_MONO_PATH, size)
        return self.mono_cache[size]


def lerp(a: float, b: float, t: float) -> float:
    t = max(0.0, min(1.0, t))
    return a + (b - a) * t


def smoothstep(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)


def draw_round_rect(
    draw: ImageDraw.ImageDraw,
    box: tuple[float, float, float, float],
    radius: int,
    fill=None,
    outline=None,
    width: int = 1
) -> None:
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def draw_pill(
    draw: ImageDraw.ImageDraw,
    x: float,
    y: float,
    text: str,
    font: ImageFont.FreeTypeFont,
    bg,
    fg,
    pad_x: int = 14,
    pad_y: int = 6,
    outline=None,
    outline_w: int = 1
) -> tuple[float, float, float, float]:
    bbox = draw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    rect = (x, y, x + tw + pad_x * 2, y + th + pad_y * 2)
    draw_round_rect(draw, rect, radius=int((rect[3] - rect[1]) / 2), fill=bg, outline=outline, width=outline_w)
    draw.text((x + pad_x - bbox[0], y + pad_y - bbox[1]), text, font=font, fill=fg)
    return rect


def draw_icon_lightning(draw: ImageDraw.ImageDraw, cx: float, cy: float, s: float, color) -> None:
    pts = [
        (cx + 0.12 * s, cy - 0.50 * s),
        (cx - 0.36 * s, cy + 0.06 * s),
        (cx - 0.02 * s, cy + 0.06 * s),
        (cx - 0.14 * s, cy + 0.50 * s),
        (cx + 0.36 * s, cy - 0.06 * s),
        (cx + 0.02 * s, cy - 0.06 * s),
    ]
    draw.polygon(pts, fill=color)


def draw_icon_grad_cap(draw: ImageDraw.ImageDraw, cx: float, cy: float, s: float, color) -> None:
    top = [
        (cx, cy - 0.36 * s),
        (cx + 0.52 * s, cy - 0.08 * s),
        (cx, cy + 0.20 * s),
        (cx - 0.52 * s, cy - 0.08 * s),
    ]
    draw.polygon(top, fill=color)
    draw.rectangle((cx - 0.28 * s, cy + 0.10 * s, cx + 0.28 * s, cy + 0.34 * s), fill=color)
    draw.line([(cx + 0.44 * s, cy - 0.04 * s), (cx + 0.44 * s, cy + 0.34 * s)], fill=color, width=max(2, int(s * 0.10)))


def draw_icon_link(draw: ImageDraw.ImageDraw, cx: float, cy: float, s: float, color) -> None:
    w = max(2, int(s * 0.13))
    draw.rounded_rectangle((cx - 0.48 * s, cy - 0.24 * s, cx + 0.08 * s, cy + 0.24 * s), radius=int(0.22 * s), outline=color, width=w)
    draw.rounded_rectangle((cx - 0.08 * s, cy - 0.24 * s, cx + 0.48 * s, cy + 0.24 * s), radius=int(0.22 * s), outline=color, width=w)


def draw_icon_check(draw: ImageDraw.ImageDraw, cx: float, cy: float, r: float, bg, fg=(255, 255, 255)) -> None:
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=bg)
    w = max(2, int(r * 0.24))
    draw.line(
        [(cx - 0.42 * r, cy + 0.04 * r), (cx - 0.10 * r, cy + 0.38 * r), (cx + 0.46 * r, cy - 0.34 * r)],
        fill=fg,
        width=w,
        joint='curve'
    )


def draw_icon_cross(draw: ImageDraw.ImageDraw, cx: float, cy: float, r: float, bg, fg=(255, 255, 255)) -> None:
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=bg)
    w = max(2, int(r * 0.24))
    d = 0.38 * r
    draw.line([(cx - d, cy - d), (cx + d, cy + d)], fill=fg, width=w)
    draw.line([(cx - d, cy + d), (cx + d, cy - d)], fill=fg, width=w)


def draw_cursor(draw: ImageDraw.ImageDraw, x: float, y: float, clicking: bool = False) -> None:
    if clicking:
        draw.ellipse((x - 18, y - 18, x + 18, y + 18), outline=BLUE, width=3)
        draw.ellipse((x - 10, y - 10, x + 10, y + 10), outline=BLUE_BORDER, width=2)
    pts = [
        (x, y),
        (x, y + 26),
        (x + 7, y + 20),
        (x + 12, y + 31),
        (x + 17, y + 28),
        (x + 12, y + 18),
        (x + 21, y + 18),
    ]
    shadow = [(px + 2, py + 2) for px, py in pts]
    draw.polygon(shadow, fill=(15, 23, 42))
    draw.polygon(pts, fill=(255, 255, 255), outline=(15, 23, 42))


def draw_wrapped_text(
    draw: ImageDraw.ImageDraw,
    x: float,
    y: float,
    max_w: float,
    text: str,
    font: ImageFont.FreeTypeFont,
    fill,
    line_gap: int = 6
) -> float:
    words = text.split(' ')
    lines: list[str] = []
    cur = ''
    for w in words:
        cand = w if not cur else f'{cur} {w}'
        if draw.textlength(cand, font=font) <= max_w:
            cur = cand
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)

    cy = y
    for line in lines:
        draw.text((x, cy), line, font=font, fill=fill)
        bbox = draw.textbbox((0, 0), line, font=font)
        cy += (bbox[3] - bbox[1]) + line_gap
    return cy


def format_mmss(ms: int) -> str:
    sec = max(0, ms // 1000)
    return f'{sec // 60:02d}:{sec % 60:02d}'


def draw_chrome_frame(draw: ImageDraw.ImageDraw, fonts: Fonts, t_ms: int, chapter: dict) -> None:
    # Full outer canvas
    draw.rectangle((0, 0, WIDTH, HEIGHT), fill=BG_OUTER)
    # Top header bar
    draw.rectangle((0, 0, WIDTH, 74), fill=BG_HEADER)
    draw.line([(0, 74), (WIDTH, 74)], fill=(30, 41, 59), width=2)

    # Vux logo badge
    draw_round_rect(draw, (32, 16, 108, 58), radius=10, fill=BLUE)
    draw.text((48, 22), 'VUX', font=fonts.bold(24), fill=(255, 255, 255))

    # Chapter title
    draw.text((126, 21), chapter['title'], font=fonts.bold(25), fill=INK_LIGHT)

    # Time counter
    time_txt = f'{format_mmss(t_ms)} / {format_mmss(TOTAL_DURATION_MS)}'
    draw_pill(draw, WIDTH - 178, 18, time_txt, fonts.mono(18), (30, 41, 59), (148, 163, 184), pad_x=14, pad_y=8)

    # Main stage background card
    draw_round_rect(draw, (32, 88, WIDTH - 32, 602), radius=18, fill=BG_STAGE, outline=(51, 65, 85), width=2)

    # Bottom caption strip
    draw_round_rect(draw, (32, 614, WIDTH - 32, 658), radius=10, fill=(17, 28, 51))
    draw.text((52, 624), chapter['caption'], font=fonts.reg(19), fill=(226, 232, 240))

    # 5-chapter progress timeline bar
    bar_x0 = 32
    bar_x1 = WIDTH - 32
    bar_w = bar_x1 - bar_x0
    bar_y0 = 668
    bar_y1 = 706
    gap = 8
    usable_w = bar_w - gap * (len(CHAPTERS) - 1)

    cur_x = float(bar_x0)
    for ch in CHAPTERS:
        seg_w = usable_w * ((ch['end_ms'] - ch['start_ms']) / TOTAL_DURATION_MS)
        is_done = t_ms >= ch['end_ms']
        is_active = ch['start_ms'] <= t_ms < ch['end_ms']
        seg_box = (cur_x, bar_y0, cur_x + seg_w, bar_y1)
        draw_round_rect(draw, seg_box, radius=8, fill=(30, 41, 59))

        if is_done:
            draw_round_rect(draw, seg_box, radius=8, fill=BLUE)
        elif is_active:
            frac = (t_ms - ch['start_ms']) / (ch['end_ms'] - ch['start_ms'])
            fill_w = max(16.0, seg_w * frac)
            draw_round_rect(draw, (cur_x, bar_y0, cur_x + fill_w, bar_y1), radius=8, fill=BLUE)
            draw_round_rect(draw, seg_box, radius=8, outline=BLUE_BORDER, width=2)

        lbl_color = (255, 255, 255) if (is_done or is_active) else (148, 163, 184)
        draw.text((cur_x + 12, bar_y0 + 9), ch['short'], font=fonts.bold(15), fill=lbl_color)
        cur_x += seg_w + gap


def render_chapter_1(draw: ImageDraw.ImageDraw, fonts: Fonts, local_t: float) -> None:
    """Chương 1 (0-9s): Khi nào KHÔNG cần URL?"""
    # Simulated Vux App Header inside Stage
    draw_round_rect(draw, (64, 110, WIDTH - 64, 166), radius=12, fill=CARD_WHITE, outline=BORDER_SLATE, width=1)
    draw.text((88, 125), 'Vux — Tự học & Kiểm tra Vật lý', font=fonts.bold(22), fill=INK_DARK)

    # Mode Pill: Web Độc lập
    pill_active = local_t < 0.36
    pill_outline = BLUE if pill_active else BORDER_SLATE
    pill_bg = BLUE_SOFT if pill_active else CARD_ALT
    draw_round_rect(draw, (780, 119, 1020, 157), radius=19, fill=pill_bg, outline=pill_outline, width=3 if pill_active else 1)
    draw_icon_lightning(draw, 804, 138, 18, AMBER)
    draw.text((822, 127), 'Web Độc lập (Offline)', font=fonts.bold(17), fill=BLUE if pill_active else INK_DARK)

    # Left Card: Học sinh vào làm ngay
    c1_hl = 0.33 <= local_t < 0.68
    draw_round_rect(draw, (64, 188, 620, 566), radius=16, fill=CARD_WHITE, outline=BLUE if c1_hl else BORDER_SLATE, width=3 if c1_hl else 1)
    draw_pill(draw, 92, 212, 'CÁCH A · KHÔNG CẦN SERVER', fonts.bold(14), GREEN_SOFT, GREEN)
    draw.text((92, 254), 'Tự học / Ôn tập cá nhân', font=fonts.bold(24), fill=INK_DARK)
    draw_wrapped_text(
        draw, 92, 292, 490,
        'Làm bài ngay trên trình duyệt, không cần nhập URL máy chủ.',
        fonts.reg(18), INK_MUTED
    )
    # Input mockups
    draw_round_rect(draw, (92, 356, 588, 404), radius=10, fill=CARD_ALT, outline=BORDER_SLATE, width=1)
    draw.text((110, 369), 'Họ tên: Nguyễn Minh Anh   |   Lớp: 12A1', font=fonts.reg(17), fill=INK_DARK)

    # Big CTA button: Học sinh -> Vào làm ngay
    btn_bg = (29, 78, 216) if c1_hl else BLUE
    draw_round_rect(draw, (92, 430, 588, 492), radius=12, fill=btn_bg, outline=BLUE_BORDER if c1_hl else None, width=3)
    draw_icon_grad_cap(draw, 136, 461, 24, (255, 255, 255))
    draw.text((168, 448), 'Học sinh -> Vào làm bài ngay', font=fonts.bold(21), fill=(255, 255, 255))

    draw_icon_check(draw, 108, 528, 12, GREEN)
    draw.text((130, 517), 'Kho đề 20 chuyên đề GDPT 2018 có sẵn trên máy', font=fonts.reg(16), fill=GREEN)

    # Right Card: Giao đề qua link #share=
    c2_hl = local_t >= 0.65
    draw_round_rect(draw, (652, 188, WIDTH - 64, 566), radius=16, fill=CARD_WHITE, outline=INDIGO if c2_hl else BORDER_SLATE, width=3 if c2_hl else 1)
    draw_pill(draw, 680, 212, 'CÁCH B · LINK CHIA SẺ', fonts.bold(14), BLUE_SOFT, INDIGO)
    draw.text((680, 254), 'Giáo viên gửi link #share=', font=fonts.bold(24), fill=INK_DARK)
    draw_wrapped_text(
        draw, 680, 292, 496,
        'Đề thi được nén gọn ngay trong URL, gửi qua Zalo / Messenger.',
        fonts.reg(18), INK_MUTED
    )

    # Share button
    draw_round_rect(draw, (680, 356, 940, 410), radius=12, fill=INDIGO if c2_hl else (99, 102, 241))
    draw_icon_link(draw, 712, 383, 20, (255, 255, 255))
    draw.text((740, 370), 'Giao đề (#share=)', font=fonts.bold(19), fill=(255, 255, 255))

    # Generated URL & Receipt box
    draw_round_rect(draw, (680, 430, 1184, 540), radius=12, fill=CARD_DARK)
    draw.text((700, 448), 'https://...github.io/vux/#share=v1.eJz...', font=fonts.mono(16), fill=(125, 211, 252))
    draw.text((700, 488), 'HS nộp bài -> nhận mã VUX-KQ1... gửi lại GV', font=fonts.reg(16), fill=(134, 239, 172))

    # Animated Cursor across 3 targets
    if local_t < 0.34:
        p = smoothstep(local_t / 0.25)
        cx = lerp(700, 910, p)
        cy = lerp(240, 140, p)
        clicking = 0.24 <= local_t <= 0.32
    elif local_t < 0.67:
        p = smoothstep((local_t - 0.34) / 0.22)
        cx = lerp(910, 350, p)
        cy = lerp(140, 462, p)
        clicking = 0.56 <= local_t <= 0.64
    else:
        p = smoothstep((local_t - 0.67) / 0.22)
        cx = lerp(350, 815, p)
        cy = lerp(462, 384, p)
        clicking = 0.88 <= local_t <= 0.96
    draw_cursor(draw, cx, cy, clicking=clicking)


def render_chapter_2(draw: ImageDraw.ImageDraw, fonts: Fonts, local_t: float) -> None:
    """Chương 2 (9-18s): Học sinh lấy URL ở đâu?"""
    # Left panel: Tin nhắn Zalo của Giáo viên
    draw_round_rect(draw, (64, 112, 620, 574), radius=16, fill=CARD_WHITE, outline=BORDER_SLATE, width=1)
    draw_pill(draw, 92, 136, 'BƯỚC 1 · NHẬN TỪ GIÁO VIÊN', fonts.bold(14), BLUE_SOFT, BLUE)
    draw.text((92, 176), 'Mở Link Phòng học (?server=...)', font=fonts.bold(24), fill=INK_DARK)

    # Chat bubble
    draw_round_rect(draw, (92, 224, 592, 412), radius=14, fill=(239, 246, 255), outline=BLUE_BORDER, width=2)
    draw.text((114, 242), 'Cô Lan (Vật lý 12):', font=fonts.bold(17), fill=INK_DARK)
    draw.text((114, 272), 'Các em bấm link này để vào phòng kiểm tra:', font=fonts.reg(17), fill=INK_MUTED)

    link_hl = 0.15 <= local_t <= 0.55
    draw_round_rect(draw, (114, 312, 570, 388), radius=10, fill=CARD_WHITE, outline=BLUE if link_hl else BORDER_SLATE, width=3 if link_hl else 1)
    draw.text((128, 326), 'https://donutneverdie5-a11y.github.io/vux/', font=fonts.mono(15), fill=BLUE)
    draw.text((128, 352), '?server=https://abcd1234.lhr.life', font=fonts.mono(16), fill=GREEN)

    # Manual option below
    draw.text((92, 438), 'Hoặc dán thủ công URL Server Giáo viên gửi:', font=fonts.bold(17), fill=INK_DARK)
    draw_round_rect(draw, (92, 472, 592, 546), radius=10, fill=CARD_DARK)
    draw.text((112, 484), '• Link tạm thời:  https://xxxx.lhr.life', font=fonts.mono(15), fill=(125, 211, 252))
    draw.text((112, 512), '• Link cố định:   https://ten-lop.onrender.com', font=fonts.mono(15), fill=(134, 239, 172))

    # Right panel: Vux auto-connect result
    connected = local_t >= 0.48
    draw_round_rect(
        draw, (652, 112, WIDTH - 64, 574), radius=16, fill=CARD_WHITE,
        outline=GREEN if connected else BORDER_SLATE, width=3 if connected else 1
    )
    draw_pill(draw, 680, 136, 'BƯỚC 2 · TỰ ĐỘNG KẾT NỐI 1 CHẠM', fonts.bold(14), GREEN_SOFT if connected else CARD_ALT, GREEN if connected else INK_MUTED)
    draw.text((680, 176), 'Trình duyệt tự điền URL Server', font=fonts.bold(24), fill=INK_DARK)

    # Simulated URL input bar inside Vux modal
    draw.text((680, 232), 'URL Server Vux:', font=fonts.bold(17), fill=INK_DARK)
    draw_round_rect(draw, (680, 266, 1184, 318), radius=10, fill=CARD_ALT, outline=BLUE if connected else BORDER_SLATE, width=2)
    url_text = 'https://abcd1234.lhr.life'
    shown_len = int(len(url_text) * smoothstep((local_t - 0.35) / 0.25)) if local_t >= 0.35 else 0
    draw.text((698, 282), url_text[:shown_len] or 'Đang chờ mở link ?server=...', font=fonts.mono(18), fill=INK_DARK if shown_len else INK_MUTED)

    if connected:
        draw_round_rect(draw, (680, 348, 1184, 444), radius=14, fill=GREEN_SOFT, outline=GREEN, width=2)
        draw_icon_check(draw, 722, 396, 20, GREEN)
        draw.text((760, 368), 'Đã kết nối Server Phòng học!', font=fonts.bold(21), fill=GREEN)
        draw.text((760, 400), 'Đề kiểm tra & bảng điểm đồng bộ tự động.', font=fonts.reg(17), fill=INK_DARK)

        draw_round_rect(draw, (680, 470, 1184, 540), radius=12, fill=BLUE)
        draw.text((780, 492), 'Sẵn sàng làm bài kiểm tra ->', font=fonts.bold(20), fill=(255, 255, 255))
    else:
        draw_round_rect(draw, (680, 348, 1184, 444), radius=14, fill=CARD_ALT, outline=BORDER_SLATE, width=1)
        draw.text((710, 384), 'Bấm vào link của giáo viên để tự kết nối...', font=fonts.reg(18), fill=INK_MUTED)

    # Cursor
    if local_t < 0.50:
        p = smoothstep(local_t / 0.30)
        cx = lerp(220, 360, p)
        cy = lerp(470, 355, p)
        clicking = 0.34 <= local_t <= 0.44
    else:
        p = smoothstep((local_t - 0.50) / 0.35)
        cx = lerp(360, 920, p)
        cy = lerp(355, 505, p)
        clicking = 0.86 <= local_t <= 0.95
    draw_cursor(draw, cx, cy, clicking=clicking)


def render_chapter_3(draw: ImageDraw.ImageDraw, fonts: Fonts, local_t: float) -> None:
    """Chương 3 (18-30s): Giáo viên lấy URL Server Online ở đâu?"""
    # Left Card: Cách 1 - pnpm run online-server
    c1_active = local_t < 0.55
    draw_round_rect(draw, (64, 112, 622, 574), radius=16, fill=CARD_WHITE, outline=BLUE if c1_active else BORDER_SLATE, width=3 if c1_active else 1)
    draw_pill(draw, 90, 136, 'CÁCH 1 · ONLINE TỨC THÌ (MIỄN PHÍ)', fonts.bold(14), BLUE_SOFT, BLUE)
    draw.text((90, 174), 'Chạy Tunnel trên máy / Termux', font=fonts.bold(23), fill=INK_DARK)

    # Terminal window
    draw_round_rect(draw, (90, 218, 596, 464), radius=12, fill=CARD_DARK)
    draw.ellipse((110, 232, 122, 244), fill=(239, 68, 68))
    draw.ellipse((130, 232, 142, 244), fill=(245, 158, 11))
    draw.ellipse((150, 232, 162, 244), fill=(34, 197, 94))
    draw.text((178, 229), 'Terminal — vat-ly-exam-hub', font=fonts.mono(13), fill=(148, 163, 184))

    cmd = '$ pnpm run online-server'
    n_chars = int(len(cmd) * smoothstep(local_t / 0.18))
    draw.text((110, 268), cmd[:n_chars], font=fonts.mono(18), fill=(248, 250, 252))

    if local_t >= 0.20:
        draw.text((110, 308), '> node server.js (port 3456)', font=fonts.mono(15), fill=(148, 163, 184))
    if local_t >= 0.28:
        draw.text((110, 338), '> Đang mở tunnel HTTPS...', font=fonts.mono(15), fill=(148, 163, 184))
    if local_t >= 0.35:
        draw_round_rect(draw, (106, 372, 580, 444), radius=8, fill=(20, 83, 45), outline=(34, 197, 94), width=2)
        draw.text((118, 382), 'DISCOVERY_UPDATED', font=fonts.mono(15), fill=(134, 239, 172))
        draw.text((118, 408), 'https://vux-class-8a.lhr.life', font=fonts.mono(18), fill=(255, 255, 255))

    draw.text((90, 486), '-> Copy URL .lhr.life hoặc bấm Giao đề gửi HS.', font=fonts.reg(17), fill=INK_MUTED)
    draw.text((90, 516), '(Lưu ý: Link đổi mỗi lần tắt/bật lại server)', font=fonts.reg(16), fill=AMBER)

    # Right Card: Cách 2 - Render.com 24/7
    c2_active = local_t >= 0.50
    draw_round_rect(draw, (650, 112, WIDTH - 64, 574), radius=16, fill=CARD_WHITE, outline=GREEN if c2_active else BORDER_SLATE, width=3 if c2_active else 1)
    draw_pill(draw, 676, 136, 'CÁCH 2 · CLOUD CỐ ĐỊNH 24/7', fonts.bold(14), GREEN_SOFT, GREEN)
    draw.text((676, 174), 'Deploy 1 chạm lên Render.com', font=fonts.bold(23), fill=INK_DARK)

    steps = [
        ('1', 'Repo đã có sẵn Dockerfile & render.yaml'),
        ('2', 'Chọn Blueprint / Web Service -> bấm Deploy'),
        ('3', 'Nhận URL cố định chạy liên tục 24/7:')
    ]
    sy = 230
    for idx, (num, label) in enumerate(steps):
        revealed = local_t >= (0.45 + idx * 0.12)
        bg = BLUE if revealed else INK_MUTED
        draw.ellipse((676, sy, 708, sy + 32), fill=bg)
        draw.text((687, sy + 6), num, font=fonts.bold(16), fill=(255, 255, 255))
        draw.text((722, sy + 5), label, font=fonts.reg(18), fill=INK_DARK if revealed else INK_MUTED)
        sy += 56

    hl_render = local_t >= 0.72
    draw_round_rect(draw, (676, 404, 1188, 492), radius=12, fill=GREEN_SOFT if hl_render else CARD_ALT, outline=GREEN if hl_render else BORDER_SLATE, width=2)
    draw.text((700, 418), 'https://vux-vatly-12a.onrender.com', font=fonts.mono(19), fill=GREEN if hl_render else INK_DARK)
    draw.text((700, 452), 'Dán 1 lần vào mục Server Vux — không đổi link!', font=fonts.reg(16), fill=INK_DARK)

    draw_icon_check(draw, 692, 528, 12, GREEN)
    draw.text((714, 517), 'Phù hợp lớp học dài hạn & tải đề Web/PDF/Word', font=fonts.reg(16), fill=GREEN)

    # Cursor
    if local_t < 0.52:
        p = smoothstep((local_t - 0.30) / 0.20) if local_t >= 0.30 else 0.0
        cx = lerp(240, 420, p)
        cy = lerp(310, 415, p)
        clicking = 0.42 <= local_t <= 0.50
    else:
        p = smoothstep((local_t - 0.52) / 0.25)
        cx = lerp(420, 920, p)
        cy = lerp(415, 446, p)
        clicking = 0.80 <= local_t <= 0.90
    draw_cursor(draw, cx, cy, clicking=clicking)


def render_chapter_4(draw: ImageDraw.ImageDraw, fonts: Fonts, local_t: float) -> None:
    """Chương 4 (30-39s): Kết nối mạng Wi-Fi / LAN phòng máy."""
    # Left Card: Máy Giáo viên chạy node server.js
    draw_round_rect(draw, (64, 112, 580, 574), radius=16, fill=CARD_WHITE, outline=BORDER_SLATE, width=1)
    draw_pill(draw, 90, 136, 'MÁY GIÁO VIÊN · PHÒNG MÁY / WI-FI', fonts.bold(14), AMBER_SOFT, AMBER)
    draw.text((90, 174), '1. Chạy server nội bộ cổng 3456', font=fonts.bold(22), fill=INK_DARK)

    draw_round_rect(draw, (90, 222, 554, 386), radius=12, fill=CARD_DARK)
    draw.text((110, 240), '$ node server.js', font=fonts.mono(18), fill=(248, 250, 252))
    draw.text((110, 276), 'Vux đang chạy tại :3456', font=fonts.mono(16), fill=(134, 239, 172))
    draw.text((110, 314), '$ ipconfig  (hoặc ip a)', font=fonts.mono(16), fill=(148, 163, 184))
    draw.text((110, 344), 'IPv4 LAN: 192.168.1.10', font=fonts.mono(18), fill=(125, 211, 252))

    draw.text((90, 412), 'Địa chỉ phòng máy của lớp:', font=fonts.bold(18), fill=INK_DARK)
    draw_round_rect(draw, (90, 448, 554, 514), radius=12, fill=BLUE_SOFT, outline=BLUE, width=2)
    draw.text((116, 468), 'http://192.168.1.10:3456', font=fonts.mono(22), fill=BLUE)
    draw.text((90, 530), 'Nhớ kèm đủ cổng :3456 phía sau IP!', font=fonts.reg(16), fill=INK_MUTED)

    # Right Top: ĐÚNG (Mở trực tiếp trên thanh địa chỉ / Mini App)
    ok_hl = local_t < 0.55
    draw_round_rect(draw, (608, 112, WIDTH - 64, 330), radius=16, fill=CARD_WHITE, outline=GREEN if ok_hl else BORDER_SLATE, width=3 if ok_hl else 1)
    draw_icon_check(draw, 646, 152, 16, GREEN)
    draw.text((674, 138), 'ĐÚNG: Mở thẳng trên trình duyệt LAN / Mini App', font=fonts.bold(21), fill=GREEN)

    # Address bar
    draw_round_rect(draw, (636, 188, 1188, 240), radius=24, fill=CARD_ALT, outline=GREEN, width=2)
    draw.text((660, 203), 'http://192.168.1.10:3456', font=fonts.mono(19), fill=INK_DARK)
    draw.text((636, 260), 'Học sinh cùng Wi-Fi gõ thẳng địa chỉ trên -> vào làm bài ngay!', font=fonts.reg(17), fill=INK_MUTED)
    draw.text((636, 290), 'Tốc độ nội bộ cực nhanh, không cần Internet.', font=fonts.reg(16), fill=GREEN)

    # Right Bottom: SAI (Mixed Content trên trang HTTPS)
    err_hl = local_t >= 0.45
    draw_round_rect(draw, (608, 352, WIDTH - 64, 574), radius=16, fill=RED_SOFT if err_hl else CARD_WHITE, outline=RED, width=3 if err_hl else 2)
    draw_icon_cross(draw, 646, 392, 16, RED)
    draw.text((674, 378), 'TRÁNH LỖI: Không dán IP LAN vào trang HTTPS!', font=fonts.bold(21), fill=RED)

    draw_round_rect(draw, (636, 428, 1188, 480), radius=10, fill=CARD_WHITE, outline=RED, width=2)
    draw.text((654, 443), 'https://...github.io/vux/  <-  [http://192.168.1.10:3456]', font=fonts.mono(15), fill=RED)
    draw_wrapped_text(
        draw, 636, 496, 540,
        'Trình duyệt sẽ chặn lỗi Mixed Content (HTTPS gọi HTTP nội bộ).',
        fonts.bold(17), RED
    )

    if local_t < 0.50:
        p = smoothstep(local_t / 0.30)
        cx = lerp(320, 860, p)
        cy = lerp(480, 214, p)
        clicking = 0.32 <= local_t <= 0.42
    else:
        p = smoothstep((local_t - 0.50) / 0.30)
        cx = lerp(860, 960, p)
        cy = lerp(214, 454, p)
        clicking = False
    draw_cursor(draw, cx, cy, clicking=clicking)


def render_chapter_5(draw: ImageDraw.ImageDraw, fonts: Fonts, local_t: float) -> None:
    """Chương 5 (39-48s): Kết nối AI tạo đề & Tải đề Web / PDF / Word."""
    # Left Card: AI tạo đề
    c1_hl = local_t < 0.50
    draw_round_rect(draw, (64, 112, 622, 574), radius=16, fill=CARD_WHITE, outline=INDIGO if c1_hl else BORDER_SLATE, width=3 if c1_hl else 1)
    draw_pill(draw, 90, 136, 'AI TẠO ĐỀ VẬT LÝ GDPT 2018', fonts.bold(14), BLUE_SOFT, INDIGO)
    draw.text((90, 174), 'Kết nối FreeLLMAPI hoặc Gemini', font=fonts.bold(23), fill=INK_DARK)

    draw.text((90, 224), '1. FreeLLMAPI (OpenAI-compatible):', font=fonts.bold(17), fill=INK_DARK)
    draw_round_rect(draw, (90, 256, 596, 336), radius=10, fill=CARD_ALT, outline=INDIGO if c1_hl else BORDER_SLATE, width=2)
    draw.text((108, 268), 'Base URL:  http://localhost:3001/v1', font=fonts.mono(17), fill=INDIGO)
    draw.text((108, 298), 'Model:     auto', font=fonts.mono(16), fill=INK_MUTED)

    draw.text((90, 358), '2. Hoặc Google Gemini API:', font=fonts.bold(17), fill=INK_DARK)
    draw_round_rect(draw, (90, 390, 596, 464), radius=10, fill=CARD_ALT, outline=BORDER_SLATE, width=1)
    draw.text((108, 404), 'Lấy API Key tại: aistudio.google.com', font=fonts.mono(16), fill=BLUE)
    draw.text((108, 432), 'Sinh đủ đề TN, Đúng/Sai, Trả lời ngắn, Tự luận', font=fonts.reg(15), fill=INK_MUTED)

    draw_icon_check(draw, 106, 514, 12, GREEN)
    draw.text((128, 503), 'Key chỉ lưu an toàn ở máy GV, không lộ ra client', font=fonts.reg(16), fill=GREEN)

    # Right Card: Tải đề Web / PDF / Word & Giao đề
    c2_hl = local_t >= 0.45
    draw_round_rect(draw, (650, 112, WIDTH - 64, 574), radius=16, fill=CARD_WHITE, outline=BLUE if c2_hl else BORDER_SLATE, width=3 if c2_hl else 1)
    draw_pill(draw, 676, 136, 'TẢI ĐỀ ĐA NGUỒN & GIAO CẢ LỚP', fonts.bold(14), GREEN_SOFT, GREEN)
    draw.text((676, 174), 'Dán link Web / .PDF / .DOCX & Giao đề', font=fonts.bold(23), fill=INK_DARK)

    draw.text((676, 224), 'Link bài viết hoặc tệp đề thi:', font=fonts.bold(17), fill=INK_DARK)
    draw_round_rect(draw, (676, 256, 1188, 336), radius=10, fill=CARD_DARK)
    draw.text((696, 268), 'https://thuvienvatly.com/.../de-thi.pdf', font=fonts.mono(16), fill=(125, 211, 252))
    draw.text((696, 300), 'Hỗ trợ: vietjack, loigiaihay, .pdf, .docx', font=fonts.reg(15), fill=(148, 163, 184))

    # Big Giao đề button
    btn_hl = local_t >= 0.65
    draw_round_rect(draw, (676, 372, 1188, 444), radius=14, fill=(29, 78, 216) if btn_hl else BLUE, outline=BLUE_BORDER if btn_hl else None, width=3)
    draw_icon_link(draw, 730, 408, 24, (255, 255, 255))
    draw.text((766, 393), 'Giao đề  (Gửi Link Phòng học cho lớp)', font=fonts.bold(21), fill=(255, 255, 255))

    if local_t >= 0.72:
        draw_round_rect(draw, (676, 466, 1188, 544), radius=12, fill=GREEN_SOFT, outline=GREEN, width=2)
        draw_icon_check(draw, 712, 505, 16, GREEN)
        draw.text((742, 482), 'Đã sẵn sàng dạy & học cùng Vux!', font=fonts.bold(20), fill=GREEN)
        draw.text((742, 512), 'Sao chép Link Phòng học hoặc mã #share=v1.', font=fonts.reg(16), fill=INK_DARK)

    if local_t < 0.50:
        p = smoothstep(local_t / 0.30)
        cx = lerp(180, 400, p)
        cy = lerp(420, 290, p)
        clicking = 0.32 <= local_t <= 0.42
    else:
        p = smoothstep((local_t - 0.50) / 0.25)
        cx = lerp(400, 920, p)
        cy = lerp(290, 408, p)
        clicking = 0.76 <= local_t <= 0.86
    draw_cursor(draw, cx, cy, clicking=clicking)


def render_frame(t_ms: int, fonts: Fonts) -> Image.Image:
    img = Image.new('RGB', (WIDTH, HEIGHT), BG_OUTER)
    draw = ImageDraw.Draw(img)

    chapter = CHAPTERS[-1]
    for ch in CHAPTERS:
        if ch['start_ms'] <= t_ms < ch['end_ms']:
            chapter = ch
            break

    draw_chrome_frame(draw, fonts, t_ms, chapter)

    local_t = (t_ms - chapter['start_ms']) / max(1, (chapter['end_ms'] - chapter['start_ms']))
    local_t = max(0.0, min(1.0, local_t))

    num = chapter['num']
    if num == 1:
        render_chapter_1(draw, fonts, local_t)
    elif num == 2:
        render_chapter_2(draw, fonts, local_t)
    elif num == 3:
        render_chapter_3(draw, fonts, local_t)
    elif num == 4:
        render_chapter_4(draw, fonts, local_t)
    else:
        render_chapter_5(draw, fonts, local_t)

    return img


def render_poster(fonts: Fonts) -> Image.Image:
    img = Image.new('RGB', (WIDTH, HEIGHT), BG_OUTER)
    draw = ImageDraw.Draw(img)

    # Subtle decorative panels
    draw_round_rect(draw, (36, 32, WIDTH - 36, HEIGHT - 32), radius=24, fill=BG_HEADER, outline=(37, 99, 235), width=2)
    draw_round_rect(draw, (72, 72, 166, 122), radius=12, fill=BLUE)
    draw.text((92, 81), 'VUX', font=fonts.bold(28), fill=(255, 255, 255))
    draw_pill(draw, 184, 78, 'VIDEO HƯỚNG DẪN · 48 GIÂY', fonts.bold(16), (30, 41, 59), (125, 211, 252), pad_x=16, pad_y=8)

    draw.text((72, 152), 'Hướng dẫn kết nối & lấy URL Server Vux', font=fonts.bold(44), fill=(255, 255, 255))
    draw.text(
        (72, 214),
        'Phân biệt Web Độc lập, Link ?server= cho Học sinh, Server Online / Render / LAN & AI tạo đề',
        font=fonts.reg(22),
        fill=(148, 163, 184)
    )

    # 5 chapter summary cards
    card_w = 212
    gap = 18
    start_x = 72
    y0 = 286
    y1 = 490
    cards = [
        ('01', 'Không cần URL', 'Web Độc lập &\nlink #share=v1', AMBER),
        ('02', 'Học sinh lấy URL', 'Mở link ?server=\ntự kết nối 1 chạm', GREEN),
        ('03', 'GV lấy URL Online', 'online-server hoặc\nRender.com 24/7', BLUE),
        ('04', 'Wi-Fi / LAN :3456', 'Mở thẳng http://IP\n(tránh Mixed Content)', CYAN),
        ('05', 'AI & Giao đề', 'FreeLLMAPI / Gemini\n& tải Web/PDF/Word', INDIGO),
    ]
    for i, (num, title, desc, accent) in enumerate(cards):
        x0 = start_x + i * (card_w + gap)
        draw_round_rect(draw, (x0, y0, x0 + card_w, y1), radius=16, fill=(23, 33, 54), outline=(51, 65, 85), width=2)
        draw_round_rect(draw, (x0 + 18, y0 + 18, x0 + 58, y0 + 52), radius=8, fill=accent)
        draw.text((x0 + 27, y0 + 24), num, font=fonts.bold(18), fill=(255, 255, 255))
        draw.text((x0 + 18, y0 + 70), title, font=fonts.bold(19), fill=(255, 255, 255))
        for li, line in enumerate(desc.split('\n')):
            draw.text((x0 + 18, y0 + 112 + li * 28), line, font=fonts.reg(16), fill=(203, 213, 225))

    # Play CTA strip at bottom
    draw_round_rect(draw, (72, 540, 480, 620), radius=40, fill=BLUE)
    draw.polygon([(112, 562), (112, 598), (144, 580)], fill=(255, 255, 255))
    draw.text((164, 565), 'Xem hướng dẫn (00:48)', font=fonts.bold(24), fill=(255, 255, 255))

    draw.text((516, 569), 'Có phụ đề tiếng Việt (WebVTT) · Chuẩn WebM VP8 1280x720', font=fonts.reg(20), fill=(148, 163, 184))

    return img


def encode_webp_get_vp8(img: Image.Image, cwebp_bin: str, tmp_dir: str, idx: int, target_bytes: int) -> bytes:
    in_path = os.path.join(tmp_dir, f'f_{idx:04d}.ppm')
    out_path = os.path.join(tmp_dir, f'f_{idx:04d}.webp')
    img.save(in_path, format='PPM')
    subprocess.run(
        [cwebp_bin, '-quiet', '-size', str(target_bytes), '-m', '4', '-sharp_yuv', in_path, '-o', out_path],
        check=True
    )
    data = Path(out_path).read_bytes()
    os.remove(in_path)
    os.remove(out_path)

    if data[:4] != b'RIFF' or data[8:12] != b'WEBP':
        raise RuntimeError(f'File WebP không hợp lệ ở frame {idx}')

    pos = 12
    while pos + 8 <= len(data):
        fourcc = data[pos:pos + 4]
        chunk_sz = struct.unpack('<I', data[pos + 4:pos + 8])[0]
        payload = data[pos + 8:pos + 8 + chunk_sz]
        if fourcc == b'VP8 ':
            return payload
        pos += 8 + chunk_sz + (chunk_sz & 1)

    raise RuntimeError(f'Không tìm thấy chunk VP8 trong frame {idx}')


# --- EBML / WebM Muxer ---

def ebml_vint_size(size: int) -> bytes:
    if size < 0x7F:
        return bytes([0x80 | size])
    if size < 0x3FFF:
        return (0x4000 | size).to_bytes(2, 'big')
    if size < 0x1FFFFF:
        return (0x200000 | size).to_bytes(3, 'big')
    if size < 0x0FFFFFFF:
        return (0x10000000 | size).to_bytes(4, 'big')
    raise ValueError(f'Size quá lớn cho VINT 4-byte: {size}')


def ebml_uint_bytes(val: int) -> bytes:
    if val == 0:
        return b'\x00'
    length = max(1, (val.bit_length() + 7) // 8)
    return val.to_bytes(length, 'big')


def ebml_elem(elem_id: bytes, payload: bytes) -> bytes:
    return elem_id + ebml_vint_size(len(payload)) + payload


def ebml_uint(elem_id: bytes, val: int) -> bytes:
    return ebml_elem(elem_id, ebml_uint_bytes(val))


def ebml_str(elem_id: bytes, text: str) -> bytes:
    return ebml_elem(elem_id, text.encode('utf-8'))


def ebml_float64(elem_id: bytes, val: float) -> bytes:
    return ebml_elem(elem_id, struct.pack('>d', val))


def build_webm(frames: list[tuple[int, bytes]], total_duration_ms: int, frame_step_ms: int) -> bytes:
    # 1. EBML Header (DocType = "webm")
    ebml_header = ebml_elem(
        b'\x1a\x45\xdf\xa3',
        b''.join([
            ebml_uint(b'\x42\x86', 1),       # EBMLVersion
            ebml_uint(b'\x42\xf7', 1),       # EBMLReadVersion
            ebml_uint(b'\x42\xf2', 4),       # EBMLMaxIDLength
            ebml_uint(b'\x42\xf3', 8),       # EBMLMaxSizeLength
            ebml_str(b'\x42\x82', 'webm'),   # DocType
            ebml_uint(b'\x42\x87', 2),       # DocTypeVersion
            ebml_uint(b'\x42\x85', 2),       # DocTypeReadVersion
        ])
    )

    # 2. Segment -> Info
    info_elem = ebml_elem(
        b'\x15\x49\xa9\x66',
        b''.join([
            ebml_uint(b'\x2a\xd7\xb1', 1_000_000),  # TimecodeScale = 1ms
            ebml_str(b'\x4d\x80', 'vux-guide-muxer'),
            ebml_str(b'\x57\x41', 'vux-guide-muxer'),
            ebml_float64(b'\x44\x89', float(total_duration_ms)),
        ])
    )

    # 3. Segment -> Tracks (V_VP8 1280x720)
    video_settings = b''.join([
        ebml_uint(b'\xb0', WIDTH),
        ebml_uint(b'\xba', HEIGHT),
        ebml_uint(b'\x54\xb0', WIDTH),
        ebml_uint(b'\x54\xba', HEIGHT),
    ])
    track_entry = ebml_elem(
        b'\xae',
        b''.join([
            ebml_uint(b'\xd7', 1),                            # TrackNumber
            ebml_uint(b'\x73\xc5', 1),                        # TrackUID
            ebml_uint(b'\x83', 1),                            # TrackType: video
            ebml_uint(b'\x9c', 0),                            # FlagLacing: 0
            ebml_str(b'\x86', 'V_VP8'),                       # CodecID
            ebml_uint(b'\x23\xe3\x83', frame_step_ms * 1_000_000),  # DefaultDuration (ns)
            ebml_elem(b'\xe0', video_settings),               # Video
        ])
    )
    tracks_elem = ebml_elem(b'\x16\x54\xae\x6b', track_entry)

    # 4. Segment -> Clusters (every 10 frames = 3 seconds)
    cluster_size_frames = 10
    clusters_meta: list[tuple[int, bytes]] = []
    for i in range(0, len(frames), cluster_size_frames):
        batch = frames[i:i + cluster_size_frames]
        cluster_ts = batch[0][0]
        blocks = [ebml_uint(b'\xe7', cluster_ts)]
        for ts_ms, vp8_bytes in batch:
            rel_ms = ts_ms - cluster_ts
            simple_block_payload = b'\x81' + struct.pack('>h', rel_ms) + b'\x80' + vp8_bytes
            blocks.append(ebml_elem(b'\xa3', simple_block_payload))
        clusters_meta.append((cluster_ts, ebml_elem(b'\x1f\x43\xb6\x75', b''.join(blocks))))

    # 5. Compute offsets with SeekHead + Info + Tracks + Clusters + Cues
    def make_seekhead(info_pos: int, tracks_pos: int, cues_pos: int) -> bytes:
        def seek_entry(target_id: bytes, pos: int) -> bytes:
            return ebml_elem(
                b'\x4d\xbb',
                ebml_elem(b'\x53\xab', target_id) + ebml_uint(b'\x53\xac', pos)
            )

        return ebml_elem(
            b'\x11\x4d\x9b\x74',
            b''.join([
                seek_entry(b'\x15\x49\xa9\x66', info_pos),
                seek_entry(b'\x16\x54\xae\x6b', tracks_pos),
                seek_entry(b'\x1c\x53\xbb\x6b', cues_pos),
            ])
        )

    clusters_blob = b''.join(c for _, c in clusters_meta)
    seekhead_len = 0
    for _ in range(4):
        info_pos = seekhead_len
        tracks_pos = info_pos + len(info_elem)
        clusters_start = tracks_pos + len(tracks_elem)
        cues_pos = clusters_start + len(clusters_blob)
        candidate = make_seekhead(info_pos, tracks_pos, cues_pos)
        if len(candidate) == seekhead_len:
            break
        seekhead_len = len(candidate)

    seekhead_elem = make_seekhead(info_pos, tracks_pos, cues_pos)

    cue_points = []
    cur_cluster_offset = clusters_start
    for cluster_ts, cluster_bytes in clusters_meta:
        cue_track_pos = ebml_elem(
            b'\xb7',
            ebml_uint(b'\xf7', 1) + ebml_uint(b'\xf1', cur_cluster_offset)
        )
        cue_points.append(
            ebml_elem(b'\xbb', ebml_uint(b'\xb3', cluster_ts) + cue_track_pos)
        )
        cur_cluster_offset += len(cluster_bytes)

    cues_elem = ebml_elem(b'\x1c\x53\xbb\x6b', b''.join(cue_points))

    segment_payload = seekhead_elem + info_elem + tracks_elem + clusters_blob + cues_elem
    segment_elem = ebml_elem(b'\x18\x53\x80\x67', segment_payload)
    return ebml_header + segment_elem


def write_vtt(out_path: Path) -> None:
    vtt = """WEBVTT

00:00.000 --> 00:09.000
Chương 1: Tự học một mình hoặc gửi link #share=v1?
Không cần nhập URL Server — chọn Web Độc lập và vào làm ngay!

00:09.000 --> 00:18.000
Chương 2: Học sinh lấy URL ở đâu? Mở Link Phòng học ?server=...
từ Giáo viên để Vux tự động điền URL và kết nối 1 chạm.

00:18.000 --> 00:30.000
Chương 3: Giáo viên chạy pnpm run online-server lấy link .lhr.life,
hoặc Deploy lên Render.com để nhận URL cố định chạy 24/7.

00:30.000 --> 00:39.000
Chương 4: Dùng Wi-Fi phòng máy? Chạy node server.js rồi mở thẳng
http://<IP-máy-GV>:3456 — không dán http://192.168... vào trang https://.

00:39.000 --> 00:48.000
Chương 5: Cấu hình Base URL AI (http://localhost:3001/v1 hoặc Gemini),
tải đề Web / PDF / Word và bấm Giao đề gửi cho cả lớp!
"""
    out_path.write_text(vtt, encoding='utf-8')


def main() -> None:
    PUBLIC_DIR.mkdir(parents=True, exist_ok=True)
    cwebp_bin = find_cwebp()
    fonts = Fonts()

    frame_count = TOTAL_DURATION_MS // FRAME_STEP_MS
    frames: list[tuple[int, bytes]] = []

    with tempfile.TemporaryDirectory(prefix='vux-guide-') as tmp_dir:
        # 1. Poster WebP
        poster_img = render_poster(fonts)
        poster_ppm = os.path.join(tmp_dir, 'poster.ppm')
        poster_out = PUBLIC_DIR / 'huong-dan-poster.webp'
        poster_img.save(poster_ppm, format='PPM')
        subprocess.run(
            [cwebp_bin, '-quiet', '-q', '88', '-m', '6', poster_ppm, '-o', str(poster_out)],
            check=True
        )

        # 2. Video frames -> VP8 -> WebM
        for i in range(frame_count):
            t_ms = i * FRAME_STEP_MS
            img = render_frame(t_ms, fonts)
            vp8 = encode_webp_get_vp8(img, cwebp_bin, tmp_dir, i, FRAME_TARGET_BYTES)
            frames.append((t_ms, vp8))

    webm_bytes = build_webm(frames, TOTAL_DURATION_MS, FRAME_STEP_MS)
    webm_out = PUBLIC_DIR / 'huong-dan-ket-noi.webm'
    webm_out.write_bytes(webm_bytes)

    # 3. Subtitles VTT
    vtt_out = PUBLIC_DIR / 'huong-dan-ket-noi.vtt'
    write_vtt(vtt_out)

    print(
        f'Built guide assets:\n'
        f'  - {webm_out} ({len(webm_bytes):,} bytes, {len(frames)} frames, {TOTAL_DURATION_MS / 1000:.1f}s)\n'
        f'  - {poster_out} ({poster_out.stat().st_size:,} bytes)\n'
        f'  - {vtt_out} ({vtt_out.stat().st_size:,} bytes)'
    )


if __name__ == '__main__':
    main()
