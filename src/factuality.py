"""v2.10.0 事实性/摘要忠实度数据解析与跨源连接。

纯函数模块：不联网、不写文件；缺失值不补 0，不同评测口径不换算、不合成。
"""
import csv
import datetime as dt
import io
import json
import math
import re

EPOCH_TASK = 'SimpleQA Verified'
LOW_ANSWER_RATE = 90.0  # 本站提示阈值，仅警示，不剔除、不改分；交接文档授权的默认值。
EFFORTS = ('max', 'xhigh', 'high', 'medium', 'low', 'non-reasoning')
EFFORT_RANK = {e: len(EFFORTS) - i for i, e in enumerate(EFFORTS)}
EFFORT_RANK[''] = 0


def nk(value):
    """模型名连接键：只消除排版差异，不擅自改写产品代际。"""
    return re.sub(r'[^a-z0-9]', '', str(value or '').lower())


# 仅放人工复核过的跨源别名；不得用模糊匹配自动猜测。
AA_TO_EPOCH_ALIAS = {
    nk('Claude 4.5 Haiku'): nk('Claude Haiku 4.5'),
    nk('Gemma 4 31B'): nk('Gemma 4 31B IT'),
}


def _version_key(value):
    nums = [int(x) for x in re.findall(r'\d+', value or '')]
    return tuple((nums + [0, 0, 0])[:3])


def parse_epoch_simpleqa(text):
    """只解析 SimpleQA Verified；mean_score ×100 才是事实准确率。"""
    out = []
    for row in csv.DictReader(io.StringIO(text)):
        if row.get('task') != EPOCH_TASK:
            continue
        raw = (row.get('mean_score') or '').strip()
        if not raw:
            continue
        score = float(raw)
        if not 0 <= score <= 1:
            raise ValueError('SimpleQA mean_score 超出 [0,1]：%r' % raw)
        out.append({
            'task': row['task'],
            'task_version': (row.get('task version') or '').strip(),
            'model': (row.get('model') or '').strip(),
            'Model': (row.get('Model') or '').strip(),
            'accuracy': score * 100,
            'started_at': (row.get('started_at') or '').strip(),
        })
    return out


def select_current_epoch(rows):
    """选最高 task version；旧版本全部进排除审计，绝不混排。"""
    if not rows:
        return [], []
    current = max(_version_key(r['task_version']) for r in rows)
    version = next(r['task_version'] for r in rows if _version_key(r['task_version']) == current)
    keep = [r for r in rows if r['task_version'] == version]
    excluded = [dict(r, reason='跨版本排除：主图仅使用 SimpleQA Verified %s' % version)
                for r in rows if r['task_version'] != version]
    return keep, excluded


def epoch_effort(model_id):
    match = re.search(r'_(max|xhigh|high|medium|low|non[-_]reasoning)$', model_id or '', re.I)
    return match.group(1).lower().replace('_', '-') if match else ''


def _latest(rows):
    return sorted(rows, key=lambda r: (r.get('started_at') or '', r.get('model') or ''), reverse=True)[0]


def join_factuality(aa_rows, epoch_rows):
    """连接 AA 智能分与 Epoch 事实准确率，并逐项记录未入图原因。

    AA 标档：只接 Epoch 同档；AA 未标档：接 Epoch 最高推理档并显式标记。
    同模型同档多条 Epoch 记录取评测日期最新者。
    """
    epoch_by_name = {}
    for row in epoch_rows:
        epoch_by_name.setdefault(nk(row['Model']), []).append(row)
    aa_epoch_keys = {AA_TO_EPOCH_ALIAS.get(nk(a['n']), nk(a['n'])) for a in aa_rows}
    joined, audit = [], []
    linked = set()
    for aa in aa_rows:
        aa_key = nk(aa['n'])
        epoch_key = AA_TO_EPOCH_ALIAS.get(aa_key, aa_key)
        candidates = epoch_by_name.get(epoch_key, [])
        effort = aa.get('e') or ''
        if not candidates:
            audit.append({'aa_id': aa.get('_id'), 'aa_model': aa.get('n'), 'aa_effort': effort,
                          'reason': '未参评：Epoch SimpleQA Verified 当前版本无该模型条目'})
            continue
        if effort:
            same = [r for r in candidates if epoch_effort(r['model']) == effort]
            if not same:
                audit.append({'aa_id': aa.get('_id'), 'aa_model': aa.get('n'), 'aa_effort': effort,
                              'reason': '未入图：AA 档位 %s 与 Epoch 无同档条目' % effort})
                continue
            chosen = _latest(same)
            rule = 'same-effort'
        else:
            chosen = sorted(candidates,
                            key=lambda r: (EFFORT_RANK.get(epoch_effort(r['model']), 0),
                                           r.get('started_at') or ''), reverse=True)[0]
            rule = 'epoch-highest-unmarked'
        linked.add(id(chosen))
        item = dict(aa)
        item.update({
            '_id': 'f' + str(aa.get('_id')),
            'accuracy': chosen['accuracy'],
            'epoch_effort': epoch_effort(chosen['model']),
            'epoch_model': chosen['Model'],
            'epoch_model_id': chosen['model'],
            'epoch_date': chosen.get('started_at') or '',
            'epoch_version': chosen['task_version'],
            'join_rule': rule,
        })
        joined.append(item)
    for row in epoch_rows:
        if id(row) in linked:
            continue
        key = nk(row['Model'])
        if key not in aa_epoch_keys:
            reason = '未入图：AA 智能分未收录同名模型（不跨源猜值）'
        else:
            reason = '未入图：Epoch 档位未被 AA 配置选择，或同档已有更新评测'
        audit.append({'epoch_model': row['Model'], 'epoch_model_id': row['model'],
                      'epoch_effort': epoch_effort(row['model']), 'reason': reason})
    return joined, audit


