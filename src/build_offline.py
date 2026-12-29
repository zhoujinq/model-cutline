"""模型斩杀线 离线版构建：把已构建的 index.html 里的外部资源（字体 woff2、厂商 logo svg）
以及全部时光机周快照内联成单文件 offline/model-cutline-offline.html，双击即可完全离线打开。

用法：先跑 build_site_v2.py 生成 index.html，再跑本脚本。
"""
import base64
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = os.path.join(ROOT, 'index.html')
OUT_DIR = os.path.join(ROOT, 'offline')
OUT = os.path.join(OUT_DIR, 'model-cutline-offline.html')

MIME = {'.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png',
        '.jpg': 'image/jpeg', '.webp': 'image/webp'}

ASSET_RE = re.compile(r'assets/[A-Za-z0-9_\-./]+')
DATA_LINE_RE = re.compile(r'^(?:<script>)?window\.__(?:DATA|TM|ASSETS)__\s*=\s*\{.*\};(?:</script>)?\s*$', re.M)
TM_LINE_RE = re.compile(r'^window\.__TM__\s*=\s*\{.*\};\s*$', re.M)


def script_json(value):
    return (json.dumps(value, ensure_ascii=False, separators=(',', ':'), allow_nan=False)
            .replace('<', r'\u003c')
            .replace('\u2028', r'\u2028')
            .replace('\u2029', r'\u2029'))


def data_uri(rel):
    path = os.path.realpath(os.path.join(ROOT, rel.replace('/', os.sep)))
    asset_dir = os.path.realpath(os.path.join(ROOT, 'assets'))
    try:
        if os.path.commonpath((asset_dir, path)) != asset_dir:
            return None
    except ValueError:
        return None
    ext = os.path.splitext(path)[1].lower()
    if ext not in MIME or not os.path.isfile(path):
        return None
    with open(path, 'rb') as f:
        raw = f.read()
    if ext == '.svg':
        raw = raw.replace(b'\r\n', b'\n')
    return 'data:%s;base64,%s' % (MIME[ext], base64.b64encode(raw).decode('ascii'))


def full_tm_line():
    tm_dir = os.path.join(ROOT, 'timemachine')
    idx_path = os.path.join(tm_dir, 'index.json')
    tm = {'index': [], 'weeks': {}}
    if os.path.exists(idx_path):
        with open(idx_path, encoding='utf-8') as f:
            idx = json.load(f)
        tm['index'] = idx['weeks'] if isinstance(idx, dict) else idx
        for w in tm['index']:
            with open(os.path.join(ROOT, w['file'].replace('/', os.sep)), encoding='utf-8') as f:
                tm['weeks'][w['week']] = json.load(f)
    return 'window.__TM__ = %s;' % script_json(tm)


def main():
    if not os.path.exists(SRC):
        print('ERR: index.html 不存在，先跑 src/build_site_v2.py')
        sys.exit(1)
    with open(SRC, encoding='utf-8', newline='') as f:
        html = f.read().replace('\r\n', '\n')

    if TM_LINE_RE.search(html):
        html = TM_LINE_RE.sub(lambda _m: full_tm_line(), html, count=1)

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

    data_refs = sorted(set(ASSET_RE.findall('\n'.join(blobs))))
    asset_map = {}
    for rel in data_refs:
        uri = data_uri(rel)
        if uri is None:
            missing.append(rel)
            continue
        asset_map[rel] = uri

    for i, blob in enumerate(blobs):
        if 'window.__ASSETS__' in blob:
            blob = '<script>window.__ASSETS__ = %s;</script>' % script_json(asset_map)
        masked = masked.replace('\x00TM%d\x00' % i, blob)
    html = masked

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
        with open(dest, 'w', encoding='utf-8') as f:
            f.write(html)
        print('offline: %s' % os.path.relpath(dest, ROOT))
    print('静态内联 %d 处、映射 %d 个数据区资源、%d missing、size %.0f KB' % (
        inlined, len(asset_map), len(missing), os.path.getsize(OUT) / 1024))
    if missing:
        print('WARN missing: %s' % ', '.join(sorted(set(missing))))


if __name__ == '__main__':
    main()
