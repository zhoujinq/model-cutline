"""模型斩杀线 离线版构建：把已构建的 index.html 里的外部资源（字体 woff2、厂商 logo svg）
全部内联成 data URI，产出单文件 offline/model-cutline-offline.html，双击即可离线打开，
也方便直接发给朋友（无需服务器、无需联网加载资源）。

用法：先跑 build_site_v2.py 生成 index.html，再跑本脚本。
口径与视觉不改：只做资源内联，页面结构/脚本/数据一字不动。
"""
import base64
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = os.path.join(ROOT, 'index.html')
OUT_DIR = os.path.join(ROOT, 'offline')
OUT = os.path.join(OUT_DIR, 'model-cutline-offline.html')  # 稳定文件名，供固定链接引用

MIME = {'.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png',
        '.jpg': 'image/jpeg', '.webp': 'image/webp'}


def data_uri(rel):
    path = os.path.join(ROOT, rel.replace('/', os.sep))
    ext = os.path.splitext(path)[1].lower()
    if ext not in MIME or not os.path.exists(path):
        return None
    with open(path, 'rb') as f:
        return 'data:%s;base64,%s' % (MIME[ext], base64.b64encode(f.read()).decode('ascii'))


def main():
    if not os.path.exists(SRC):
        print('ERR: index.html 不存在，先跑 src/build_site_v2.py')
        sys.exit(1)
    with open(SRC, encoding='utf-8') as f:
        html = f.read()

    refs = sorted(set(re.findall(r'assets/[A-Za-z0-9_\-./]+', html)))
    inlined, missing = 0, []
    for rel in refs:
        uri = data_uri(rel)
        if uri is None:
            missing.append(rel)
            continue
        html = html.replace(rel, uri)
        inlined += 1

    left = sorted(set(re.findall(r'assets/[A-Za-z0-9_\-./]+', html)))
    if left:
        print('ERR: 仍有未内联的本地资源: %s' % ', '.join(left))
        sys.exit(1)

    os.makedirs(OUT_DIR, exist_ok=True)
    vm = re.search(r'<span class="ver num">(v\d+\.\d+\.\d+)</span>', html)
    version = vm.group(1) if vm else 'unknown-version'
    outputs = [os.path.join(OUT_DIR, 'model-cutline-%s-offline.html' % version), OUT]
    for dest in outputs:
        with open(dest, 'w', encoding='utf-8') as f:
            f.write(html)
        print('offline: %s' % dest)
    print('inlined %d assets, %d missing, size %.0f KB' % (inlined, len(missing), os.path.getsize(OUT) / 1024))
    if missing:
        print('WARN missing: %s' % ', '.join(missing))


if __name__ == '__main__':
    main()
