#!/usr/bin/env python3
"""为「毛子个人博客」前端生成离线字体子集。

与最初版本只收集页面当时用到的字符不同，本脚本额外加入 GB2312 全部
6763 个汉字和常用中英文标点，保证客户以后通过管理软件新增作品、手记、
签名时，绝大多数中文仍使用设计字体，而不是回退到系统宋体。

需要联网（访问 Google Fonts）。生成的 woff2 与 fonts.css 写入
app/site/fonts/，运行时不依赖网络。

用法：python3 scripts/build_fonts.py
"""
import re
import string
import subprocess
import time
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / 'app' / 'site'
FONT_DIR = SITE / 'fonts'
UA = ('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Chrome/125.0 Safari/537.36')

FILES = ['index.html', 'styles.css', 'main.js', 'content.js']
LATIN = [
    ('Bodoni Moda', 'ital,opsz,wght@0,6..96,400..900;1,6..96,400..900'),
    ('Manrope', 'wght@400;500;600;700'),
]
CJK = [
    ('Noto Serif SC', 'wght@300;400;500;600', 'noto-serif-sc'),
    ('Noto Sans SC', 'wght@300;400;500', 'noto-sans-sc'),
    ('Ma Shan Zheng', 'wght@400', 'ma-shan-zheng'),
]
CHUNK_SIZE = 520
EXTRA_PUNCT = '，。、；：？！“”‘’（）《》〈〉【】〔〕…—–·～￥¥°′″×÷≤≥→←↑↓↗↙↘↖•'


def fetch(url, binary=False, tries=4):
    last = None
    for attempt in range(tries):
        try:
            proc = subprocess.run(
                ['curl', '-fsSL', '--max-time', '60', '-A', UA, url],
                capture_output=True, timeout=75,
            )
            if proc.returncode != 0 or not proc.stdout:
                raise RuntimeError(proc.stderr.decode('utf-8', 'replace')[:200] or f'curl exit {proc.returncode}')
            return proc.stdout if binary else proc.stdout.decode('utf-8')
        except Exception as exc:  # noqa: BLE001
            last = exc
            time.sleep(1.2 * (attempt + 1))
    raise RuntimeError(f'Failed {url[:140]}...: {last}')


def parse_blocks(css):
    out = []
    for block in re.findall(r'@font-face\s*\{(.*?)\}', css, re.S):
        props = {}
        for key, val in re.findall(r'([\w-]+)\s*:\s*([^;]+);', block):
            props[key.strip()] = val.strip()
        m = re.search(r'url\((https://[^)]+)\)', props.get('src', ''))
        if m:
            props['url'] = m.group(1)
            out.append(props)
    return out


def slugify(name):
    return re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')


def gb2312_hanzi():
    chars = []
    for hi in range(0xB0, 0xF8):
        for lo in range(0xA1, 0xFF):
            try:
                chars.append(bytes([hi, lo]).decode('gb2312'))
            except UnicodeDecodeError:
                pass
    return chars


def build():
    FONT_DIR.mkdir(parents=True, exist_ok=True)
    for old in FONT_DIR.glob('*.woff2'):
        old.unlink()

    corpus = []
    for rel in FILES:
        p = SITE / rel
        if p.exists():
            corpus.append(p.read_text(encoding='utf-8'))
    corpus.append(''.join(gb2312_hanzi()))
    corpus.append(string.printable)
    corpus.append(EXTRA_PUNCT)
    text = ''.join(corpus)
    chars = sorted(set(ch for ch in text if ch not in '\r\n\t' and (ch.isprintable() or ch == ' ')))
    cjk_count = sum(1 for c in chars if '\u4e00' <= c <= '\u9fff')
    print(f'[fonts] 基础文件 {len(FILES)} 个 + GB2312 6763 字；唯一字符 {len(chars)}（其中汉字 {cjk_count}）')

    out_css = ['/* Local font faces — generated subsets, self-hosted for offline use. */\n']
    url_map = {}
    file_index = [0]

    def local_file(url, base):
        if url in url_map:
            return url_map[url]
        file_index[0] += 1
        filename = f'{base}-{file_index[0]}.woff2'
        data = fetch(url, binary=True)
        if len(data) < 500:
            raise RuntimeError(f'Font file unexpectedly small: {url}')
        (FONT_DIR / filename).write_bytes(data)
        url_map[url] = filename
        return filename

    def emit(block, filename):
        family = block.get('font-family', '').strip().strip("'\"")
        style = block.get('font-style', 'normal')
        weight = block.get('font-weight', '400')
        ur = block.get('unicode-range', '')
        out_css.append('@font-face {\n')
        out_css.append(f"  font-family: '{family}';\n")
        out_css.append(f'  font-style: {style};\n')
        out_css.append(f'  font-weight: {weight};\n')
        out_css.append('  font-display: swap;\n')
        out_css.append(f"  src: url('./{filename}') format('woff2');\n")
        if ur:
            out_css.append(f'  unicode-range: {ur};\n')
        out_css.append('}\n')

    for family, axes in LATIN:
        query = urllib.parse.urlencode({'family': f'{family}:{axes}', 'display': 'swap'})
        blocks = parse_blocks(fetch('https://fonts.googleapis.com/css2?' + query))
        chosen = [b for b in blocks if 'U+0000-00FF' in b.get('unicode-range', '')] or blocks[-2:]
        for b in chosen:
            fname = local_file(b['url'], slugify(family) + '-latin')
            b2 = dict(b)
            b2['unicode-range'] = ''
            emit(b2, fname)
        print(f'[fonts] latin {family}: {len(chosen)} blocks，累计文件 {file_index[0]}')

    chunks = [''.join(chars[i:i + CHUNK_SIZE]) for i in range(0, len(chars), CHUNK_SIZE)]
    for family, axes, slug in CJK:
        blocks_total = 0
        for ci, chunk in enumerate(chunks, 1):
            query = urllib.parse.urlencode({'family': f'{family}:{axes}', 'display': 'swap', 'text': chunk})
            url = 'https://fonts.googleapis.com/css2?' + query
            try:
                css = fetch(url)
            except Exception as exc:  # noqa: BLE001
                print(f'  !! chunk {ci} failed for {family}: {exc}; retrying with half chunk')
                half = max(60, len(chunk) // 2)
                for sub in [chunk[:half], chunk[half:]]:
                    q2 = urllib.parse.urlencode({'family': f'{family}:{axes}', 'display': 'swap', 'text': sub})
                    css2 = fetch('https://fonts.googleapis.com/css2?' + q2)
                    for b in parse_blocks(css2):
                        fname = local_file(b['url'], slug + '-cn')
                        emit(b, fname)
                        blocks_total += 1
                continue
            blocks = parse_blocks(css)
            if not blocks:
                raise RuntimeError(f'No @font-face returned for {family} chunk {ci}')
            for b in blocks:
                fname = local_file(b['url'], slug + '-cn')
                emit(b, fname)
                blocks_total += 1
        print(f'[fonts] cjk {family}: {blocks_total} blocks across {len(chunks)} chunk(s)，累计文件 {file_index[0]}')

    (FONT_DIR / 'fonts.css').write_text(''.join(out_css), encoding='utf-8')
    size = sum(p.stat().st_size for p in FONT_DIR.glob('*.woff2'))
    print(f'[fonts] 完成：{file_index[0]} 个 woff2，共 {size / 1024 / 1024:.2f} MB，fonts.css {((FONT_DIR / "fonts.css").stat().st_size / 1024):.1f} KB')


if __name__ == '__main__':
    build()
