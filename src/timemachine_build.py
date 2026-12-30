"""斩杀镜时光机 · 构建层：raw 存档 -> timemachine/<week>.json + timemachine/index.json。

口径（用户拍板，2026-12-24）：
  * 只做第 1 榜「智能分 × 每任务成本」；每周一档，页面原样展示当时 AA 榜单页的真实快照。
  * 数据源 = Wayback 上该周日最近一档 AA 榜单页存档里内嵌的模型对象（RSC 载荷），不是今天的 API。
  * 行 schema 与站内 aa 行一致（n/e/c/color/i/ct/tpt/t/ttft/ttfat/cn/o/country/slug/logo/pr/rel/web/_id），
    厂商国家、开源 override、logo、官网一律沿用站内口径（build_data_v2 的 CN/US/OPEN_OVERRIDE/LOGO/OFFICIAL），
    保证跨周可比、与今天的主视图口径一致；名单外厂商记「其他」，与主视图一致。
  * 每任务时间：存档字段是秒，站内口径是分钟 -> /60。
  * 不做任何跨期换算：AA 指数版本号在历史页面里查不到，分数只在该周内可比，页面必须标注。
  * 诊断字段 cn_outside_site_set / us_outside_site_set：厂商不在站内 CN/US 名单、但 AA 当时标注为中国/美国的
    最高分配置。只做提示，不改行口径——若某周它高于「中国最高」，说明站内名单漏了该厂商，需人工拍板。

用法：python timemachine_build.py            # 重建全部周 + index.json
      python timemachine_build.py --check    # 只校验已入库 JSON 与重建结果逐字节一致
"""
import json
import os
import re
import sys

import timemachine_lib as L
import timemachine_early as E  # noqa: E402  v2.28.0：2026 年 1–3 月的 snake_case 早期存档
from build_data_v2 import (CN, US, OFFICIAL, OPEN_OVERRIDE, country_of, logo_dark,  # noqa: E402
                           logo_of, open_key)

# 思考档词表：按「先长后短」顺序匹配，避免 high 命中 xhigh
EFF_TOKENS = (('non-reasoning', 'non-reasoning'), ('non reasoning', 'non-reasoning'),
              ('nonreasoning', 'non-reasoning'), ('xhigh', 'xhigh'), ('x-high', 'xhigh'),
              ('max', 'max'), ('high', 'high'), ('medium', 'medium'), ('low', 'low'),
              ('minimal', 'minimal'))
EFF_TAIL_RE = re.compile(r'^(.*?)\s+(Xhigh|X-High|High|Medium|Low|Non-Reasoning|Non Reasoning|Minimal)'
                         r'(?:,\s*Default Fallback|\s+with fallback)?$', re.I)
NO_COST_NOTE = ('该期 AA 榜单页尚未公布「每任务成本」，本周只展示真实智能分与官方价格，'
                '不画每任务成本散点，也不用其他数字冒充。')
CN_NOTE = '国家沿用站内 CN/US 名单；名单外厂商记「其他」，与主视图一致。'


def effort_of(text):
    """从后缀文本里认思考档；认不出返回 None（不是 ''，调用方据此决定要不要剥括号）。"""
    s = (text or '').lower().replace('default fallback', ' ').replace('with fallback', ' ')
    for tok, name in EFF_TOKENS:
        if re.search(r'(?<![a-z])' + re.escape(tok) + r'(?![a-z])', s):
            return name
    return None


def split_name(name):
    """返回 (基座名, 思考档, 原始后缀)。尾部括号里认得出思考档才剥；'(0902)' 这类不是档位，留在基座名里。"""
    s = (name or '').strip()
    tail = []
    while True:
        m = re.match(r'^(.*?)\s*\(([^()]*)\)\s*$', s)
        if not m:
            break
        tail.insert(0, m.group(2))
        s = m.group(1)
    for t in tail:
        e = effort_of(t)
        if e:
            return s.strip(), e, ' / '.join(x.strip() for x in tail)
    m = EFF_TAIL_RE.match(s)
    if m:
        raw = m.group(0)[len(m.group(1)):].strip()
        return m.group(1).strip(), effort_of(m.group(2)) or '', raw
    return (name or '').strip(), '', ''


def pick(o, *keys):
    """按优先顺序取第一个有效值（后期字段名与早期不同）。"""
    for k in keys:
        v = L.val(o.get(k))
        if v is not None:
            return v
    return None


def rnd(v, n):
    return round(v, n) if v is not None else None


def is_open(base, flag):
    k = open_key(base)
    if k in OPEN_OVERRIDE:
        return OPEN_OVERRIDE[k]
    return 1 if flag else 0


