"""模板 + core.js + app.js + latest.json -> 仓库根 index.html。
JSON 注入转义 '</' 为 '<\\/'，杜绝 </script> 截断（v1 review 问题）。"""
import json, os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

with open(os.path.join(HERE, '_template_v2.html'), encoding='utf-8') as f:
    tpl = f.read()
with open(os.path.join(HERE, 'core.js'), encoding='utf-8') as f:
    core = f.read()
with open(os.path.join(HERE, 'app.js'), encoding='utf-8') as f:
    app = f.read()
with open(os.path.join(HERE, 'data', 'latest.json'), encoding='utf-8') as f:
    data = json.load(f)
blob = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')

m = data['meta']
s = m['stamp']
snap = '%s-%s-%s %s:%s UTC' % (s[0:4], s[4:6], s[6:8], s[9:11], s[11:13])
day = '%s-%s-%s' % (s[0:4], s[4:6], s[6:8])
# 网页标题按「版本号-快照日期」命名（v2.12.0 起），随每周快照自动更新，不手写。
out = (tpl.replace('__DATA_JSON__', blob).replace('__CORE__', core).replace('__APP__', app)
       .replace('__VER__', m['version']).replace('__STAMPDATE__', s[0:8])
       .replace('__AAV__', 'v' + m['sources']['aa_board'].get('index_version', '5.0.2'))
       .replace('__AIHOT_DATE__', day).replace('__SNAP__', snap)
       .replace('__NCFG__', str(m['counts']['aa_universe']))
       .replace('__NMODEL__', str(m['counts']['aa_unique_models']))
       .replace('__NAPI__', str(m['counts']['api_configs']))
       .replace('__NBOARD__', str(m['counts']['aa_board']))
       .replace('__NAIHOT__', str(m['counts']['aihot'])))
dest = os.path.join(ROOT, 'index.html')
with open(dest, 'w', encoding='utf-8') as f:
    f.write(out)
print('index.html %d bytes <- snapshot %s' % (len(out.encode('utf-8')), data['meta']['stamp']))