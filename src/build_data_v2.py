"""模型斩杀线 v2 合并脚本：raw 快照 -> src/data/snapshot_<stamp>.json + latest.json。
只读已抓好的 raw，不联网。解析闸门：任何一路解析过少立即报错退出，绝不静默空榜
（v2.12.0 起 AA-Omniscience 例外：上游改版导致解析不足 50 行时记 meta、面板显示空态，不阻断整站周更）。
用法：python build_data_v2.py [raw目录名]，默认取最新。
"""
import re, html, json, os, sys, gzip, glob
import factuality as f
import robustness  # v2.21.0 降级、硬门与 AA 结构检测

HERE = os.path.dirname(os.path.abspath(__file__))


def txt(c):
    t = re.sub(r'<[^>]+>', ' ', html.unescape(c))
    return ' '.join(t.split())


def cells(row):
    return [txt(c) for c in re.findall(r'<td[^>]*>(.*?)</td>', row, re.S)]


def norm(s):
    s = s.lower()
    s = re.sub(r'[(),]', ' ', s)
    s = s.replace('default fallback', 'fallback').replace('with fallback', 'fallback')
    return re.sub(r'\s+', ' ', s).strip()


EFF_RE = re.compile(r'^(.*?)\s+(Xhigh|High|Medium|Low|Non-Reasoning)'
                    r'(?:,\s*Default Fallback| with fallback)?$', re.I)
# 裸 Max 仅当带 fallback 后缀才是思考档（fallback 注记只跟思考档）；
# 不带后缀的裸 Max 是闭源产品档（Qwen Max 系，slug *-max），思考档 max 通常带括号 '(max)'（v2.7.0 修）。
EFF_MAX_RE = re.compile(r'^(.*?)\s+Max(?:,\s*Default Fallback| with fallback)$', re.I)


def split_name(n):
    m = re.match(r'^(.*?)\s*\(([^()]*)\)$', n)
    if m:
        eff = re.sub(r',?\s*(default|with)\s+fallback', '', m.group(2), flags=re.I)
        return m.group(1).strip(), eff.strip().lower()
    m = EFF_RE.match(n)
    if m:
        return m.group(1).strip(), m.group(2).strip().lower()
    m = EFF_MAX_RE.match(n)
    if m:
        return m.group(1).strip(), 'max'
    return n.strip(), ''


CN = {'Alibaba', 'DeepSeek', 'Kimi', 'Moonshot AI', 'MiniMax', 'StepFun', 'Xiaomi',
      'Z AI', 'Z.ai', 'InclusionAI', 'Tencent', 'ByteDance', 'Baidu', '01.AI'}
# 国家三分类：中国 / 美国 / 其他（v2.4.0 国家筛选器用）
US = {'OpenAI', 'Anthropic', 'Google', 'Meta', 'xAI', 'SpaceXAI', 'NVIDIA', 'IBM'}


def country_of(creator):
    return 'cn' if creator in CN else 'us' if creator in US else 'other'
# 厂商 logo（素材来自 AIHOT 公开厂商图标）；无素材者前端回退为首字母 monogram 方块
LOGO = {'Anthropic': 'anthropic', 'OpenAI': 'openai', 'Google': 'google', 'DeepSeek': 'deepseek',
        'Alibaba': 'qianwen', 'Kimi': 'moonshot', 'Moonshot AI': 'moonshot', 'Xiaomi': 'xiaomi-mimo',
        'Tencent': 'tencent', 'Z AI': 'z-ai', 'Z.ai': 'z-ai', 'MiniMax': 'minimax',
        'StepFun': 'stepfun', 'Mistral': 'mistral', 'NVIDIA': 'nvidia', 'Meta': 'meta',
        'Upstage': 'upstage', 'Baidu': 'ernie', 'xAI': 'xai', 'SpaceXAI': 'xai', 'IBM': 'ibm'}


def logo_of(creator):
    s = LOGO.get(creator)
    return 'assets/logos/%s.svg' % s if s else None


# 厂商官网（详情弹层外链用；只收稳定主域，不收营销页）
OFFICIAL = {'Anthropic': 'https://www.anthropic.com', 'OpenAI': 'https://openai.com',
            'Google': 'https://deepmind.google', 'DeepSeek': 'https://www.deepseek.com',
            'Alibaba': 'https://www.qwen.ai', 'Kimi': 'https://www.kimi.com',
            'Moonshot AI': 'https://www.moonshot.cn', 'MiniMax': 'https://www.minimax.io',
            'StepFun': 'https://www.stepfun.com', 'Xiaomi': 'https://www.mi.com',
            'Tencent': 'https://hunyuan.tencent.com', 'Z AI': 'https://z.ai', 'Z.ai': 'https://z.ai',
            'Mistral': 'https://mistral.ai', 'NVIDIA': 'https://www.nvidia.com',
            'Meta': 'https://www.llama.com', 'Upstage': 'https://www.upstage.ai',
            'Baidu': 'https://yiyan.baidu.com', 'xAI': 'https://x.ai', 'SpaceXAI': 'https://x.ai',
            'IBM': 'https://www.ibm.com', 'InclusionAI': 'https://github.com/inclusionAI',
            'ByteDance': 'https://www.volcengine.com', '01.AI': 'https://www.lingyiwanwu.com'}

# AA 子指数（详情弹层"权威榜单分数"用）：短键 -> API evaluations 键
EV = {'code': 'artificial_analysis_coding_index', 'agent': 'artificial_analysis_agentic_index',
      'eng': 'artificial_analysis_engineering_index', 'econ': 'artificial_analysis_economics_index',
      'fin': 'artificial_analysis_finance_and_accounting_index',
      'med': 'artificial_analysis_healthcare_and_medical_index',
      'law': 'artificial_analysis_legal_index', 'ops': 'artificial_analysis_strategy_and_ops_index'}


# 白形 logo（为深色底设计）需深色芯片底，否则在白底上看不见
_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DARK_LOGOS = set()
for _f in os.listdir(os.path.join(_ROOT, 'assets', 'logos')):
    if _f.endswith('.svg'):
        with open(os.path.join(_ROOT, 'assets', 'logos', _f), encoding='utf-8') as _lf:
            _t = _lf.read().lower()
        if 'fill="#fff"' in _t or 'fill="#ffffff"' in _t or 'fill="white"' in _t:
            DARK_LOGOS.add('assets/logos/' + _f)


def logo_dark(path):
    return 1 if path in DARK_LOGOS else 0
OPEN_FAM = ('Qwen', 'DeepSeek', 'GLM', 'MiMo', 'Step ', 'MiniMax', 'Nemotron', 'Gemma',
            'gpt-oss', 'Granite', 'Mistral', 'Muse Spark Open', 'K2 Horizon', 'Beam',
            'Inkling', 'Ling ', 'Sarvam', 'Kimi K2', 'Kimi K3', 'Hy3', 'Hy4')