def row_of(o, week_compact, k):
    name = o.get('name') or o.get('shortName') or ''
    rel = o.get('release') if isinstance(o.get('release'), dict) else None
    suffix = o.get('suffix')
    if rel and rel.get('name'):
        base = rel['name'].strip()
        eff = effort_of(suffix) if suffix else None
        raw = (suffix or '').strip()
        eff = eff if eff is not None else ''
    else:
        base, eff, raw = split_name(name)
    creator = o.get('modelCreatorName') or ''
    ct = L.cost_of(o)
    tpt = pick(o, 'intelligenceIndexTimePerTask')
    logo = logo_of(creator)
    row = {
        'n': base,
        'e': eff,
        'c': creator,
        'color': o.get('modelCreatorColor') or '#697068',
        'i': round(float(L.val(o['intelligenceIndex'])), 4),
        'ct': rnd(float(ct), 6) if ct is not None else None,
        'tpt': rnd(tpt / 60.0, 2) if tpt is not None else None,
        't': rnd(pick(o, 'outputSpeed', 'medianOutputTokensPerSecond'), 3),
        'ttft': rnd(pick(o, 'timeToFirstToken', 'medianTimeToFirstTokenSeconds'), 3),
        'ttfat': rnd(pick(o, 'timeToFirstAnswerToken', 'medianTimeToFirstAnswerTokenSeconds'), 3),
        'cn': 1 if creator in CN else 0,
        'o': is_open(base, o.get('isOpenWeights')),
        'country': country_of(creator),
        'slug': o.get('slug') or (rel or {}).get('slug'),
        'logo': logo,
        'logoDark': logo_dark(logo),
        'pr': [L.val(o.get('cacheHitPrice')), L.val(o.get('price1mInputTokens')),
               L.val(o.get('price1mOutputTokens')), L.val(o.get('cacheWritePrice'))],
        'rel': o.get('releaseDate') or None,
        'web': OFFICIAL.get(creator),
        '_id': 't%s-%04d' % (week_compact, k),
    }
    if raw and raw != eff:
        row['es'] = raw
    if o.get('intelligenceIndexIsEstimated'):
        row['est'] = 1
    return row


def best_of(rows, pred):
    pool = [r for r in rows if pred(r)]
    if not pool:
        return None
    b = max(pool, key=lambda r: (r['i'], r['n']))
    return {'n': b['n'], 'e': b['e'], 'c': b['c'], 'i': round(b['i'], 2), 'ct': b['ct']}


def build_week(rec, parsed, cmap, notes):
    live = parsed['live']
    week_compact = rec['week'].replace('-', '')
    rows = [row_of(o, week_compact, k) for k, o in
            enumerate(sorted(live, key=lambda o: (o.get('slug') or (o.get('release') or {}).get('slug') or '',
                                                  o.get('name') or '')), start=1)]
    with_cost = sum(1 for r in rows if r['ct'] is not None)
    shapes = set()
    for o in live:
        s = L.cost_shape(o)
        if s:
            shapes.add(s)
    cn_best = best_of(rows, lambda r: r['country'] == 'cn')
    us_best = best_of(rows, lambda r: r['country'] == 'us')
    outside = lambda cc: (lambda r: r['c'] not in CN and r['c'] not in US and cmap.get(r['c']) == cc)
    meta = {
        'week': rec['week'],
        'ts': rec['ts'],
        'captured': rec['captured'],
        'diff_days': rec['diff_days'],
        'picked_reason': rec.get('picked_reason'),
        'url': rec['url'],
        'index_version': None,
        'counts': {
            'population': parsed['population'],
            'rows': len(rows),
            'models': len({(r['n'].lower().replace(' ', ''), r['c']) for r in rows}),
            'ge30': sum(1 for r in rows if r['i'] >= 30),
            'with_cost': with_cost,
        },
        'best': {'cn': cn_best, 'us': us_best,
                 'gap': round(us_best['i'] - cn_best['i'], 2) if (cn_best and us_best) else None},
        'cost_shape': '+'.join(sorted(shapes)) or None,
        'fields': {
            'country': any(o.get('modelCreatorCountry') for o in live),
            'release': any(isinstance(o.get('release'), dict) for o in live),
            'suffix': any(o.get('suffix') for o in live),
            'release_date': any(o.get('releaseDate') for o in live),
        },
        'other_creators': sorted({r['c'] for r in rows if r['country'] == 'other' and r['c']}),
        'country_note': CN_NOTE,
        'cn_outside_site_set': best_of(rows, outside('cn')),
        'us_outside_site_set': best_of(rows, outside('us')),
        'notes': notes,
    }
    if len(rows) < parsed['population'] * 0.6:
        meta['notes'].append('本期榜单共 %d 个配置，其中只有 %d 个带 AA 智能分（其余只有分项成绩、未进入本图）；'
                             '这是上游页面当时的状态，原样保留。' % (parsed['population'], len(rows)))
    return {'meta': meta, 'aa': rows}


def dump(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':'))


