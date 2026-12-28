#!/usr/bin/env python3
"""生成「毛子个人博客」桌面软件图标（macOS .icns / Windows .ico / 渲染端 PNG）。

依赖：Pillow、numpy；macOS 上额外使用系统自带的 iconutil 生成 .icns。
用法：python3 scripts/make_icon.py
"""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / 'app' / 'assets'
ASSETS.mkdir(parents=True, exist_ok=True)
WORK = 2048  # 先按 2 倍尺寸绘制，再缩小以获得平滑边缘
FINAL = 1024


def rounded_mask(size, box, radius):
    mask = Image.new('L', (size, size), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle(box, radius=radius, fill=255)
    return mask


def make_master():
    # 垂直渐变背景
    top = np.array([31, 26, 21], dtype=np.float32)
    bottom = np.array([12, 10, 8], dtype=np.float32)
    grad = np.zeros((WORK, WORK, 3), dtype=np.float32)
    for y in range(WORK):
        f = y / (WORK - 1)
        grad[y, :, :] = top * (1 - f) + bottom * f
    # 轻微暖色径向光晕
    yy, xx = np.mgrid[0:WORK, 0:WORK].astype(np.float32)
    dist = np.sqrt((xx - WORK * 0.5) ** 2 + (yy - WORK * 0.42) ** 2) / (WORK * 0.55)
    glow = np.clip(1 - dist, 0, 1) ** 2
    grad += glow[:, :, None] * np.array([26, 18, 9], dtype=np.float32)
    rng = np.random.default_rng(7)
    grad += rng.normal(0, 1.15, (WORK, WORK, 1)).astype(np.float32)
    bg = Image.fromarray(np.clip(grad, 0, 255).astype(np.uint8), 'RGB').convert('RGBA')

    margin = 168
    radius = 430
    mask = rounded_mask(WORK, (margin, margin, WORK - margin, WORK - margin), radius)
    img = Image.new('RGBA', (WORK, WORK), (0, 0, 0, 0))
    img.paste(bg, (0, 0), mask)

    d = ImageDraw.Draw(img)
    # 细金边与内描边
    d.rounded_rectangle((margin, margin, WORK - margin, WORK - margin), radius=radius, outline=(178, 142, 88, 235), width=10)
    inset = margin + 44
    d.rounded_rectangle((inset, inset, WORK - inset, WORK - inset), radius=radius - 40, outline=(201, 163, 107, 55), width=4)

    cx, cy = WORK // 2, 900
    cream = (239, 228, 210, 255)
    gold = (201, 163, 107, 255)
    # 相机光圈标识
    d.ellipse((cx - 442, cy - 442, cx + 442, cy + 442), outline=cream, width=46)
    d.ellipse((cx - 312, cy - 312, cx + 312, cy + 312), outline=gold, width=30)
    d.ellipse((cx - 112, cy - 112, cx + 112, cy + 112), fill=gold)
    # 四个方向的刻度
    for dx, dy in ((0, -1), (0, 1), (-1, 0), (1, 0)):
        x1, y1 = cx + dx * 486, cy + dy * 486
        x2, y2 = cx + dx * 552, cy + dy * 552
        d.line((x1, y1, x2, y2), fill=gold, width=26)
        d.ellipse((x2 - 13, y2 - 13, x2 + 13, y2 + 13), fill=gold)
    # 镜头高光
    d.arc((cx - 370, cy - 370, cx + 370, cy + 370), start=196, end=252, fill=(255, 245, 226, 140), width=18)

    # 中文品牌字
    font_path = '/System/Library/Fonts/Supplemental/Songti.ttc'
    if not Path(font_path).exists():
        font_path = '/System/Library/Fonts/Supplemental/Baskerville.ttc'
    try:
        font = ImageFont.truetype(font_path, 280, index=0)
    except Exception:
        font = ImageFont.load_default()
    d.text((cx, 1640), '毛子', font=font, fill=(229, 206, 167, 255), anchor='mm', stroke_width=0)
    # 英文小字
    try:
        latin = ImageFont.truetype('/System/Library/Fonts/Avenir Next.ttc', 44, index=0)
    except Exception:
        latin = ImageFont.load_default()
    text = 'M A O Z I   P H O T O G R A P H Y'
    d.text((cx, 1800), text, font=latin, fill=(201, 163, 107, 190), anchor='mm')

    # 轻微整体高光
    shine = Image.new('RGBA', (WORK, WORK), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shine)
    sd.ellipse((-WORK * 0.25, -WORK * 0.55, WORK * 0.85, WORK * 0.28), fill=(255, 240, 215, 14))
    shine = shine.filter(ImageFilter.GaussianBlur(80))
    img = Image.alpha_composite(img, Image.composite(shine, Image.new('RGBA', (WORK, WORK), (0, 0, 0, 0)), mask))
    return img.resize((FINAL, FINAL), Image.LANCZOS)


def main():
    master = make_master()
    master.save(ASSETS / 'icon-1024.png')
    master.resize((512, 512), Image.LANCZOS).save(ASSETS / 'icon.png')

    # Windows ICO
    try:
        master.save(ASSETS / 'icon.ico', format='ICO', sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    except Exception as exc:  # pragma: no cover
        print('ICO 生成失败（非 macOS 打包可忽略）:', exc, file=sys.stderr)

    # macOS ICNS
    if shutil.which('iconutil'):
        with tempfile.TemporaryDirectory(prefix='maozi-icon-') as tmp:
            iconset = Path(tmp) / 'Maozi.iconset'
            iconset.mkdir()
            sizes = [
                ('icon_16x16.png', 16), ('icon_16x16@2x.png', 32),
                ('icon_32x32.png', 32), ('icon_32x32@2x.png', 64),
                ('icon_128x128.png', 128), ('icon_128x128@2x.png', 256),
                ('icon_256x256.png', 256), ('icon_256x256@2x.png', 512),
                ('icon_512x512.png', 512), ('icon_512x512@2x.png', 1024),
            ]
            for name, size in sizes:
                master.resize((size, size), Image.LANCZOS).save(iconset / name)
            subprocess.run(['iconutil', '-c', 'icns', str(iconset), '-o', str(ASSETS / 'icon.icns')], check=True)
    else:
        print('未找到 iconutil，跳过 .icns 生成（仅影响 macOS 打包）。', file=sys.stderr)
    print('图标已生成：', ', '.join(sorted(p.name for p in ASSETS.glob('icon*'))))


if __name__ == '__main__':
    main()