# v2.7.0 开源判定三层：用户确认 override > AA 模型页（权重可得性主源）> AIHOT 榜开源标记 > 家族前缀＋闭源产品档守卫。
# 家族前缀一刀切曾把闭源 Qwen Max 系标开源、漏掉开源 Kimi K3.1 Pro（2.8T 开放权重）。
# v2.9.0（2026-12-06）曾按用户口径把 MiniMax-M4 计入开源集（当时权重未公开、AA 页标 Proprietary）。
# v2.19.2（2026-12-24）曾收紧为「开源＝权重已公开可下载，承诺未放权重不算」并撤掉 'minimax m4' override。
# v2.20.1（2026-12-25）用户口径改回并写死来源要求：开源＝权重已公开可下载 **或** 官方亲口承诺开源
#   （官方技术报告 / 官方发布说明 / 官方仓库 README / 官方博客）；第三方媒体、榜单或传闻一律不算。
#   MiniMax-M4 属承诺态（官方一手来源见 OPEN_PROMISED）→ override 记开源；权重公开、AA 页翻 Open weights 后此条可删。
#   GLM-5.4 于 2026-12-23 23:49 由智谱官方开放权重（HF zai-org/GLM-5.4，MXFP8/BF16），
#   AA 页快照未跟上，暂由 override 记开源，AA 页转 Open weights 后此条可删。
OPEN_OVERRIDE = {'qwen4 max': 0, 'kimi k3.1 pro': 1, 'kimi k3': 1,
                 'glm 5.4': 1, 'minimax m3': 1, 'minimax m4': 1}
# 承诺态（官方已公开承诺开源、权重尚未放出）必须在此登记官方一手来源；未登记不得进 override。
OPEN_PROMISED = {
    'minimax m4': '官方技术报告 arXiv:2612.11484 自述 open-weight；官方 GitHub 仓库 MiniMax-M4 的 README 写明 We will release the weights soon；官方发布博客称安全评估完成后数周内放权重（2026-12-03 发布；截至 2026-12-23 可核记录 Hugging Face 仍无 M4 权重仓库，2026-12-25 直抓接口三次失败未能复核）',
}


def open_key(s):
    return norm(s).replace('-', ' ')


# AA 模型页面包屑（2026-12-06 实测）：<p>Open weights <span class="…">model</span></p>
# / <p>Proprietary <span class="…">model</span></p>——标签可插在中间，且页面方法论说明里
# "Open weights models → …" / "Proprietary models → …" 这类字面串每页都有，
# 因此不能再用裸字面串判断（v2.7.1 首版就这样把闭源模型全判成开源，审计出 89 条冲突）。
MODEL_OPEN_RE = re.compile(
    r'<p[^>]*>\s*(Open weights|Proprietary)\s*(?:<span[^>]*>\s*model\s*</span>|\s+model)\s*</p>')


# v2.8.0：模型页整页 ~1.1MB × 167 页/周 ≈ 26MB，每周都入库会把仓库撑爆（历史快照 raw 仅 ~1MB）。
# 只存"定源证据片段"：面包屑 <p>Open weights|Proprietary <span>model</span></p>
# ＋含 "is open weights" / "is proprietary" 的 FAQ 文本；parse_model_open 的判定可完全复现。
MODEL_EVIDENCE_RE = re.compile(
    r'<p[^>]*>\s*(?:Open weights|Proprietary)\s*(?:<span[^>]*>\s*model\s*</span>|\s+model)\s*</p>'
    r'|[^<>]{0,240}is (?:open weights|proprietary)[^<>]{0,240}')


def model_evidence(raw):
    """从模型页原始响应里抽出开源定源证据片段（去重保序），返回可直接 gzip 落盘的字节。"""
    s = raw.decode('utf-8', 'ignore') if isinstance(raw, (bytes, bytearray)) else raw
    out, seen = [], set()
    for m in MODEL_EVIDENCE_RE.finditer(s):
        t = m.group(0).strip()
        if t and t not in seen:
            seen.add(t)
            out.append(t)
    return ('<!-- model-open-evidence v2.8.0 -->\n' + '\n'.join(out) + '\n').encode('utf-8')


def parse_model_open(s):
    """AA 模型页服务端渲染的开源权重标记（v2.7.1 自动定源主源）。
    主信号＝面包屑 <p>Open weights|Proprietary <span>model</span></p>；
    兜底＝FAQ 问答 "is open weights" / "is proprietary" 计数比较（真实页面上二者只出现其一）。
    面包屑自相矛盾或 FAQ 计数打平 → None，交给 AIHOT/家族兜底并在审计里记未定源。"""
    bc = set(MODEL_OPEN_RE.findall(s))
    if len(bc) == 1:
        return 1 if 'Open weights' in bc else 0
    if bc:
        return None
    a, p = s.count('is open weights'), s.count('is proprietary')
    if a > p:
        return 1
    if p > a:
        return 0
    return None


def is_open(n, open_map=None, page_map=None, slug=None):
    k = open_key(n)
    if k in OPEN_OVERRIDE:
        return OPEN_OVERRIDE[k]
    if page_map and slug in page_map and page_map[slug] is not None:
        return page_map[slug]          # AA 模型页＝权重可得性主源，新模型周更自动覆盖
    if open_map and k in open_map:
        return open_map[k]
    if n.startswith('Qwen') and re.search(r'\b(Max|Plus)\b', n):
        return 0  # Qwen 开放权重不含 Max/Plus 闭源产品档
    return 1 if any(n.startswith(f) for f in OPEN_FAM) else 0


# ---------- AA 榜单页（2026-11 七列：模型/智能指数/每任务成本/每任务时间min/首答案s/上下文/提供商） ----------
def parse_board(s):
    out = []
    for row in re.findall(r'<tr[^>]*>(.*?)</tr>', s, re.S):
        c = cells(row)
        if len(c) < 7:
            continue
        if not re.match(r'^[\d.]+$', c[1] or '') or not (c[2] or '').startswith('$'):
            continue
        base, eff = split_name(c[0])
        out.append({
            'name': c[0], 'base': base, 'eff': eff,
            'i_page': float(c[1]),
            'ct_page': float(c[2].replace('$', '').replace(',', '')),
            'tpt': float(c[3]) if re.match(r'^[\d.]+$', c[3] or '') else None,
            'ttfat_page': float(c[4]) if re.match(r'^[\d.]+$', c[4] or '') else None,
            'ctx': c[5],
        })
    return out


# ---------- AA 免费 API ----------
def parse_api(pages):
    api = []
    for j in pages:
        api += j.get('data', [])
    return api


# 2026-12-10 起免费语言模型接口的 `performance` 返回 null，改读 `performance_v3`。
# 键名以 OpenAPI `FreeModelPerformanceV3` 与 raw 快照 aa_api_p*.json.gz 对照为准：
# mean_output_tokens_per_second / mean_time_to_first_token_seconds /
# mean_time_to_first_answer_token_seconds。免费 v3 没有端到端耗时字段。
# 不回退已弃用的 `performance`（当天起即为 null，fallback 无意义）。
PERF = ('mean_output_tokens_per_second', 'mean_time_to_first_token_seconds',
        'mean_time_to_first_answer_token_seconds')


