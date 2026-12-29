"""v2.21.0 数据抓取/构建健壮性：AIHOT 降级、防静默空榜硬门、AA 榜单页结构与漂移检测。

纯函数为主，fetch_v2.py 与 build_data_v2.py 共用；单测见 test_robustness.py。
"""
import glob
import gzip
import json
import math
import os
import re
import shutil
import zlib

AIHOT_FILES = ('aihot.html.gz', 'aihot_cat_coding.html.gz', 'aihot_cat_reasoning.html.gz',
               'aihot_cat_professional.html.gz', 'aihot_cat_knowledge.html.gz')
AIHOT_MIN_ROWS = 40
AA_REQUIRED_HEADERS = ('Model', 'Artificial Analysis Intelligence Index', 'Cost per Task USD',
                       'Time per Task Minutes')
AA_VERSION_RE = re.compile(r'Intelligence Index v(\d+\.\d+(?:\.\d+)?)')
# 每任务时间列：同一配置相对上次变动超过 50% 且绝对差超过 5 分钟，视为剧烈跳变
TPT_REL_JUMP = 0.5
TPT_ABS_JUMP = 5.0
DROP_RATIO = 0.8          # 行数低于上一快照的 80% 视为异常骤降
CRICKET_ANCHORS = ('GPT 6.3 Astra', 'Claude Opus 5.6')
CRICKET_ALIAS = {'gemini4helium': 'geminihelium', 'tencenthy4': 'hy4',
                 'ernie55flashpreview': 'ernie55flash'}
MAKER_ALIAS = {'kimi': 'moonshotai', 'zhipu': 'zai', 'spacexai': 'xai',
               'mistralai': 'mistral', 'thinkingmachineslab': 'thinkingmachines'}


class GateError(Exception):
    """硬门：必须停止构建，不得写出数据。"""


def stamp_date(stamp):
    s = str(stamp or '')
    return '%s-%s-%s' % (s[0:4], s[4:6], s[6:8]) if len(s) >= 8 else None


# ---------------- AIHOT 降级 ----------------
def aihot_response_problem(status, body, parse_rows=None):
    """返回 None 表示可用；否则返回不可用原因。status 为 None 表示网络异常。"""
    if status is None:
        return '网络异常或无响应'
    if status != 200:
        return 'HTTP %s' % status
    if not body:
        return '空响应'
    if parse_rows is not None:
        try:
            n = len(parse_rows(body.decode('utf-8') if isinstance(body, bytes) else body))
        except Exception as e:   # 不把异常中的原始响应或路径写进快照
            return '解析失败：%s' % type(e).__name__
        if n < AIHOT_MIN_ROWS:
            return '解析仅 %d 行（<%d）' % (n, AIHOT_MIN_ROWS)
    return None


def _read_gz_text(path):
    with gzip.open(path, 'rt', encoding='utf-8') as f:
        return f.read()


def read_aihot_batch(rawdir, parse_rows):
    """综合榜和四个分类榜必须取自同一次抓取，避免不完整的回退混入当期分数。"""
    pages = {}
    for name in AIHOT_FILES:
        try:
            body = _read_gz_text(os.path.join(rawdir, name))
        except (OSError, EOFError, UnicodeError, zlib.error):
            raise GateError('%s 文件缺失或损坏' % name) from None
        problem = aihot_response_problem(200, body, parse_rows)
        if problem:
            raise GateError('%s %s' % (name, problem))
        pages[name] = body
    return pages


def find_last_valid_aihot(rawroot, before_stamp, parse_rows):
    """从新到旧找第一份完整且可解析的 AIHOT 快照。"""
    dirs = sorted((d for d in glob.glob(os.path.join(rawroot, '*')) if os.path.isdir(d)), reverse=True)
    for d in dirs:
        stamp = os.path.basename(d)
        if not re.fullmatch(r'\d{8}T\d{6}Z', stamp) or (before_stamp and stamp >= before_stamp):
            continue
        try:
            read_aihot_batch(d, parse_rows)
        except GateError:
            continue
        return d
    return None


