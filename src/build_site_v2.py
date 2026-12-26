"""模板 + core.js + app.js + latest.json -> 仓库根 index.html。
JSON 注入转义 '</'、'<!--' 与 U+2028/U+2029，杜绝 </script> 截断与 HTML 注释逃逸；
模板占位符单次扫描替换，杜绝注入内容命中后续占位符。"""
import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def _read(name):
    # v2.19.0：统一 LF 读入，产物不受 git core.autocrlf 影响（重建可逐字节复现）
    with open(os.path.join(HERE, name), encoding='utf-8', newline='') as f:
        return f.read().replace('\r\n', '\n')


def safe_json_for_script(obj):
    """序列化为可安全内嵌进 <script> 的单行 JSON。"""
    return (json.dumps(obj, ensure_ascii=False, separators=(',', ':'))
            .replace('</', '<\\/')
            .replace('<!--', '\\u003c!--')
            .replace('\u2028', '\\u2028')
            .replace('\u2029', '\\u2029'))


def render_template(tpl, replacements):
    """单次扫描替换全部占位符，避免已注入的 JSON/JS 文本被后续 replace 二次篡改。"""
    pattern = re.compile('|'.join(re.escape(k) for k in replacements))
    return pattern.sub(lambda m: replacements[m.group(0)], tpl)


def build_site():
    tpl = _read('_template_v2.html')
    core = _read('core.js')
    app = _read('app.js')
    with open(os.path.join(HERE, 'data', 'latest.json'), encoding='utf-8') as f:
        data = json.load(f)
    blob = safe_json_for_script(data)

    # v2.19.0 斩杀镜时光机：timemachine/index.json + 每周 JSON 一起注入（离线单文件也能用）
    tm_dir = os.path.join(ROOT, 'timemachine')
    tm_index_path = os.path.join(tm_dir, 'index.json')
    tm = {'index': [], 'weeks': {}}
    if os.path.exists(tm_index_path):
        with open(tm_index_path, encoding='utf-8') as f:
            idx = json.load(f)
        # index.json 形如 {"board":..., "weeks":[...], "count":N}；兼容纯列表
        tm['index'] = idx['weeks'] if isinstance(idx, dict) else idx
        for w in tm['index']:
            with open(os.path.join(ROOT, w['file'].replace('/', os.sep)), encoding='utf-8') as f:
                tm['weeks'][w['week']] = json.load(f)
    tm_blob = safe_json_for_script(tm)

    m = data['meta']
    s = m['stamp']
    snap = '%s-%s-%s %s:%s UTC' % (s[0:4], s[4:6], s[6:8], s[9:11], s[11:13])
    day = '%s-%s-%s' % (s[0:4], s[4:6], s[6:8])
    # 网页标题按「版本号-快照日期」命名（v2.12.0 起），随每周快照自动更新，不手写。
    out = render_template(tpl, {
        '__DATA_JSON__': blob,
        '__TM_JSON__': tm_blob,
        '__CORE__': core,
        '__APP__': app,
        '__VER__': m['version'],
        '__STAMPDATE__': s[0:8],
        '__AAV__': 'v' + m['sources']['aa_board'].get('index_version', '5.0.2'),
        '__AIHOT_DATE__': day,
        '__SNAP__': snap,
        '__NCFG__': str(m['counts']['aa_universe']),
        '__NMODEL__': str(m['counts']['aa_unique_models']),
        '__NAPI__': str(m['counts']['api_configs']),
        '__NBOARD__': str(m['counts']['aa_board']),
        '__NTM__': str(len(tm['index'])),
        '__NAIHOT__': str(m['counts']['aihot']),
    })
    dest = os.path.join(ROOT, 'index.html')
    with open(dest, 'w', encoding='utf-8') as f:   # 平台默认换行：与各平台 git checkout 一致，保证重建与入库文件逐字节一致
        f.write(out)
    print('index.html %d bytes <- snapshot %s；时光机 %d 周（%.0f KB）' % (
        len(out.encode('utf-8')), data['meta']['stamp'], len(tm['index']), len(tm_blob) / 1024))
    return dest


if __name__ == '__main__':
    build_site()
