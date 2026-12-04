"""把 AA 榜单页 + AA 免费 API + AIHOT 榜单页合并成站点数据。

用法：python build_data.py [批次号]，默认批次 3（2026-11-04 15:12 重抓）。
只读取 TEMP 里已抓好的原始文件，不发起任何网络请求。
"""
import re, html, json, os, sys

TMP = os.environ.get('TEMP', r'C:\Users\gavinzhou\AppData\Local\Temp')
TAG = sys.argv[1] if len(sys.argv) > 1 else '3'


def txt(c):
    t = re.sub(r'<[^>]+>', ' ', html.unescape(c))
    return ' '.join(t.split())


def cells(r):
    cs = re.findall(r'<td[^>]*>(.*?)</td>', r, re.S)
    return [txt(c) for c in cs]


EFF = {'max', 'xhigh', 'high', 'medium', 'low', 'non-reasoning',
       'max with fallback', 'xhigh with fallback', 'high with fallback',
       'medium with fallback', 'low with fallback'}


def split_name(n):
    m = re.match(r'^(.*?)\s*\(([^()]*)\)$', n)
    if m and m.group(2).strip().lower() in EFF:
        return m.group(1).strip(), m.group(2).strip().lower()
    return n.strip(), ''


CN = {'Alibaba', 'DeepSeek', 'Kimi', 'MiniMax', 'StepFun', 'Xiaomi', 'Z AI', 'InclusionAI'}
OPEN_OLD = {
    'MiMo-V2.6-Pro', 'DeepSeek V4.1 Flash 1017', 'GLM-5.3', 'Step 5 Preview', 'GLM-5.3-Flash',
    'Ling 3.1 Flash', 'Qwen3.8 2.4T A95B', 'Qwen3.8-Flash-Next', 'Muse Spark Open',
    'MiMo-V2.6-Flash', 'DeepSeek V4 Pro 0813', 'Qwen3.8 27B', 'K2 Horizon 375B A23B',
    'Beam 1.0', 'MiniMax-M3', 'Nemotron 3.5 Super VL', 'Kimi K2.7 Code', 'Inkling Small',
    'Hy3', 'Inkling', 'Nemotron 3 Ultra', 'Qwen3.5 397B A17B'}
FAM = ('Qwen', 'DeepSeek', 'GLM', 'MiMo', 'Step ', 'MiniMax', 'Nemotron', 'Gemma',
       'gpt-oss', 'Granite', 'Mistral', 'Muse Spark Open', 'K2 Horizon', 'Beam',
       'Inkling', 'Ling ', 'Sarvam', 'Kimi K2')


def is_open(n):
    if n in OPEN_OLD:
        return 1
    return 1 if any(n.startswith(f) for f in FAM) else 0


def norm(s):
    s = s.lower().replace(',', ' ')
    s = re.sub(r'\bdefault\b', 'with', s)
    return re.sub(r'\s+', ' ', s).strip()


ALIAS = {'nemotron 3 ultra': 'nemotron 3 ultra 550b a55b (reasoning)'}

# ---------- 1. 榜单页：决定收录哪些配置 ----------
s = open(os.path.join(TMP, 'board%s.html' % TAG), encoding='utf-8').read()
rows = re.findall(r'<tr[^>]*>(.*?)</tr>', s, re.S)
raw = []
for r in rows:
    c = cells(r)
    if len(c) < 8:
        continue
    # 2026-11-04 AA 榜单页改版：由 9 列改为 8 列，速度列换成 Time per Task / First Answer Token
    # 0 模型 / 1 上下文 / 2 厂商 / 3 智能指数 / 4 每任务成本 / 5 Time per Task(分钟) / 6 First Answer Token(s) / 7 备注
    if not re.match(r'^[\d.]+$', c[3] or '') or not c[4].startswith('$'):
        continue
    base, eff = split_name(c[0])
    raw.append({
        'n': base, 'e': eff, 'c': c[2], 'i': float(c[3]),
        'tpt': float(c[5]) if re.match(r'^[\d.]+$', c[5] or '') else None,
        'ct': float(c[4].replace('$', '')),
        'cn': 1 if c[2] in CN else 0, 'o': is_open(base),
    })

# ---------- 2. API：补 TTFAT，统一口径 ----------
api = []
for p in (1, 2, 3, 4):
    api += json.load(open(os.path.join(TMP, 'a%s_%d.json' % (TAG, p)), encoding='utf-8'))['data']
idx = {}
for r in api:
    idx.setdefault(norm(r['name']), []).append(r)


# 与 v2 相同：2026-12-10 起改读 performance_v3 的 mean_*，不回退旧 performance。
# 免费 v3 无端到端耗时，complete() 只要求三个 headline 字段。
def g(r, k):
    return (r.get('performance_v3') or {}).get(k)


