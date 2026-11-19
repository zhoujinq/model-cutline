import json, os

SRC = os.path.dirname(os.path.abspath(__file__))
# 本地开发：模型斩杀线_src/ -> 同级 模型斩杀线/
# 仓库结构：src/ -> 上一级仓库根（Pages 入口 index.html 所在）
SITE = (os.path.dirname(SRC) if os.path.basename(SRC) == 'src'
        else os.path.join(os.path.dirname(SRC), '模型斩杀线'))
LOCAL = os.path.join(SRC, 'data', 'data3.json')
DATA = (os.environ.get('MODEL_CUTLINE_DATA')
        or (LOCAL if os.path.exists(LOCAL)
            else os.path.join(os.environ.get('TEMP', r'C:\Users\gavinzhou\AppData\Local\Temp'), 'data3.json')))

d = json.load(open(DATA, encoding='utf-8'))
A = [{k: x[k] for k in ('n', 'e', 'c', 'i', 't', 'ttft', 'ttfat', 'e2e', 'tpt', 'ct', 'cn', 'o')} for x in d['aa']]
H = [{k: x[k] for k in ('n', 'c', 'sc', 'inp', 'out', 'cache', 'cov', 'cn', 'o')} for x in d['aihot']]

tpl = open(os.path.join(SRC, '_template.html'), encoding='utf-8').read()
out = tpl.replace('__AA__', json.dumps(A, ensure_ascii=False)).replace('__AI__', json.dumps(H, ensure_ascii=False))
os.makedirs(SITE, exist_ok=True)
open(os.path.join(SITE, 'index.html'), 'w', encoding='utf-8').write(out)
print('built', len(out), 'chars |', len(A), 'configs |', len(H), 'aihot ->', SITE)