def g(r, k):
    return (r.get('performance_v3') or {}).get(k)


def complete(r):
    return all(g(r, k) is not None for k in PERF)


def merge(board, api, open_map=None, page_map=None):
    """宇宙 = API 中所有有智能指数的配置（158）；榜单页公开集（55）补每任务时间。"""
    bmap = {}
    for x in board:
        bmap.setdefault(norm(x['name']), x)
    aa, fallback, matched = [], {'i': 0, 'ct': 0}, set()
    for r in api:
        i = (r.get('evaluations') or {}).get('artificial_analysis_intelligence_index')
        if i is None:
            continue
        base, eff = split_name(r['name'])
        x = bmap.get(norm(r['name']))
        if x:
            matched.add(norm(x['name']))
        ct = ((r.get('artificial_analysis_intelligence_index_cost') or {})
              .get('cost_per_task') or {}).get('total_cost')
        if ct is None and x:
            ct = x['ct_page']; fallback['ct'] += 1
        creator = (r.get('model_creator') or {}).get('name') or ''
        pz = r.get('pricing') or {}
        evs = r.get('evaluations') or {}
        aa.append({
            'n': base, 'e': eff, 'c': creator,
            'color': (r.get('model_creator') or {}).get('color') or '#697068',
            'i': i, 'ct': round(ct, 4) if ct is not None else None,
            'tpt': x['tpt'] if x else None,
            't': g(r, 'mean_output_tokens_per_second'),
            'ttft': g(r, 'mean_time_to_first_token_seconds'),
            'ttfat': g(r, 'mean_time_to_first_answer_token_seconds'),
            # 免费 performance_v3 无端到端耗时；不反推、不回退旧字段
            'e2e': None,
            'cn': 1 if creator in CN else 0, 'o': is_open(base, open_map, page_map, r.get('slug')),
            'country': country_of(creator),
            'slug': r.get('slug'), 'logo': logo_of(creator), 'logoDark': logo_dark(logo_of(creator)),
            # 详情弹层：官方美元价（$/百万 Token，缓存命中/输入/输出/缓存写入）、AA 子指数、上线日期、官网
            'pr': [pz.get('price_1m_cache_hit_tokens'), pz.get('price_1m_input_tokens'),
                   pz.get('price_1m_output_tokens'), pz.get('price_1m_cache_write_tokens')],
            'ev': {k: evs[v] for k, v in EV.items() if evs.get(v) is not None},
            'rel': r.get('release_date'), 'web': OFFICIAL.get(creator),
        })
    missed = [x['name'] for x in board if norm(x['name']) not in matched]
    return aa, missed, fallback


# ---------- AIHOT 综合榜 ----------
CATKEYS = ('coding', 'reasoning', 'professional', 'knowledge')  # 编程/科研/专业办公/知识问答


def parse_aihot(s):
    out = []
    for m in re.finditer(r'<tr[^>]*data-slug="([a-z0-9-]+)".*?</tr>', s, re.S):
        row, slug = m.group(0), m.group(1)
        nm = re.search(r'<strong[^>]*>([^<]+)</strong>', row)
        sc = re.search(r'AIHOT 评分 ([\d.]+)', row)
        prices = [float(v.replace(',', '')) for v in re.findall(r'¥([\d.,]+)', row)]
        if not nm or not sc or len(prices) < 3:
            continue
        smalls = re.findall(r'<small[^>]*>(.*?)</small>', row, re.S)
        creator = txt(smalls[0]) if smalls else ''
        cov = re.search(r'(\d+)\s*项评测', row)
        rel = re.search(r'<time dateTime="([^"]+)"', row)
        out.append({
            'n': html.unescape(nm.group(1)).strip(), 'c': creator,
            'sc': float(sc.group(1)),
            'cache': prices[0], 'inp': prices[1], 'out': prices[2],
            'cov': int(cov.group(1)) if cov else None,
            'cn': 1 if creator in CN else 0,
            'o': 1 if '开源' in row else 0,
            'country': country_of(creator),
            'slug': slug, 'logo': logo_of(creator), 'logoDark': logo_dark(logo_of(creator)),
            'rel': rel.group(1) if rel else None, 'web': OFFICIAL.get(creator),
        })
    return out


def load_raw(rawdir):
    pages = []
    for p in sorted(glob.glob(os.path.join(rawdir, 'aa_api_p*.json.gz'))):
        with gzip.open(p, 'rt', encoding='utf-8') as f:
            pages.append(json.load(f))
    with gzip.open(os.path.join(rawdir, 'aa_board.html.gz'), 'rt', encoding='utf-8') as f:
        board = f.read()
    with open(os.path.join(rawdir, 'meta.json'), encoding='utf-8') as _mf:
        meta = json.load(_mf)
    media = {}
    for key in ('image', 'video'):
        p = os.path.join(rawdir, 'aa_%s_board.html.gz' % key)
        if os.path.exists(p):
            with gzip.open(p, 'rt', encoding='utf-8') as f:
                media[key] = f.read()
    models = {}
    for p in sorted(glob.glob(os.path.join(rawdir, 'aa_model_*.html.gz'))):
        slug = os.path.basename(p)[len('aa_model_'):-len('.html.gz')]
        with gzip.open(p, 'rt', encoding='utf-8') as f:
            models[slug] = f.read()
    fact_raw = {}
    for key, filename in (('epoch', 'epoch_benchmarks.csv.gz'),
                          ('vectara', 'vectara_hhem_readme.md.gz'),
                          ('aa_omniscience', 'aa_omniscience.html.gz')):
        p = os.path.join(rawdir, filename)
        if os.path.exists(p):
            with gzip.open(p, 'rt', encoding='utf-8') as f:
                fact_raw[key] = f.read()
    full_omni = os.path.join(rawdir, 'aa_omniscience_models.json.gz')
    if os.path.exists(full_omni):
        with gzip.open(full_omni, 'rt', encoding='utf-8') as f:
            fact_raw['aa_omniscience'] = f.read()
    return pages, board, meta, media, models, fact_raw


def attach_cats(aihot, catmaps):
    """分类子分按 slug 挂到综合榜行；缺的分类不补 0（前端显示 —）。"""
    for d in aihot:
        d['cats'] = {k: catmaps[k][d['slug']] for k in catmaps if d['slug'] in catmaps[k]}
    return aihot


# ---------- AA 图像/视频 Arena 榜（v2.6.0 类别管道 MVP） ----------
def mtxt(c):
    """先剥标签再 unescape：td 的 class 含 &gt;，先 unescape 会产生裸 '>' 截断剥标签。"""
    return ' '.join(html.unescape(re.sub(r'<[^>]+>', ' ', c)).split())