FULL = ('mean_output_tokens_per_second', 'mean_time_to_first_token_seconds',
        'mean_time_to_first_answer_token_seconds')


def complete(r):
    return r is not None and all(g(r, k) is not None for k in FULL)


aa, missed = [], []
for x in raw:
    key = norm(x['n'] + (' (' + x['e'] + ')' if x['e'] else ''))
    key = ALIAS.get(key, key)
    base = norm(x['n'])
    # 候选池：精确 → 无推理/推理档 → 前缀
    pool = list(idx.get(key, []))
    pool += list(idx.get(base + ' (non-reasoning)', []))
    pool += list(idx.get(base + ' (reasoning)', []))
    pool += [r for r in api if norm(r['name']).startswith(base + ' ')]
    r = next((c for c in pool if complete(c)), None)
    if r is None:
        missed.append(key)
        continue
    ct = None
    try:
        ct = r['artificial_analysis_intelligence_index_cost']['cost_per_task']['total_cost']
    except Exception:
        pass
    if ct is None:
        ct = x['ct']    # API 缺 cost_per_task 时，退回榜单页同日美元值
    i = (r.get('evaluations') or {}).get('artificial_analysis_intelligence_index')
    if i is None:
        i = x['i']          # API 暂缺评分时，退回榜单页同日的整数分
    t = g(r, 'mean_output_tokens_per_second')
    ttft = g(r, 'mean_time_to_first_token_seconds')
    ttfat = g(r, 'mean_time_to_first_answer_token_seconds')
    e2e = None  # 免费 performance_v3 无此字段
    if None in (t, ttft, ttfat):
        missed.append(key + ' (null)')
        continue
    aa.append({
        'n': x['n'], 'e': x['e'],
        'c': (r.get('model_creator') or {}).get('name') or x['c'],
        'i': i, 't': t, 'ttft': ttft, 'ttfat': ttfat, 'e2e': e2e, 'tpt': x['tpt'],
        'ct': round(ct, 4) if ct is not None else None,
        'cn': x['cn'], 'o': x['o'],
    })

# ---------- 3. AIHOT ----------
s2 = open(os.path.join(TMP, 'aihot%s.html' % TAG), encoding='utf-8').read()
rows2 = [r for r in re.findall(r'<tr[^>]*>(.*?)</tr>', s2, re.S) if re.search(r'href="/leaderboard/', r)]
ai = []
for r in rows2:
    m = re.search(r'href="/leaderboard/([a-z0-9-]+)"[^>]*><strong[^>]*>([^<]+)</strong>', r)
    if not m:
        continue
    prices = [float(x) for x in re.findall(r'¥([\d.,]+)', r)]
    sc = re.search(r'AIHOT 评分 ([\d.]+)', r)
    if len(prices) < 3 or not sc:
        continue
    smalls = re.findall(r'<small[^>]*>([^<]+)</small>', r)
    cov = re.search(r'([\d]+)<!-- --> 项评测', r)
    ai.append({
        'n': html.unescape(m.group(2)),
        'c': html.unescape(smalls[0].strip()) if smalls else '',
        'sc': float(sc.group(1)),
        'cache': prices[0], 'inp': prices[1], 'out': prices[2],
        'cov': int(cov.group(1)) if cov else None,
        'cn': 1 if (html.unescape(smalls[0].strip()) if smalls else '') in
              {'Alibaba', 'DeepSeek', 'Moonshot AI', 'Z.ai', 'Xiaomi', 'MiniMax', 'StepFun', 'Kimi'} else 0,
        'o': 1 if '开源权重' in r else 0,
    })

out = {'aa': aa, 'aihot': ai}
dest = os.path.join(TMP, 'data%s.json' % TAG)
json.dump(out, open(dest, 'w', encoding='utf-8'), ensure_ascii=False)

nn = lambda k: sum(1 for x in aa if x.get(k) is None)
print('== batch', TAG, '->', dest)
print('board configs:', len(raw), '| matched:', len(aa), '| unique models:', len({x['n'] for x in aa}))
print('aa null i/t/ttft/ttfat/e2e/ct:', *[nn(k) for k in ('i', 't', 'ttft', 'ttfat', 'e2e', 'ct')])
print('aihot:', len(ai), '| missing cache/inp/out:',
      [x['n'] for x in ai if any(x.get(k) is None for k in ('cache', 'inp', 'out'))])
print('missed:', missed)
print('ttfat>=ttft:', all(x['ttfat'] >= x['ttft'] for x in aa))
for x in ai:
    if 'DeepSeek V4.1 Flash 1017' in x['n']:
        print('check 7:2:1 =', round((7*x['cache'] + 2*x['inp'] + x['out'])/10, 4),
              '| 80:13:7 =', round((80*x['cache'] + 13*x['inp'] + 7*x['out'])/100, 4),
              '| prices', x['cache'], x['inp'], x['out'])
