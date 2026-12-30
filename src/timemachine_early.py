"""斩杀镜时光机 · 早期存档解析（v2.28.0）。

2026 年上半年 AA 榜单页的内嵌数据是 snake_case（intelligence_index / release_date / model_creators ...），
而且当时 AA 还没有公布「每任务成本」（intelligenceIndexCostPerTask），只有「跑完整套智能指数的总成本」
intelligence_index_cost.total_cost。本模块把早期对象映射成 timemachine_build.row_of 认识的后期字段名，
只搬运存档里真实存在的值：每任务成本一律留空（None），绝不用总成本或价格换算冒充。
"""
import json
import re

import timemachine_lib as L


def _arrays_after(text, start):
    depth = 0
    i = start
    in_str = False
    esc = False
    while i < len(text):
        ch = text[i]
        if in_str:
            if esc:
                esc = False
            elif ch == '\\':
                esc = True
            elif ch == '"':
                in_str = False
        else:
            if ch == '"':
                in_str = True
            elif ch == '[':
                depth += 1
            elif ch == ']':
                depth -= 1
                if depth == 0:
                    break
        i += 1
    return text[start:i + 1]


def model_arrays(html):
    """页面里所有 "models":[{...}] 数组（早期页面通常有两份，其中一份带 intelligence_index_cost）。"""
    rsc = L.rsc_text(html)
    out = []
    for m in re.finditer(r'"models":\[\{', rsc):
        try:
            arr = json.loads(_arrays_after(rsc, m.end() - 2))
        except Exception:      # noqa: BLE001
            continue
        if isinstance(arr, list):
            out.append([o for o in arr if isinstance(o, dict)])
    return out


def is_early(html):
    rsc = L.rsc_text(html)
    return '"intelligence_index"' in rsc and 'intelligenceIndex' not in rsc


def _num(v):
    v = L.val(v)
    if isinstance(v, str):
        try:
            v = float(v)
        except ValueError:
            return None
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def to_late_shape(o):
    creator = o.get('model_creators') if isinstance(o.get('model_creators'), dict) else {}
    ts = o.get('timescaleData') if isinstance(o.get('timescaleData'), dict) else {}
    tta = o.get('time_to_first_answer_token_metrics') if isinstance(o.get('time_to_first_answer_token_metrics'), dict) else {}
    cpt = o.get('intelligence_index_cost_per_task')
    return {
        'id': o.get('id'),
        'name': o.get('name') or o.get('short_name') or '',
        'shortName': o.get('short_name'),
        'slug': o.get('slug'),
        'intelligenceIndex': _num(o.get('intelligence_index')),
        # 早期页面没有每任务成本：只有存档自己带了 cost_per_task 才用，否则留空
        'intelligenceIndexCostPerTask': cpt if cpt is not None else None,
        'modelCreatorName': creator.get('name') or '',
        'modelCreatorColor': creator.get('color'),
        'modelCreatorCountry': creator.get('country'),
        'releaseDate': o.get('release_date') or None,
        'isOpenWeights': o.get('is_open_weights'),
        'price1mInputTokens': _num(o.get('price_1m_input_tokens')),
        'price1mOutputTokens': _num(o.get('price_1m_output_tokens')),
        'cacheHitPrice': _num(o.get('cache_hit_price')),
        'cacheWritePrice': _num(o.get('cache_write_price')),
        'medianOutputTokensPerSecond': _num(ts.get('median_output_speed')),
        'medianTimeToFirstTokenSeconds': _num(ts.get('median_time_to_first_chunk')),
        'medianTimeToFirstAnswerTokenSeconds': _num(tta.get('total_time')),
        'intelligenceIndexIsEstimated': bool(o.get('intelligence_index_is_estimated')),
        'deprecated': bool(o.get('deprecated')),
        'deleted': bool(o.get('deleted')),
    }


def parse_early(html):
    """与 timemachine_lib.parse_archive 同结构：live = 有数值智能分的非弃用配置。"""
    arrays = model_arrays(html)
    if not arrays:
        return {'live': [], 'all': [], 'population': 0, 'gate': {'population': 0, 'rows': 0, 'with_cost': 0, 'pass': False}}
    # 取字段最全的一份（带 intelligence_index_cost 的那份），按 id 去重
    best = max(arrays, key=lambda a: (sum(1 for o in a if isinstance(o.get('intelligence_index_cost'), dict)), len(a)))
    objs = {}
    for o in best:
        key = o.get('id') or o.get('slug') or o.get('name')
        if key is None or not (o.get('name') or o.get('short_name')):
            continue
        objs[key] = to_late_shape(o)
    everything = list(objs.values())
    live_all = [o for o in everything if not o.get('deprecated') and not o.get('deleted')]
    scored = [o for o in live_all if o.get('intelligenceIndex') is not None]
    with_cost = sum(1 for o in scored if L.cost_of(o) is not None)
    gate = {'population': len(live_all), 'rows': len(scored), 'with_cost': with_cost,
            'pass': len(live_all) >= 100 and len(scored) >= L.MIN_ROWS}
    return {'live': scored, 'all': live_all, 'population': len(live_all), 'gate': gate, 'schema': 'early-snake'}