def parse_media(s):
    """行结构：名次/Range/模型(logo alt=厂商)/Elo±区间/样本/上线/价格($/1k imgs 或 $/min)。
    价格归一：图像→每张图(÷1000)，视频→每分钟视频(原值)；No API/Coming soon→None 不补 0。"""
    out, seen = [], set()
    for m in re.finditer(r'<tr[^>]*>.*?</tr>', s, re.S):
        # td 的 class 属性值里含 '>'（如 [&>...]），必须尊重引号边界
        tds = re.findall(r'<td\b(?:"[^"]*"|\'[^\']*\'|[^>])*>.*?</td>', m.group(0), re.S)
        if len(tds) < 7:
            continue
        nm_m = re.search(r'<span class="font-medium min-w-0 truncate[^"]*"[^>]*>(.*?)</span>', tds[2], re.S)
        elo = re.search(r'>(\d{3,4})<', tds[3])
        if not nm_m or not elo:
            continue
        # 名字先在原始 markup 上剥标签再 unescape：txt() 先 unescape 会把 class 里的 &gt; 变成裸 '>' 截断剥标签
        nm = html.unescape(re.sub(r'<[^>]+>', '', nm_m.group(1))).strip()
        if not nm:
            continue
        key = (nm, elo.group(1))
        if key in seen:
            continue
        seen.add(key)
        cr = re.search(r'alt="([^"]+) logo"', tds[2])
        creator = cr.group(1) if cr else ''
        pr = re.search(r'\$([\d.,]+)\s*/\s*(1k imgs|min)', tds[6])
        price = None
        unit = None
        if pr:
            v = float(pr.group(1).replace(',', ''))
            unit = 'img' if pr.group(2) == '1k imgs' else 'min'
            price = v / 1000.0 if unit == 'img' else v
        samples = re.search(r'([\d,]+)', mtxt(tds[4]))
        out.append({
            'n': nm, 'c': creator, 'elo': int(elo.group(1)),
            'samples': int(samples.group(1).replace(',', '')) if samples else None,
            'rel': mtxt(tds[5]) or None,
            'price': price, 'unit': unit,
            'cn': 1 if creator in CN else 0, 'o': 0,
            'country': country_of(creator),
            'logo': logo_of(creator), 'logoDark': logo_dark(logo_of(creator)),
            'web': OFFICIAL.get(creator),
        })
    return out


# v2.12.0：AA-Omniscience 从硬闸门降级为「缺失即记 meta」。上游 2026-12-13 起页面不再提供
# 官方全量 manifest（页面内 manifest 标记 0 次），内嵌只剩首页当前条且字段改版
# （omniscienceBreakdown 消失，改扁平 accuracy/netScore），解析必然不足 50 行。
# 此时清空 rows 并记状态，绝不拿首页当前条当完整榜单，也不让一项辅助榜阻断整站周更。
OMNI_UNAVAILABLE = '上游改版·暂不可用'
OMNI_UNAVAILABLE_REASON = ('官方全量清单下线，页面仅剩首页当前条且字段改版；'
                           '本周不取其当完整榜单。')


def resolve_omniscience(fact_raw):
    """返回 (rows, status, error)。解析不足 50 行视为上游改版：清空 rows 并记状态。"""
    text = fact_raw.get('aa_omniscience')
    if not text:
        return [], None, None
    rows = f.parse_omniscience(text)
    if len(rows) < 50:
        return [], OMNI_UNAVAILABLE, OMNI_UNAVAILABLE_REASON
    return rows, None, None


# ---------- AI 十项全能（v2.18.0 接入；v2.18.1 改抓已发布站点数据 gh-pages；B 站 UP 主自建限时编程 agent 榜） ----------
ALLROUND_REPO = 'https://github.com/Wendystar0628/AI-All-Round-Bench'
ALLROUND_SITE = 'https://octathlon.wendystars.com/decathlon/'
# 厂商名 -> 本站 logo 键（素材来自 AIHOT 公开厂商图标）；无素材者前端回退首字母方块
ALLROUND_LOGO = {'OpenAI': 'openai', 'Anthropic': 'anthropic', 'Google': 'google',
                 'DeepSeek': 'deepseek', 'Moonshot AI': 'moonshot', 'Mistral': 'mistral',
                 'StepFun': 'stepfun', 'Alibaba': 'qianwen', 'Zhipu': 'z-ai',
                 'Tencent': 'tencent', 'Baidu': 'ernie', 'xAI': 'xai',
                 'Xiaomi': 'xiaomi-mimo', 'Meta': 'meta', 'MiniMax': 'minimax'}
ALLROUND_UNAVAILABLE = '上游缺失·暂不可用'


def load_allround_raw(rawdir):
    """v2.18.1 起 tasks 来自已发布站点数据（gh-pages decathlon/data/tasks.json）；
    v2.18.0 旧快照的 allround_tasks_meta.json.gz 仍映射到 tasks，保证历史快照可复算。"""
    out = {}
    for key in ('scores', 'models', 'tasks', 'zeros'):
        p = os.path.join(rawdir, 'allround_%s.json.gz' % key)
        if os.path.exists(p):
            with gzip.open(p, 'rt', encoding='utf-8') as f:
                out['allround_' + key] = f.read()
    if not out.get('allround_tasks'):
        p = os.path.join(rawdir, 'allround_tasks_meta.json.gz')
        if os.path.exists(p):
            with gzip.open(p, 'rt', encoding='utf-8') as f:
                out['allround_tasks'] = f.read()
    return out


