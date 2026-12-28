"""模板 + core.js + app.js + latest.json -> 仓库根 index.html。
内嵌 JSON 转义小于号，模板仅替换一次，避免数据被当作标签或模板标记。"""
import html, json, os, re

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


def script_json(value):
    return (json.dumps(value, ensure_ascii=False, separators=(',', ':'), allow_nan=False)
            .replace('<', r'\u003c')
            .replace('\u2028', r'\u2028')
            .replace('\u2029', r'\u2029'))


blob = script_json(data)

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
tm_blob = script_json(tm)
m = data['meta']
s = m['stamp']
snap = '%s-%s-%s %s:%s UTC' % (s[0:4], s[4:6], s[6:8], s[9:11], s[11:13])
day = '%s-%s-%s' % (s[0:4], s[4:6], s[6:8])
# 网页标题按「版本号-快照日期」命名（v2.12.0 起），随每周快照自动更新，不手写。
sources = m['sources']
ah = sources.get('aihot') or {}
audit = m.get('robustness') or {}
stale = 'stale/fallback' in (ah.get('status'), audit.get('aihot_status'))
ah_date = ah.get('snapshot') or audit.get('aihot_snapshot')
if stale and not ah_date:
    raise ValueError('AIHOT 回退数据缺少原始快照日期')
aa_version = 'v' + sources['aa_board']['index_version']
index_sources = (audit.get('aa') or {}).get('index_sources') or {}
prior_count = len(index_sources.get('prior_slugs', []))
aa_note = ''
if prior_count:
    prior_date = index_sources['prior_date']
    prior_version = 'v' + index_sources['prior_version']
    aa_note = (f"{day} 的 {aa_version} 存档可核实 {index_sources['verified']} 个配置，"
               f"另 {prior_count} 个配置沿用 {prior_date} 的 {prior_version} 分数。"
               f"成本、速度与每任务时间沿用 {prior_date}。")
    aa_version += ' + ' + prior_version
counts = m['counts']
values = {
    '__VER__': m['version'], '__STAMPDATE__': s[:8], '__SNAP__': snap,
    '__AAV__': aa_version, '__AA_NOTE__': aa_note,
    '__AIHOT_DATE__': ah_date or day, '__AIHOT_STATUS__': '沿用 ' if stale else '',
    '__AIHOT_FLAG__': '（stale/fallback）' if stale else '',
    '__NCFG__': counts['aa_universe'], '__NMODEL__': counts['aa_unique_models'], '__NAPI__': counts['api_configs'],
    '__NBOARD__': counts['aa_board'], '__NTM__': len(tm['index']), '__NAIHOT__': counts['aihot'],
}
slots = {k: html.escape(str(v)) for k, v in values.items()}
slots.update(__DATA_JSON__=blob, __TM_JSON__=tm_blob, __CORE__=core, __APP__=app)
out = re.sub('|'.join(slots), lambda match: slots[match[0]], tpl)
dest = os.path.join(ROOT, 'index.html')
with open(dest, 'w', encoding='utf-8') as f:   # 平台默认换行：与各平台 git checkout 一致，保证重建与入库文件逐字节一致
    f.write(out)
print('index.html %d bytes <- snapshot %s；时光机 %d 周（%.0f KB）' % (
    len(out.encode('utf-8')), data['meta']['stamp'], len(tm['index']), len(tm_blob) / 1024))