"""模型斩杀线 离线版构建：把已构建的 index.html 里的外部资源（字体 woff2、厂商 logo svg）
内联成 data URI，产出单文件 offline/model-cutline-offline.html，双击即可离线打开，
也方便直接发给朋友（无需服务器、无需联网加载资源）。

用法：先跑 build_site_v2.py 生成 index.html，再跑本脚本。
口径与视觉不改：只做资源内联，页面结构/脚本/数据一字不动。

v2.19.0：数据区（window.__DATA__ / window.__TM__）里的 logo 路径不再逐处内联——18 周历史
快照让同一张 svg 出现两千多次，逐处内联会把离线版撑到 9 MB。改为：
  · 静态区（CSS @font-face、模板里的静态引用）仍逐处内联成 data URI；
  · 数据区里的每个不同路径只内联一次，写进 window.__ASSETS__ 映射，由 app.js 的 assetSrc() 取用。
"""
import base64
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ASSETS_ROOT = os.path.realpath(os.path.join(ROOT, 'assets'))
SRC = os.path.join(ROOT, 'index.html')
OUT_DIR = os.path.join(ROOT, 'offline')
OUT = os.path.join(OUT_DIR, 'model-cutline-offline.html')  # 稳定文件名，供固定链接引用

MIME = {'.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png',
        '.jpg': 'image/jpeg', '.webp': 'image/webp'}

ASSET_RE = re.compile(r'assets/[A-Za-z0-9_\-./]+')
# 数据赋值各占一行（build_site_v2.py 用 separators=(',',':') 压成单行），整行摘出来当数据区
DATA_LINE_RE = re.compile(r'^window\.__(?:DATA|TM)__\s*=\s*\{.*\};\s*$', re.M)
MODULE_ANCHOR = '<script type="module">'


def data_uri(rel):
    path = os.path.realpath(os.path.join(ROOT, rel.replace('/', os.sep)))
    try:
        if os.path.commonpath([ASSETS_ROOT, path]) != ASSETS_ROOT:
            return None
    except ValueError:
        return None
    ext = os.path.splitext(path)[1].lower()
    if ext not in MIME or not os.path.isfile(path):
        return None
    with open(path, 'rb') as f:
        raw = f.read()
    if ext == '.svg':
        raw = raw.replace(b'\r\n', b'\n')   # v2.19.0：SVG 统一 LF，base64 不随 autocrlf 漂移
    return 'data:%s;base64,%s' % (MIME[ext], base64.b64encode(raw).decode('ascii'))


def main():
    if not os.path.exists(SRC):
        print('ERR: index.html 不存在，先跑 src/build_site_v2.py')
        sys.exit(1)
    with open(SRC, encoding='utf-8', newline='') as f:
        html = f.read().replace('\r\n', '\n')

    # 1) 摘出数据区（不逐处内联），静态区照旧逐处内联；按路径从长到短替换，防前缀串改
    blobs = []

    def mask(m):
        blobs.append(m.group(0))
        return '\x00TM%d\x00' % (len(blobs) - 1)

    masked = DATA_LINE_RE.sub(mask, html)
    static_refs = sorted(set(ASSET_RE.findall(masked)), key=lambda r: (-len(r), r))
    inlined, missing = 0, []
    for rel in static_refs:
        uri = data_uri(rel)
        if uri is None:
            missing.append(rel)
            continue
        masked = masked.replace(rel, uri)
        inlined += 1

    # 2) 数据区里出现过的每个不同路径 → 一次性映射
    data_refs = sorted(set(ASSET_RE.findall('\n'.join(blobs))))
    asset_map = {}
    for rel in data_refs:
        uri = data_uri(rel)
        if uri is None:
            missing.append(rel)
            continue
        asset_map[rel] = uri

    for i, blob in enumerate(blobs):
        masked = masked.replace('\x00TM%d\x00' % i, blob)
    html = masked

    # 3) 映射必须在 app.js 之前就位（app.js 在模块脚本里，模块脚本是 defer 的）
    if asset_map:
        if MODULE_ANCHOR not in html:
            print('ERR: 找不到 %s，无法注入资源映射' % MODULE_ANCHOR)
            sys.exit(1)
        assets_json = (json.dumps(asset_map, ensure_ascii=False)
                       .replace('</', '<\\/')
                       .replace('<!--', '\\u003c!--'))
        shim = '<script>window.__ASSETS__ = %s;</script>\n' % assets_json
        html = html.replace(MODULE_ANCHOR, shim + MODULE_ANCHOR, 1)

    left = sorted(set(ASSET_RE.findall(html)))
    bad = [r for r in left if r not in asset_map]
    if bad:
        print('ERR: 仍有未内联的本地资源: %s' % ', '.join(bad))
        sys.exit(1)

    os.makedirs(OUT_DIR, exist_ok=True)
    vm = re.search(r'<span class="ver num">(v\d+\.\d+\.\d+)</span>', html)
    version = vm.group(1) if vm else 'unknown-version'
    outputs = [os.path.join(OUT_DIR, 'model-cutline-%s-offline.html' % version), OUT]
    for dest in outputs:
        with open(dest, 'w', encoding='utf-8') as f:   # 平台默认换行：与各平台 git checkout 一致，保证重建与入库文件逐字节一致
            f.write(html)
        print('offline: %s' % dest)
    print('静态内联 %d 处、映射 %d 个数据区资源、%d missing、size %.0f KB' % (
        inlined, len(asset_map), len(missing), os.path.getsize(OUT) / 1024))
    if missing:
        print('WARN missing: %s' % ', '.join(sorted(set(missing))))


if __name__ == '__main__':
    main()
