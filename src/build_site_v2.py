"""模板 + core.js + app.js + latest.json -> 仓库根 index.html。
JSON 注入转义 '</' 为 '<\\/'，杜绝 </script> 截断（v1 review 问题）。"""
import json, os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

def _read(name):
    # v2.19.0：统一 LF 读入，产物不受 git core.autocrlf 影响（重建可逐字节复现）
    with open(os.path.join(HERE, name), encoding='utf-8', newline='') as f:
        return f.read().replace('\r\n', '\n')


tpl = _read('_template_v2.html')
core = _read('core.js')
app = _read('app.js')
with open(os.path.join(HERE, 'data', 'latest.json'), encoding='utf-8') as f:
    data = json.load(f)
blob = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')

# v2.19.0 斩杀镜时光机：timemachine/index.json + 每周 JSON 一起注入（离线单文件也能用）
TM_DIR = os.path.join(ROOT, 'timemachine')
tm_index_path = os.path.join(TM_DIR, 'index.json')
tm = {'index': [], 'weeks': {}}
if os.path.exists(tm_index_path):
    with open(tm_index_path, encoding='utf-8') as f:
        idx = json.load(f)
    # index.json 形如 {"board":..., "weeks":[...], "count":N}；兼容纯列表
    tm['index'] = idx['weeks'] if isinstance(idx, dict) else idx
    for w in tm['index']:
        with open(os.path.join(ROOT, w['file'].replace('/', os.sep)), encoding='utf-8') as f:
            tm['weeks'][w['week']] = json.load(f)
tm_blob = json.dumps(tm, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')

m = data['meta']
s = m['stamp']
snap = '%s-%s-%s %s:%s UTC' % (s[0:4], s[4:6], s[6:8], s[9:11], s[11:13])
day = '%s-%s-%s' % (s[0:4], s[4:6], s[6:8])
# 网页标题按「版本号-快照日期」命名（v2.12.0 起），随每周快照自动更新，不手写。
out = (tpl.replace('__DATA_JSON__', blob).replace('__TM_JSON__', tm_blob)
       .replace('__CORE__', core).replace('__APP__', app)
       .replace('__VER__', m['version']).replace('__STAMPDATE__', s[0:8])
       .replace('__AAV__', 'v' + m['sources']['aa_board'].get('index_version', '5.0.2'))
       .replace('__AIHOT_DATE__', day).replace('__SNAP__', snap)
       .replace('__NCFG__', str(m['counts']['aa_universe']))
       .replace('__NMODEL__', str(m['counts']['aa_unique_models']))
       .replace('__NAPI__', str(m['counts']['api_configs']))
       .replace('__NBOARD__', str(m['counts']['aa_board']))
       .replace('__NTM__', str(len(tm['index'])))
       .replace('__NAIHOT__', str(m['counts']['aihot'])))
dest = os.path.join(ROOT, 'index.html')
with open(dest, 'w', encoding='utf-8') as f:   # 平台默认换行：与各平台 git checkout 一致，保证重建与入库文件逐字节一致
    f.write(out)
print('index.html %d bytes <- snapshot %s；时光机 %d 周（%.0f KB）' % (
    len(out.encode('utf-8')), data['meta']['stamp'], len(tm['index']), len(tm_blob) / 1024))