def parse_allround(raw):
    """十项全能：13 题 / 10 类各占 10%（7 道标准题 + 6 道主动设计题），每题限时 60–100 分钟、无人协助。
    返回 (data, status, error)：四个源文件任一缺失 → 空态（不拿旧值补位，与 AA-Omniscience 同策略）。
    v2.18.1：源改为已发布站点数据（gh-pages decathlon/data）：scores 带 rank / task_info 标注，
    models 为列表，tasks.json 为分类列表（取代旧 meta/tasks_meta.json），zeros 自带官方中英文原因。"""
    need = ('allround_scores', 'allround_models', 'allround_zeros')
    tasks_raw = raw.get('allround_tasks') or raw.get('allround_tasks_meta')   # v2.18.0 旧快照键名兼容
    if not all(raw.get(k) for k in need) or not tasks_raw:
        return ({'models': [], 'categories': [], 'tasks': [], 'counts': {}},
                ALLROUND_UNAVAILABLE, '四个源文件未全部抓到（scores/models/tasks/zeros）')
    scores = json.loads(raw['allround_scores'])
    models = json.loads(raw['allround_models'])
    tmeta = json.loads(tasks_raw)
    zeros = json.loads(raw['allround_zeros'])
    cat_src = tmeta if isinstance(tmeta, list) else (tmeta.get('categories') or [])
    cats, tasks = [], []
    for c in cat_src:
        cats.append({'key': c['key'], 'name': c.get('name') or c.get('short') or c['key'],
                     'short': c.get('short') or c.get('name') or c['key'],
                     'en': c.get('en') or c.get('short_en'), 'brief': c.get('brief'),
                     'kind': c.get('kind'), 'weight': c.get('weight')})
        for t in c.get('tasks', []):
            tasks.append({'key': t['key'], 'cat': c['key'],
                          'short': t.get('short') or t.get('name') or t.get('source') or t['key'],
                          'en': t.get('name_en') or t.get('short_en'), 'brief': t.get('brief'),
                          'min': t.get('minutes'), 'kind': t.get('kind'),
                          'no': t.get('no'), 'weight': t.get('weight')})
    cat_keys = [c['key'] for c in cats]
    task_keys = [t['key'] for t in tasks]
    reasons = zeros.get('reasons') or {}
    by_id = {m.get('id'): m for m in models} if isinstance(models, list) else dict(models or {})
    rows = []
    for mid in scores.get('order') or list((scores.get('scores') or {}).keys()):
        e = (scores.get('scores') or {}).get(mid) or {}
        m = by_id.get(mid) or {}
        vendor = m.get('vendor') or ''
        lk = ALLROUND_LOGO.get(vendor)
        path = 'assets/logos/%s.svg' % lk if lk else None
        region = (m.get('region') or '').lower()
        cs, ts = (e.get('categories') or {}), (e.get('tasks') or {})
        cat_scores = {k: cs[k] for k in cat_keys if k in cs}
        task_scores = {k: ts[k] for k in task_keys if k in ts}
        zero_list = []
        for k, v in task_scores.items():
            if v == 0:   # 零分/拒答：UP 主逐条记录原因，无记录者只标零分不编原因
                r = (reasons.get(k) or {}).get(mid) or {}
                zero_list.append({'t': k, 'kind': r.get('kind'), 'zh': r.get('zh')})
        # v2.18.1：上游标注（评分员备注 / 手动补分来源 / 异常说明）原样带出，前端展示不改写
        notes = []
        for tk, info in (e.get('task_info') or {}).items():
            info = info or {}
            notes.append({'t': tk, 'source': info.get('source'),
                          'anomalies': [a.get('text') for a in (info.get('anomaly') or []) if a.get('text')]})
        cost = e.get('cost') or {}
        rows.append({
            '_id': 'r%d' % len(rows), 'id': mid,
            'n': m.get('name') or mid, 'c': vendor,
            'country': region if region in ('cn', 'us') else country_of(vendor),
            'logo': path, 'logoDark': logo_dark(path),
            'total': e.get('total'), 'rank': e.get('rank'),
            'status': e.get('status'), 'done': e.get('done'),
            'kinds': e.get('kinds') or {},
            'cats': cat_scores, 'tasks': task_scores,
            'agent': m.get('agent'), 'effort': m.get('effort'),
            'tested': m.get('tested') or None, 'rel': m.get('released') or None,
            'zeros': zero_list, 'notes': notes,
            'cost': {'cny': cost.get('cny'), 'basis': cost.get('basis'), 'method': cost.get('method'),
                     'api_usd': cost.get('api_usd'), 'api_cny': cost.get('api_cny'),
                     'tokens': cost.get('tokens'), 'tps': cost.get('tps'),
                     'plan': (cost.get('plan') or {}).get('name')},
        })
    ranked = [r for r in rows if r['status'] == 'ranked' and r['total'] is not None]
    # 上游未给名次时按总分降序补（同分同名次 1,1,3），不改动上游已给的名次口径
    if any(r['rank'] is None for r in ranked):
        prev, prev_rank = None, 0
        for k, r in enumerate(sorted(ranked, key=lambda r: -r['total'])):
            if prev is not None and r['total'] == prev:
                r['rank'] = prev_rank
            else:
                r['rank'] = k + 1
                prev_rank = k + 1
            prev = r['total']
    data = {'updated': scores.get('updated'), 'repo': ALLROUND_REPO, 'site': ALLROUND_SITE,
            'source_branch': 'gh-pages',
            'cost_source': scores.get('cost_source') or {},
            'categories': cats, 'tasks': tasks, 'models': rows,
            'counts': {'models': len(rows), 'ranked': len(ranked), 'categories': len(cats),
                       'tasks': len(tasks), 'zero_pairs': sum(len(r['zeros']) for r in rows)}}
    return data, None, None


def join_allround_speed(allround, aa):
    """v2.20.0：给十项全能行补第 5 榜子榜「智能分 × 平均速度」要用的两个量。
    tps：上游 cost.tps 原样带出（UP 主实测的平均速度，不改算、不跨行借用）；
    i  ：该模型在 AA 的最高智能分（同名配置取最高档，与站内默认「每模型仅最高档」同口径）。
    同厂商内依次检查全名、唯一尾词、唯一前缀、主榜登记的别名。歧义（多条 AA 名都匹配）一律不猜。
    未命中或 AA 行没有智能分 → i 留 None（不补 0、不借用别的模型）；ai_id 供前端点芯片回落 AA 详情。"""
    best, tails = {}, {}
    for d in aa:
        i = d.get('i')
        if i is None:
            continue
        k = open_key(d['n'])
        cand = {'i': i, 'e': d.get('e') or None, 'id': d.get('_id'), 'c': d.get('c'), 'n': d['n'], 'k': k}
        pair = (k, robustness.maker_key(d.get('c')))
        if pair not in best or i > best[pair]['i']:
            best[pair] = cand
        toks = k.split()
        for j in range(1, len(toks)):
            tails.setdefault(' '.join(toks[j:]), []).append(cand)
    st = {'joined': 0, 'by_name': 0, 'by_tail': 0, 'by_prefix': 0, 'by_alias': 0, 'unmatched': 0,
          'with_speed': 0, 'plottable': 0}
    for r in allround.get('models') or []:
        k = open_key(r['n'])
        maker = robustness.maker_key(r.get('c'))
        hit, how = best.get((k, maker)), 'name'
        if hit is None:
            tl = [t for t in tails.get(k, []) if t['c'] == r.get('c')]
            if len({t['k'] for t in tl}) == 1:
                hit, how = max(tl, key=lambda t: t['i']), 'tail'
        if hit is None:
            pf = {kk: v for (kk, c), v in best.items() if kk.startswith(k + ' ') and c == maker}
            if len(pf) == 1:
                hit, how = next(iter(pf.values())), 'prefix'
        if hit is None and maker:
            alias = [v for (_, c), v in best.items() if c == maker
                     and robustness.cricket_key(v['n']) == robustness.cricket_key(r['n'])]
            if len(alias) == 1:
                hit, how = alias[0], 'alias'
        r['tps'] = (r.get('cost') or {}).get('tps')
        r['i'] = hit['i'] if hit else None
        r['ai_e'] = hit['e'] if hit else None
        r['ai_id'] = hit['id'] if hit else None
        r['ai_n'] = hit['n'] if hit else None
        r['ai_src'] = how if hit else None
        if hit:
            st['joined'] += 1
            st['by_' + how] += 1
        else:
            st['unmatched'] += 1
        if r['tps'] is not None:
            st['with_speed'] += 1
        if hit and r['tps'] is not None:
            st['plottable'] += 1
    allround.setdefault('counts', {})['speed'] = st
    return st


