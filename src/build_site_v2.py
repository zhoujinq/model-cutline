"""模板 + core.js + app.js + latest.json -> 仓库根 index.html。
JSON 注入转义 '</' 为 '<\\/'，杜绝 </script> 截断（v1 review 问题）。"""
import json, os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

tpl = open(os.path.join(HERE, '_template_v2.html'), encoding='utf-8').read()
core = open(os.path.join(HERE, 'core.js'), encoding='utf-8').read()
app = open(os.path.join(HERE, 'app.js'), encoding='utf-8').read()
data = json.load(open(os.path.join(HERE, 'data', 'latest.json'), encoding='utf-8'))
blob = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')

out = tpl.replace('__DATA_JSON__', blob).replace('__CORE__', core).replace('__APP__', app)
dest = os.path.join(ROOT, 'index.html')
open(dest, 'w', encoding='utf-8').write(out)
print('index.html %d bytes <- snapshot %s' % (len(out.encode('utf-8')), data['meta']['stamp']))