def apply_aihot_fallback(rawdir, rawroot, reason, parse_rows):
    """把最近一次有效快照的 AIHOT 文件复制进 rawdir，并在 meta.json 标注 stale/fallback。
    找不到有效快照时抛 GateError。返回写入的 aihot 元数据。"""
    stamp = os.path.basename(rawdir.rstrip('/\\'))
    src = find_last_valid_aihot(rawroot, stamp, parse_rows)
    if not src:
        raise GateError('AIHOT 不可用（%s），且没有可回退的历史有效快照' % reason)
    for name in AIHOT_FILES:
        shutil.copyfile(os.path.join(src, name), os.path.join(rawdir, name))
    meta_path = os.path.join(rawdir, 'meta.json')
    meta = {}
    if os.path.exists(meta_path):
        with open(meta_path, encoding='utf-8') as f:
            meta = json.load(f)
    info = aihot_fallback_info(meta, src, reason)
    meta.setdefault('sources', {})['aihot'] = info
    with open(meta_path, 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    return info


def aihot_fallback_info(meta, src, reason):
    src_stamp = os.path.basename(src)
    src_meta = {}
    if os.path.exists(os.path.join(src, 'meta.json')):
        with open(os.path.join(src, 'meta.json'), encoding='utf-8') as f:
            src_meta = json.load(f)
    prev = ((src_meta.get('sources') or {}).get('aihot') or {})
    snapshot = prev.get('snapshot') or stamp_date(src_stamp)
    info = dict((meta.get('sources') or {}).get('aihot') or {})
    info.update({'status': 'stale/fallback', 'snapshot': snapshot, 'fallback_from': src_stamp,
                 'reason': reason, 'bytes': os.path.getsize(os.path.join(src, 'aihot.html.gz'))})
    return info


# ---------------- AA 榜单页结构与漂移 ----------------
def board_headers(page):
    import html as _html
    pat = r'<th\b(?:"[^"]*"|\'[^\']*\'|[^>])*>(.*?)</th>'
    return [' '.join(_html.unescape(re.sub(r'<[^>]+>', ' ', m)).split())
            for m in re.findall(pat, page, re.S)]


def aa_board_structure_problems(html, expected_version=None):
    """关键表头缺失/改名、版本号缺失或与记录不一致 → 问题列表（非空即硬门）。"""
    problems = []
    heads = board_headers(html)
    for h in AA_REQUIRED_HEADERS:
        if h not in heads:
            problems.append('AA 榜单页缺少关键列「%s」（缺失或改名）' % h)
    if not problems:
        first = heads.index('Model')
        if tuple(heads[first:first + len(AA_REQUIRED_HEADERS)]) != AA_REQUIRED_HEADERS:
            problems.append('AA 榜单页关键列顺序改变，不能按位置读取')
    versions = AA_VERSION_RE.findall(html)
    if not versions:
        problems.append('AA 榜单页未找到 Intelligence Index 版本号')
    elif expected_version and versions[0] != expected_version:
        problems.append('AA 榜单页版本号 v%s 与元数据记录 v%s 不一致' % (versions[0], expected_version))
    return problems


def index_sources(page, api, previous):
    """分开取智能分与时间时，按配置 ID 核对内嵌成绩。缺席的分数只能原样沿用并单独标明。"""
    import timemachine_lib as tm
    source = tm.all_models(tm.rsc_text(page))
    prev = {r['slug']: r['i'] for r in (previous or {}).get('aa', [])}
    meta = (previous or {}).get('meta', {})
    field = 'artificial_analysis_intelligence_index'
    verified, prior = 0, []
    for r in api:
        score = (r.get('evaluations') or {}).get(field)
        if score is None:
            continue
        raw = (source.get(r.get('id')) or {}).get('intelligenceIndex')
        if type(raw) in (int, float) and math.isfinite(raw):
            if round(raw) != score:
                raise GateError('AA 智能分与存档内嵌分数不一致')
            verified += 1
        elif r.get('slug') in prev and prev[r['slug']] == score:
            prior.append(r['slug'])
        else:
            raise GateError('AA 存档及上一快照均无法核实该配置分数')
    if not verified or verified < DROP_RATIO * (verified + len(prior)):
        raise GateError('AA 智能分存档覆盖率不足 80%')
    version = (meta.get('sources', {}).get('aa_board') or {}).get('index_version')
    date = stamp_date(meta.get('stamp'))
    if prior and not (version and date):
        raise GateError('AA 沿用分数缺少原始日期或版本号')
    return {'verified': verified, 'prior_slugs': prior, 'prior_version': version, 'prior_date': date}


def tpt_drift(prev_rows, cur_rows):
    """比较两次榜单页的每任务时间。返回 [{name, prev, cur, rel}]，只列剧烈跳变。"""
    prev = {r['name']: r.get('tpt') for r in prev_rows}
    out = []
    for r in cur_rows:
        a, b = prev.get(r['name']), r.get('tpt')
        if a is None or b is None or a <= 0:
            continue
        rel = abs(b - a) / a
        if rel > TPT_REL_JUMP and abs(b - a) > TPT_ABS_JUMP:
            out.append({'name': r['name'], 'prev': a, 'cur': b, 'rel': round(rel, 3)})
    return out


# ---------------- 防静默空榜硬门 ----------------
def drop_problems(counts, prev_counts, ratio=DROP_RATIO):
    problems = []
    for k, n in counts.items():
        p = (prev_counts or {}).get(k)
        if not n:
            problems.append('%s 为空（0 行）' % k)
        elif p and n < ratio * p:
            problems.append('%s 行数异常骤降：%d → %d（低于上一快照的 %d%%）' % (k, p, n, int(ratio * 100)))
    return problems


def _nk(name):
    return re.sub(r'[\s\-_.]+', '', str(name or '').lower())


def maker_key(name):
    maker = _nk(name)
    return MAKER_ALIAS.get(maker, maker)


def cricket_key(name):
    k = _nk(name)
    return CRICKET_ALIAS.get(k, k)


CRICKET_BREAKS_VERSION = '2026-12-29'
CRICKET_BREAKS = (
    (0, 3580, 4650, 6800, 10000),
    (0, 3700, 4700, 5500, 10000),
    (0, 6665, 6940, 7440, 10000),
)
CRICKET_AA_EFFORT = ('', 'non-reasoning', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max')


def cricket_to_cent(v):
    if v is None:
        return None
    if type(v) not in (int, float) or not math.isfinite(v) or v < 0 or v > 100:
        raise ValueError('无效原始分: %r' % (v,))
    c = int(math.floor(v * 100 + 0.5))
    if c < 0 or c > 10000 or c / 100 != v:
        raise ValueError('原始分超过两位小数或越界: %r' % (v,))
    return c


def _valid_cricket_val(v):
    if type(v) not in (int, float) or not math.isfinite(v) or v < 0 or v > 100:
        return False
    c = int(math.floor(v * 100 + 0.5))
    return 0 <= c <= 10000 and c / 100 == v


def cricket_score100(xs):
    if len(xs) != 3:
        raise ValueError('cricket_score100 需要 3 元组')
    N, L, W = 0, 1, 0
    for x, b, w0 in zip(xs, CRICKET_BREAKS, (3, 1, 1), strict=True):
        if x is None:
            continue
        if type(x) is not int or not 0 <= x <= 10000:
            raise ValueError('无效 cent 值: %r' % (x,))
        j = sum(x >= v for v in b[1:4])
        d = b[j + 1] - b[j]
        n = 2500 * (j * d + x - b[j])
        N, L, W = N * d + w0 * n * L, L * d, W + w0
    M = L * W
    return (2 * N + M) // (2 * M) if W else None


def cricket_board(allround_models, aa_rows, aihot_rows):
    """与 core.js cricketBoard 逐字节同口径：固定四分位换算 + 整数加权合成。"""
    rows = {}
    for d in allround_models or []:
        if d.get('status') and d['status'] != 'ranked':
            continue
        score = d.get('total')
        name, maker = cricket_key(d.get('n')), maker_key(d.get('c'))
        if not name or not _valid_cricket_val(score):
            continue
        key = (name, maker)
        r = rows.setdefault(key, {'n': d['n'], 'c': d.get('c') or '', 'model_key': name, 'maker_key': maker})
        if 'allround' not in r or score > r['allround']:
            r['allround'] = score
            r['n'] = d['n']
    eff_rank = {e: i for i, e in enumerate(CRICKET_AA_EFFORT)}
    for d in aa_rows or []:
        score = d.get('i')
        name, maker = cricket_key(d.get('n')), maker_key(d.get('c'))
        if not name or not _valid_cricket_val(score):
            continue
        key = (name, maker)
        r = rows.setdefault(key, {'n': d['n'], 'c': d.get('c') or '', 'model_key': name, 'maker_key': maker})
        cur_e = eff_rank.get(d.get('e') or '', 0)
        prev_e = eff_rank.get(r.get('aa_e') or '', 0)
        slug = str(d.get('slug') or '')
        prev_slug = str(r.get('aa_slug') or '')
        better = ('aa' not in r or cur_e > prev_e or
                  (cur_e == prev_e and (score > r['aa'] or (score == r['aa'] and slug < prev_slug))))
        if better:
            r['aa'] = score
            r['aa_e'] = d.get('e') or None
            r['aa_slug'] = slug or None
    for d in aihot_rows or []:
        score = d.get('sc')
        name, maker = cricket_key(d.get('n')), maker_key(d.get('c'))
        if not name or not _valid_cricket_val(score):
            continue
        key = (name, maker)
        r = rows.setdefault(key, {'n': d['n'], 'c': d.get('c') or '', 'model_key': name, 'maker_key': maker})
        if 'aihot' not in r or score > r['aihot']:
            r['aihot'] = score

    official, reference = [], []
    for r in rows.values():
        xs = [cricket_to_cent(r.get(k)) for k in ('allround', 'aa', 'aihot')]
        s100 = cricket_score100(xs)
        if s100 is None:
            continue
        r['score100'] = s100
        r['score'] = s100 / 100
        r['missing'] = [k for k in ('allround', 'aa', 'aihot') if k not in r]
        r['complete'] = not r['missing']
        (official if r['complete'] else reference).append(r)

    key_fn = lambda r: (-r['score100'], r['model_key'].encode('utf-8'), r['maker_key'].encode('utf-8'))
    official.sort(key=key_fn)
    for i, r in enumerate(official):
        prev = official[i - 1] if i else None
        r['rank'] = prev['rank'] if prev and prev['score100'] == r['score100'] else i + 1
    reference.sort(key=key_fn)
    for r in reference:
        r['rank'] = None
    return official, reference


def cricket_official(allround_models, aa_rows, aihot_rows):
    return cricket_board(allround_models, aa_rows, aihot_rows)[0]


CRICKET_PAIR_ANCHORS = (
    (('Gemini 4 Neon', 'Google'), ('GPT 6.2 Sol', 'OpenAI')),
)


def _match_anchor(row, anchor):
    if isinstance(anchor, tuple):
        an, am = anchor
        return cricket_key(row.get('n')) == cricket_key(an) and (
            not row.get('c') or maker_key(row.get('c')) == maker_key(am)
        )
    return cricket_key(row.get('n')) == cricket_key(anchor)


def anchor_problems(official, anchors=CRICKET_ANCHORS, pair_anchors=CRICKET_PAIR_ANCHORS):
    problems = []
    if not official:
        return ['《赛博斗蛐蛐主榜》正式榜为空']
    for i, a in enumerate(anchors):
        name = a[0] if isinstance(a, tuple) else a
        hits = [r for r in official if _match_anchor(r, a)]
        if not hits:
            problems.append('正式主榜缺少锚点模型 %s' % name)
            continue
        if len(hits) > 1:
            problems.append('正式主榜锚点 %s 出现重复条目' % name)
            continue
        r = hits[0]
        rank = r.get('rank')
        if rank is None:
            rank = official.index(r) + 1
        same_rank = [x for x in official if (x.get('rank') or (official.index(x) + 1)) == i + 1]
        if rank != i + 1:
            problems.append('正式主榜第 %d 名应为 %s，实际为 %s（%s 为第 %d 名）' % (
                i + 1, name, official[i]['n'] if i < len(official) else '无', name, rank))
        elif len(same_rank) > 1:
            problems.append('正式主榜第 %d 名锚点 %s 与其他模型并列' % (i + 1, name))
    for hi, lo in pair_anchors or ():
        hi_name = hi[0] if isinstance(hi, tuple) else hi
        lo_name = lo[0] if isinstance(lo, tuple) else lo
        hi_hits = [r for r in official if _match_anchor(r, hi)]
        lo_hits = [r for r in official if _match_anchor(r, lo)]
        if not hi_hits:
            problems.append('正式主榜缺少相对锚点模型 %s' % hi_name)
        if not lo_hits:
            problems.append('正式主榜缺少相对锚点模型 %s' % lo_name)
        if len(hi_hits) == 1 and len(lo_hits) == 1:
            hs = hi_hits[0].get('score100', round((hi_hits[0].get('score') or 0) * 100))
            ls = lo_hits[0].get('score100', round((lo_hits[0].get('score') or 0) * 100))
            if hs <= ls:
                problems.append('正式主榜相对锚点失序：%s（%.2f）应严格高于 %s（%.2f）' % (
                    hi_name, hs / 100, lo_name, ls / 100))
    return problems