def main():
    rawroot = os.path.join(HERE, 'data', 'raw')
    dirs = sorted(d for d in glob.glob(os.path.join(rawroot, '*')) if os.path.isdir(d))
    # 只选完整快照：抓取中途网络失败会留下半成品目录，绝不能被当成最新快照
    dirs = [d for d in dirs if all(os.path.exists(os.path.join(d, f)) for f in
            ('aa_api_p1.json.gz', 'aa_board.html.gz', 'meta.json',
             'aa_image_board.html.gz', 'aa_video_board.html.gz'))]
    if not dirs:
        print('ERR: no raw snapshot, run fetch_v2.py first'); sys.exit(1)
    rawdir = os.path.join(rawroot, sys.argv[1]) if len(sys.argv) > 1 else dirs[-1]
    pages, board_s, meta, media_html, models_html, fact_raw = load_raw(rawdir)

    board = parse_board(board_s)
    api = parse_api(pages)
    # v2.21.0：AIHOT 缺失 / 损坏 / 403 错误页 / 行数不足 → 回退到最近一次有效快照，并标注 stale/fallback
    _rawroot = os.path.dirname(rawdir.rstrip('/\\'))
    _stamp = os.path.basename(rawdir.rstrip('/\\'))
    try:
        batch = robustness.read_aihot_batch(rawdir, parse_aihot)
    except robustness.GateError as problem:
        src = robustness.find_last_valid_aihot(_rawroot, _stamp, parse_aihot)
        if not src:
            print('ERR: AIHOT 不可用（%s），且没有可回退的历史有效快照，停止构建' % problem)
            sys.exit(1)
        batch = robustness.read_aihot_batch(src, parse_aihot)
        info = robustness.aihot_fallback_info(meta, src, str(problem))
        meta['sources']['aihot'] = info
        print('WARN: AIHOT stale/fallback，%s，回退到 %s（快照日期 %s）' %
              (problem, info['fallback_from'], info['snapshot']))
    aihot = parse_aihot(batch['aihot.html.gz'])
    catmaps = {k: {r['slug']: r['sc'] for r in parse_aihot(batch['aihot_cat_%s.html.gz' % k])}
               for k in CATKEYS}
    attach_cats(aihot, catmaps)
    media = {}
    for k, ms in media_html.items():
        rows = parse_media(ms)
        if len(rows) < (40 if k == 'image' else 20):
            print('ERR: AA %s arena parsed %d rows, upstream layout changed?' % (k, len(rows))); sys.exit(1)
        media[k] = rows
    # 闸门：上游改版时立刻失败，而不是静默空榜。
    # 榜单页服务端只渲染默认公开集（2026-11-28 为 55 条；2026-12-21 AA 升级 Intelligence Index v5.1 后公开集为 39 条，
    # 免费 API 有分 96 配置／43 模型）；每任务时间仅公开集有值。基线随 v5.1 公开集调整，仍拦截明显塌缩/改版。
    if len(board) < 30:
        print('ERR: AA board parsed %d rows (<30), upstream layout changed?' % len(board)); sys.exit(1)
    if len(aihot) < 40:
        print('ERR: AIHOT parsed %d rows (<40), upstream layout changed?' % len(aihot)); sys.exit(1)
    open_map = {open_key(d['n']): d['o'] for d in aihot}
    page_map = {s: parse_model_open(h) for s, h in models_html.items()}
    page_map = {s: v for s, v in page_map.items() if v is not None}
    aa, missed, fallback = merge(board, api, open_map, page_map)
    matched = len(board) - len(missed)
    if matched < 0.8 * len(board):
        print('ERR: matched %d/%d AA board configs (<80%%)' % (matched, len(board))); sys.exit(1)
    if len(aa) < 80:
        print('ERR: API universe %d configs with index (<80)' % len(aa)); sys.exit(1)

    for k, d in enumerate(aa):
        d['_id'] = 'a%d' % k
    for k, d in enumerate(aihot):
        d['_id'] = 'h%d' % k
    for k, d in enumerate(media.get('image', [])):
        d['_id'] = 'i%d' % k
    for k, d in enumerate(media.get('video', [])):
        d['_id'] = 'v%d' % k

    # v2.10.0：事实准确率主图 + 辅助测评。源文件缺失保持空态，不回填旧值。
    epoch_current, epoch_excluded, facts, fact_audit = [], [], [], []
    vectara, vectara_info, omniscience = [], {}, []
    if fact_raw.get('epoch'):
        epoch_all = f.parse_epoch_simpleqa(fact_raw['epoch'])
        epoch_current, epoch_excluded = f.select_current_epoch(epoch_all)
        if len(epoch_current) < 30:
            print('ERR: Epoch current SimpleQA Verified rows %d (<30)' % len(epoch_current)); sys.exit(1)
        facts, fact_audit = f.join_factuality(aa, epoch_current)
    if fact_raw.get('vectara'):
        parsed_hhem = f.parse_vectara_hhem(fact_raw['vectara'])
        vectara = parsed_hhem.pop('rows')
        vectara_info = parsed_hhem
    omniscience, omni_status, omni_error = resolve_omniscience(fact_raw)
    if omni_status:
        print('WARN: AA-Omniscience 解析不足 50 行 -> %s；不阻断发版，面板显示空态' % omni_status)
    # v2.18.0：AI 十项全能。缺失或解析漂移（类别/题目数、已排名数、分数越界）→ 停止发版。
    allround, ar_status, ar_error = parse_allround(load_allround_raw(rawdir))
    # v2.19.1：十项全能行补国产/开源标记（此前行的 cn/o 缺失、arPasses 也不看这两个开关，面板开关点了没反应）。
    # 国产沿用本榜上游地区标记（与本榜「国家」筛选同一口径）；开源优先取站内 AA 行已定源结果（同名；
    # AA 侧带厂商前缀时尾词相同且厂商一致也算），未命中再走 is_open 定源链（override > AIHOT > Qwen 守卫 > 家族兜底）。
    if not ar_status and allround.get('models'):
        aa_open = {}                       # 站内 AA 同名行已定源的开源标记
        aa_tail = {}                       # AA 侧带厂商前缀（如 Tencent Hy4）：尾词相同且厂商一致才认
        for d in aa:
            if d.get('o') is None:
                continue
            k = open_key(d['n'])
            aa_open.setdefault(k, d['o'])
            toks = k.split()
            for i in range(1, len(toks)):
                aa_tail.setdefault(' '.join(toks[i:]), []).append((d['o'], d.get('c')))
        for r in allround['models']:
            r['cn'] = 1 if r.get('country') == 'cn' else 0
            k = open_key(r['n'])
            tail = [o for o, c in aa_tail.get(k, []) if c == r.get('c')]
            r['o'] = aa_open[k] if k in aa_open else (tail[0] if tail else is_open(r['n'], open_map, None, None))
        # v2.20.0：第 5 榜子榜「智能分 × 平均速度」——行上补 tps（上游 cost.tps 原样带出）与 i（AA 同名最高档智能分）。
        sp = join_allround_speed(allround, aa)
        print('allround speed: 命中智能分 %d（name %d / tail %d / prefix %d / alias %d）· 未命中 %d · 有速度 %d · 可入图 %d' %
              (sp['joined'], sp['by_name'], sp['by_tail'], sp['by_prefix'], sp['by_alias'], sp['unmatched'],
               sp['with_speed'], sp['plottable']))
        if sp['plottable'] < 10:
            print('WARN: 平均速度子榜可入图仅 %d 点（<10），面板可能空态；查上游 tps 字段与 AA 名称匹配' % sp['plottable'])
    if ar_status:
        allround = {**allround, 'status': ar_status, 'error': ar_error}
        print('ERR: 十项全能 %s，%s，主榜无法计算' % (ar_status, ar_error))
    else:
        ac = allround['counts']
        if ac['categories'] != 10 or ac['tasks'] != 13:
            print('ERR: 十项全能 类别/题目数 %d/%d ≠ 10/13，上游改版？' % (ac['categories'], ac['tasks'])); sys.exit(1)
        if ac['ranked'] < 20:
            print('ERR: 十项全能已排名模型 %d (<20)，上游改版？' % ac['ranked']); sys.exit(1)
        bad = [r['n'] for r in allround['models'] if r['total'] is not None and not (0 <= r['total'] <= 100)]
        if bad:
            print('ERR: 十项全能总分越界 %s' % bad[:5]); sys.exit(1)
        print('allround: %d models (%d ranked) | %d categories | %d tasks | %d zero-score pairs' %
              (ac['models'], ac['ranked'], ac['categories'], ac['tasks'], ac['zero_pairs']))
    fact_meta = {
        'epoch': {
            'url': 'https://epoch.ai/data/benchmarks.csv',
            'methodology': 'https://epoch.ai/benchmarks/simple-qa-verified',
            'task': 'SimpleQA Verified',
            'version': epoch_current[0]['task_version'] if epoch_current else None,
            'evaluations': len(epoch_current),
            'matched_configurations': len(facts),
            'matched_models': len({d['n'] for d in facts}),
            'latest_started_at': max((d['started_at'] for d in epoch_current), default=None),
            'excluded_versions': {v: sum(1 for d in epoch_excluded if d['task_version'] == v)
                                  for v in sorted({d['task_version'] for d in epoch_excluded})},
        },
        'vectara': {'url': 'https://raw.githubusercontent.com/vectara/hallucination-leaderboard/main/README.md',
                    'count': len(vectara), **vectara_info},
        'omniscience': {'url': 'https://artificialanalysis.ai/evaluations/omniscience',
                        'version': None if omni_status else 'v1.1', 'count': len(omniscience),
                        **({'status': omni_status, 'error': omni_error} if omni_status else {})},
        'self_test': {'status': '未收录', 'label': '[自测]',
                      'note': '没有可复核原始发布与统一口径；不与第三方混排，不用于跨厂商排名。'},
        'low_answer_threshold': f.LOW_ANSWER_RATE,
        'version_exclusions': epoch_excluded,
    }

    stamp = os.path.basename(rawdir)
    # v2.7.1 开源定源审计：周更报告自动带，无需人工调表
    open_src, open_conflicts, open_unresolved = {}, [], []
    for d in aa:
        k = open_key(d['n'])
        if k in OPEN_OVERRIDE:
            src = 'override'
        elif d.get('slug') in page_map:
            src = 'aapage'
        elif k in open_map:
            src = 'aihot'
        elif any(d['n'].startswith(f) for f in OPEN_FAM):
            src = 'family'
        else:
            src = 'default'
        open_src[src] = open_src.get(src, 0) + 1
        if src in ('family', 'default'):
            open_unresolved.append(d['n'])
        if k in open_map and d.get('slug') in page_map and open_map[k] != page_map[d['slug']]:
            open_conflicts.append({'n': d['n'], 'aihot': open_map[k], 'aa_page': page_map[d['slug']]})
    # v2.8.0：AA 页标记解析漂移闸门——真实页面上 AIHOT 与 AA 页大面积不一致＝解析器/上游改版，
    # 不是"新模型定源分歧"（首版裸字面串解析曾把闭源全判开源，冲突率 100%）。冲突面过大即停止发版。
    compared = sum(1 for d in aa if open_key(d['n']) in open_map and d.get('slug') in page_map)
    if compared >= 20 and len(open_conflicts) > 0.3 * compared:
        print('ERR: open conflicts %d/%d (>30%%), AA model page open-weights parse drift? stop.' %
              (len(open_conflicts), compared)); sys.exit(1)
    # v2.21.0 健壮性硬门：任一来源或正式主榜为空、行数异常骤降、锚点缺失、AA 结构异常 → 停止，不覆盖已有产物
    _gate = []
    _prev_counts = {}
    _prev_dirs = sorted(d for d in glob.glob(os.path.join(_rawroot, '*')) if os.path.isdir(d)
                        and os.path.basename(d) < _stamp)
    _prev_snap = None
    _prev_dir = None
    for _d in reversed(_prev_dirs):
        _sp = os.path.join(HERE, 'data', 'snapshot_%s.json' % os.path.basename(_d))
        if os.path.exists(_sp):
            with open(_sp, encoding='utf-8') as _fh:
                _prev_snap = json.load(_fh)
                _prev_dir = _d
            break
    if _prev_snap:
        _pc = (_prev_snap.get('meta') or {}).get('counts') or {}
        _prev_counts = {'AA 配置': _pc.get('aa_universe'), 'AIHOT': _pc.get('aihot'),
                        '十项全能': ((_prev_snap.get('allround') or {}).get('counts') or {}).get('models')}
    _ar_models = (allround or {}).get('models') or []
    _gate += robustness.drop_problems({'AA 配置': len(aa), 'AIHOT': len(aihot), '十项全能': len(_ar_models)}, _prev_counts)
    if ar_status:
        _gate.append('十项全能不可用：%s' % (ar_error or ar_status))
    _official = robustness.cricket_official(_ar_models, aa, aihot)
    _prev_ar = ((_prev_snap or {}).get('allround') or {}).get('models') or []
    if _prev_ar:
        _prev_counts['正式主榜'] = len(robustness.cricket_official(_prev_ar, _prev_snap['aa'], _prev_snap['aihot']))
    _prev_official = ((_prev_snap or {}).get('meta', {}).get('robustness') or {}).get('cricket_official', 0)
    _prev_counts['正式主榜'] = max(_prev_official, _prev_counts.get('正式主榜', 0))
    _gate += robustness.drop_problems({'正式主榜': len(_official)}, _prev_counts)
    _gate += robustness.anchor_problems(_official)
    _aa_meta = meta['sources'].get('aa_board') or {}
    _exp = _aa_meta.get('index_version')
    _v511 = os.path.join(rawdir, 'aa_board_v511.html.gz')
    # 单页快照须直接匹配版本。分开取分数和时间时，另核查所声明的分数页。
    _split = bool(_aa_meta.get('v511_page'))
    if not _exp:
        _gate.append('AA 元数据缺少指数版本号')
    if _split and not os.path.exists(_v511):
        _gate.append('AA 智能分存档页缺失')
    _gate += ['AA 榜单页：' + p for p in robustness.aa_board_structure_problems(board_s, None if _split else _exp)]
    _aa_audit = {'board_versions': robustness.AA_VERSION_RE.findall(board_s)[:1], 'tpt_drift_used_board': [],
                 'tpt_drift_v511_page': [], 'warnings': []}
    _prev_board = None
    if not _prev_dir:
        _prev_dir = next((d for d in reversed(_prev_dirs) if os.path.isfile(os.path.join(d, 'aa_board.html.gz'))), None)
    if _prev_dir:
        with gzip.open(os.path.join(_prev_dir, 'aa_board.html.gz'), 'rt', encoding='utf-8') as _fh:
            _prev_board = parse_board(_fh.read())
        _gate += robustness.drop_problems(
            {'AA 有每任务时间的配置': sum(r['tpt'] is not None for r in board)},
            {'AA 有每任务时间的配置': sum(r['tpt'] is not None for r in _prev_board)})
        _drift = robustness.tpt_drift(_prev_board, board)
        _aa_audit['tpt_drift_used_board'] = _drift
        _ack = set((meta['sources'].get('aa_board') or {}).get('tpt_drift_ack') or [])
        _unacked = [d for d in _drift if d['name'] not in _ack]
        if _unacked:
            _gate.append('AA 每任务时间列剧烈跳变 %d 处（如 %s %s→%s），停止以免污染第 5 榜' % (
                len(_unacked), _unacked[0]['name'], _unacked[0]['prev'], _unacked[0]['cur']))
        elif _drift:
            _w = 'AA 每任务时间列跳变 %d 处已人工核实放行（%s）' % (
                len(_drift), '、'.join('%s %s→%s' % (d['name'], d['prev'], d['cur']) for d in _drift))
            _aa_audit['warnings'].append(_w)
            print('WARN: ' + _w)
    if os.path.exists(_v511):
        with gzip.open(_v511, 'rt', encoding='utf-8') as _fh:
            _v511_s = _fh.read()
        try:
            _aa_audit['index_sources'] = robustness.index_sources(_v511_s, api, _prev_snap)
        except robustness.GateError as problem:
            _gate.append(str(problem))
        _score_board = parse_board(_v511_s)
        _scores = {norm(r['name']): (r.get('evaluations') or {}).get('artificial_analysis_intelligence_index')
                   for r in api}
        if len(_score_board) < 30 or any(_scores.get(norm(r['name'])) != r['i_page'] for r in _score_board):
            _gate.append('AA 智能分存档页不足 30 行或与入榜分数不一致')
        _gate += ['AA v5.1.1 存档页：' + _pb for _pb in robustness.aa_board_structure_problems(_v511_s, _exp)]
        if _prev_board is not None:
            _d511 = robustness.tpt_drift(_prev_board, _score_board)
            _aa_audit['tpt_drift_v511_page'] = _d511
            if _d511:
                _w = 'AA v5.1.1 页面每任务时间列剧烈跳变 %d 处（如 %s %s→%s）；该页只用于智能分，时间列未采用' % (
                    len(_d511), _d511[0]['name'], _d511[0]['prev'], _d511[0]['cur'])
                _aa_audit['warnings'].append(_w)
                print('WARN: ' + _w)
    _aihot_meta = meta['sources'].get('aihot') or {}
    if _aihot_meta.get('status') == 'stale/fallback' and not _aihot_meta.get('snapshot'):
        _gate.append('AIHOT 回退数据缺少原始快照日期')
    if _gate:
        for _g in _gate:
            print('ERR: ' + _g)
        print('ERR: 健壮性硬门触发，未写出 latest.json / snapshot'); sys.exit(1)
    _robust = {'aihot_status': _aihot_meta.get('status') or 'fresh',
               'aihot_snapshot': _aihot_meta.get('snapshot') or robustness.stamp_date(_stamp),
               'cricket_official': len(_official),
               'cricket_top2': [r['n'] for r in _official[:2]],
               'aa': _aa_audit}
    if _robust['aihot_status'] != 'fresh':
        print('AIHOT 状态：%s（快照日期 %s）' % (_robust['aihot_status'], _robust['aihot_snapshot']))

    snap = {'meta': {**meta, 'stamp': stamp, 'version': 'v2.28.0',
                     'factuality': fact_meta,
                     'counts': {'aa_board': len(board), 'aa_matched': matched,
                                'aa_universe': len(aa),
                                'aa_unique_models': len({d['n'] for d in aa}),
                                'aihot': len(aihot), 'api_configs': len(api),
                                'aihot_cats': {k: len(v) for k, v in catmaps.items()},
                                'aa_media': {k: len(v) for k, v in media.items()},
                                'aa_model_pages': len(page_map),
                                'facts': len(facts), 'fact_models': len({d['n'] for d in facts}),
                                'fact_exclusions': len(fact_audit) + len(epoch_excluded),
                                'vectara': len(vectara), 'omniscience': len(omniscience),
                                'open_src': open_src},
                     'open_conflicts': open_conflicts, 'open_unresolved': open_unresolved,
                     'fallback': fallback, 'missed': missed, 'robustness': _robust},
            'aa': aa, 'aihot': aihot, 'facts': facts, 'fact_audit': fact_audit,
            'vectara': vectara, 'omniscience': omniscience, 'allround': allround,
            'image': media.get('image', []), 'video': media.get('video', [])}
    dest = os.path.join(HERE, 'data', 'snapshot_%s.json' % stamp)
    payload = json.dumps(snap, ensure_ascii=False, allow_nan=False)
    for _out in (dest, os.path.join(HERE, 'data', 'latest.json')):
        with open(_out, 'w', encoding='utf-8') as _of:
            _of.write(payload)

    nn = lambda k: sum(1 for d in aa if d.get(k) is None)
    print('== snapshot', stamp)
    print('board %d | matched %d | universe %d | unique models %d | aihot %d' %
          (len(board), matched, len(aa), snap['meta']['counts']['aa_unique_models'], len(aihot)))
    print('aa null i/ct/tpt/t/ttft/ttfat/e2e:', *[nn(k) for k in ('i', 'ct', 'tpt', 't', 'ttft', 'ttfat', 'e2e')])
    print('fallback i/ct:', fallback['i'], fallback['ct'], '| missed:', missed[:8])
    print('aihot open/cn:', sum(d['o'] for d in aihot), sum(d['cn'] for d in aihot))
    print('open_src:', open_src, '| conflicts:', len(open_conflicts), '| unresolved:', len(open_unresolved))
    print('facts %d configs / %d models | vectara %d | omniscience %d%s | exclusions %d' %
          (len(facts), len({d['n'] for d in facts}), len(vectara), len(omniscience),
           ' (%s)' % omni_status if omni_status else '',
           len(fact_audit) + len(epoch_excluded)))
    print('DEST:', os.path.relpath(dest, HERE))


if __name__ == '__main__':
    main()