def main():
    check = '--check' in sys.argv
    with open(os.path.join(L.RAW, 'manifest.json'), encoding='utf-8') as f:
        manifest = json.load(f)
    notes_map = {}
    if os.path.exists(L.NOTES):
        with open(L.NOTES, encoding='utf-8') as f:
            notes_map = json.load(f)
    os.makedirs(L.OUT, exist_ok=True)

    # 第一遍：解析 + 闸门，顺便汇总「厂商 -> AA 国别」映射（仅诊断用）
    parsed, bad = {}, 0
    for rec in manifest['weeks']:
        try:
            html = L.load_html(rec['ts'])
            pw = E.parse_early(html) if E.is_early(html) else L.parse_archive(rec['ts'])
            gate = dict(pw['gate'])
            # v2.28.0：2026-08-23 之前补入的周，早期页面配置数本来就少于 250，且 2026-06-14 前 AA 尚未公布每任务成本；
            # 这些周只要求有智能分的配置 ≥60、非弃用配置 ≥150（截断或离线页仍会被挡下）。原有 18 周闸门不变。
            if rec['week'] < '2026-08-23':
                gate['pass'] = gate['population'] >= 150 and gate['rows'] >= L.MIN_ROWS
        except Exception as e:      # noqa: BLE001
            print('!! %s 解析失败：%s' % (rec['week'], e))
            bad += 1
            continue
        if not gate['pass']:
            print('!! %s 未过闸：配置 %d / 有分 %d / 有成本 %d' % (
                rec['week'], gate['population'], gate['rows'], gate['with_cost']))
            bad += 1
            continue
        parsed[rec['week']] = (rec, pw)
    # 国别诊断映射只取原有 18 周（2026-08-23 ~ 2026-12-20），保证这些周重建结果逐字节不变；
    # 补入的周沿用同一份映射，保持诊断口径一致。
    cmap = L.aa_country_map([pw['all'] for w, (_, pw) in parsed.items() if '2026-08-23' <= w <= '2026-12-20'])
    print('厂商国别映射（AA 当时标注）：%d 个厂商' % len(cmap))

    # 第二遍：出行 + meta
    index = []
    for week in sorted(parsed):
        rec, pw = parsed[week]
        notes = list(notes_map.get(week, []))
        notes.insert(0, '该期页面未标注 AA 指数版本号；分数只在本周内可比，跨周横比仅供参考。')
        data = build_week(rec, pw, cmap, notes)
        if rec['week'] < '2026-08-23' and data['meta']['counts']['with_cost'] == 0:
            data['meta']['cost_shape'] = None
            data['meta']['notes'].append(NO_COST_NOTE)
        blob = dump(data)
        dest = os.path.join(L.OUT, '%s.json' % week)
        if check:
            with open(dest, encoding='utf-8') as f:
                if f.read() != blob:
                    print('!! %s 与入库文件不一致' % week)
                    bad += 1
        else:
            with open(dest, 'w', encoding='utf-8') as f:
                f.write(blob)
        m = data['meta']
        index.append({
            'week': week, 'ts': m['ts'], 'captured': m['captured'], 'diff_days': m['diff_days'],
            'population': m['counts']['population'],
            'rows': m['counts']['rows'], 'models': m['counts']['models'],
            'ge30': m['counts']['ge30'], 'with_cost': m['counts']['with_cost'],
            'cn': m['best']['cn'], 'us': m['best']['us'], 'gap': m['best']['gap'],
            'file': 'timemachine/%s.json' % week,
        })
        cn, us, xcn = m['best']['cn'], m['best']['us'], m['cn_outside_site_set']
        print('%-11s %s 配置=%3d 行=%3d 模型=%3d >=30=%3d 有成本=%3d 形态=%-6s 中国=%s 美国=%s 分差=%s%s' % (
            week, m['ts'], m['counts']['population'], m['counts']['rows'], m['counts']['models'],
            m['counts']['ge30'], m['counts']['with_cost'], m['cost_shape'],
            ('%s %.2f' % (cn['n'], cn['i'])) if cn else '—',
            ('%s %.2f' % (us['n'], us['i'])) if us else '—',
            ('%.2f' % m['best']['gap']) if m['best']['gap'] is not None else '—',
            ('  ⚠名单外中国厂商最高 %s(%s) %.2f' % (xcn['n'], xcn['c'], xcn['i'])) if xcn else ''))

    idx = {'board': manifest['board'], 'weeks': index, 'count': len(index)}
    ipath = os.path.join(L.OUT, 'index.json')
    if check:
        with open(ipath, encoding='utf-8') as f:
            if f.read() != dump(idx):
                print('!! index.json 与重建结果不一致')
                bad += 1
        print('check: %s' % ('全部一致' if not bad else '%d 处不一致' % bad))
        sys.exit(1 if bad else 0)
    with open(ipath, 'w', encoding='utf-8') as f:
        f.write(dump(idx))
    total = sum(os.path.getsize(os.path.join(L.OUT, w['file'].split('/')[-1])) for w in index)
    print('index.json %d 周；周文件合计 %.0f KB' % (len(index), total / 1024))
    if bad:
        sys.exit(1)


if __name__ == '__main__':
    main()