def _pct(value):
    value = (value or '').strip().replace('%', '')
    if value in ('', '—', '-', 'N/A', 'n/a', 'null', 'None'):
        return None
    num = float(value)
    return num if math.isfinite(num) else None


def _iso_date(value):
    clean = re.sub(r'(\d)(st|nd|rd|th)\b', r'\1', value)
    return dt.datetime.strptime(clean, '%B %d, %Y').strftime('%Y-%m-%d')


def parse_vectara_hhem(markdown):
    """只取 LEADERBOARD 注释界定的现行表；新旧语料禁止混入。"""
    corpus_match = re.search(r'(?:7,700\+?|7700\+?)\s*(?:articles|documents)', markdown, re.I)
    if not re.search(r'HHEM-2\.3', markdown, re.I) or not corpus_match:
        raise ValueError('Vectara 语料/评测器版本守卫失败：需要 7,700+ 与 HHEM-2.3')
    match = re.search(r'<!-- LEADERBOARD_START -->(.*?)<!-- LEADERBOARD_END -->', markdown, re.S)
    if not match:
        raise ValueError('Vectara 未找到现行榜单边界')
    section = match.group(1)
    date_match = re.search(r'Last updated on\s+([^\n]+)', section)
    updated = _iso_date(date_match.group(1).strip()) if date_match else None
    rows = []
    for line in section.splitlines():
        line = line.strip()
        if not line.startswith('|'):
            continue
        cells = [c.strip() for c in line.strip('|').split('|')]
        if len(cells) != 5 or cells[0] == 'Model' or set(cells[0]) <= {'-', ':'}:
            continue
        name = re.sub(r'^\[([^]]+)\]\([^)]+\)$', r'\1', cells[0])
        answer = _pct(cells[3])
        rows.append({
            'n': name,
            'hallucination': _pct(cells[1]),
            'answer': answer,
            'consistency': _pct(cells[2]),
            'avg_words': _pct(cells[4]),
            'low_answer': answer is not None and answer < LOW_ANSWER_RATE,
        })
    if not rows:
        raise ValueError('Vectara 当前榜单没有可解析数据行')
    return {'updated': updated, 'corpus': '7,700+', 'model': 'HHEM-2.3',
            'low_answer_threshold': LOW_ANSWER_RATE, 'rows': rows}


def parse_omniscience(text):
    """解析全量 manifest（优先）或 RSC 兜底，仅保留 v1.1 Accuracy 与 Net Score。

    `omniscience` 是当前 Net Score，`omniscienceV1` 是旧版；Hallucination Rate
    不进入返回值，从数据层防止误上屏。全量清单按配置保留档位名称。
    """
    try:
        manifest = json.loads(text)
    except (json.JSONDecodeError, TypeError):
        manifest = None
    if isinstance(manifest, dict) and isinstance(manifest.get('models'), list):
        out = []
        for model in manifest['models']:
            net = model.get('omniscience')
            accuracy = (model.get('omniscienceBreakdown') or {}).get('accuracy')
            if (isinstance(net, bool) or isinstance(accuracy, bool) or
                    not isinstance(net, (int, float)) or not isinstance(accuracy, (int, float)) or
                    not math.isfinite(net) or not math.isfinite(accuracy)):
                continue
            name = model.get('name') or (model.get('release') or {}).get('name')
            if not name:
                continue
            out.append({'n': name, 'maker': (model.get('creator') or {}).get('name', ''),
                        'accuracy': accuracy * 100, 'net': net,
                        'effort': (model.get('effort') or {}).get('slug')})
        return out
    html = text
    name_re = re.compile(r'\\"release\\":\{[^{}]*?\\"name\\":\\"(.*?)\\"\}')
    matches = list(name_re.finditer(html))
    out, seen = [], set()
    number = r'(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)'
    for i, match in enumerate(matches):
        segment = html[match.end():matches[i + 1].start() if i + 1 < len(matches) else len(html)]
        net = re.search(r'\\"omniscience\\":' + number, segment)
        acc = re.search(r'\\"omniscienceBreakdown\\":\{.*?\\"accuracy\\":' + number, segment, re.S)
        if not net or not acc:
            continue
        name = match.group(1).replace(r'\u0026', '&')
        if name in seen:
            continue
        maker_match = re.search(r'\\"creator\\":\{.*?\\"name\\":\\"(.*?)\\"', segment, re.S)
        maker = maker_match.group(1) if maker_match else ''
        accuracy = float(acc.group(1)) * 100
        out.append({'n': name, 'maker': maker, 'accuracy': accuracy,
                    'net': float(net.group(1))})
        seen.add(name)
    return out
