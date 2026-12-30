"""斩杀镜时光机 · v2.28.0 扩展：把 2026-01-04 ~ 2026-08-16 与 2026-12-27 的周日快照补进 timemachine/。

口径与 v2.19.0 相同：每周日取 Wayback 上 AA 榜单页 ±3 天内最近的一档真实存档，原样展示。
  * 已入库的 18 周（2026-08-23 ~ 2026-12-20）文件与 manifest 记录保持原样，不重建、不改写。
  * 早期（2026 年 1 ~ 3 月）页面是 snake_case，用 timemachine_early 解析；4 月起是后期 camelCase，用原解析器。
  * 早期页面 AA 尚未公布每任务成本：ct 留空，页面改为智能分排名清单，不用总成本或价格冒充。
  * 存档若被截断（Wayback 偶发），换同周 ±3 天内下一档。

用法：python timemachine_extend_v228.py --downloads <下载目录> [--plan <plan.json>]
"""
import argparse
import datetime
import gzip
import hashlib
import json
import os
import sys

import timemachine_lib as L
import timemachine_early as E
import timemachine_build as B

BOARD = 'https://artificialanalysis.ai/leaderboards/models'
EXISTING_FIRST = '2026-08-23'
EXISTING_LAST = '2026-12-20'


def sundays():
    d = datetime.date(2026, 1, 4)
    out = []
    while d <= datetime.date(2026, 12, 27):
        out.append(d.isoformat())
        d += datetime.timedelta(days=7)
    return out


def read_download(folder, ts):
    p = os.path.join(folder, '%s.raw' % ts)
    if not os.path.exists(p):
        return None
    with open(p, 'rb') as f:
        text = L.decode(f.read())
    if 'Internet Archive: Temporarily Offline' in text[:2000] or not text.rstrip().endswith('</html>'):
        return None
    return text


def parse_html(html):
    if E.is_early(html):
        return E.parse_early(html)
    everything = L.all_models(L.rsc_text(html))
    live_all = [o for o in everything.values() if not o.get('deprecated')]
    scored = [o for o in live_all if L.val(o.get('intelligenceIndex')) is not None]
    with_cost = sum(1 for o in scored if L.cost_of(o) is not None)
    ok = len(scored) >= L.MIN_ROWS and (len(live_all) >= 150)
    return {'live': scored, 'all': live_all, 'population': len(live_all),
            'gate': {'population': len(live_all), 'rows': len(scored), 'with_cost': with_cost, 'pass': ok},
            'schema': 'late-camel'}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--downloads', required=True)
    ap.add_argument('--plan', required=True)
    args = ap.parse_args()
    plan = json.load(open(args.plan, encoding='utf-8'))
    extra = {'2026-01-18': [[3, '20260115000351'], [3, '20260121070904'], [4, '20260122045229']],
             '2026-02-01': [[0, '20260201125124'], [2, '20260130125940']]}
    mpath = os.path.join(L.RAW, 'manifest.json')
    manifest = json.load(open(mpath, encoding='utf-8'))
    old_weeks = {w['week']: w for w in manifest['weeks']}
    notes_map = json.load(open(L.NOTES, encoding='utf-8'))

    chosen = {}
    for week in sundays():
        if EXISTING_FIRST <= week <= EXISTING_LAST:
            continue
        cands = sorted([tuple(c) for c in extra.get(week, [])] + [tuple(c) for c in plan['weeks'].get(week, [])])
        tried = []
        pick = None
        for diff, ts in cands:
            html = read_download(args.downloads, ts)
            if html is None:
                tried.append({'ts': ts, 'diff_days': diff, 'gate': {'pass': False, 'reason': 'missing-or-truncated'}})
                continue
            parsed = parse_html(html)
            g = dict(parsed['gate'])
            g['schema'] = parsed.get('schema')
            tried.append({'ts': ts, 'diff_days': diff, 'gate': g})
            if g['pass']:
                pick = (diff, ts, html, parsed)
                break
        if pick is None:
            print('!! %s 没有可用存档' % week)
            chosen[week] = None
            continue
        chosen[week] = (pick, tried, cands)

    # 国别诊断映射：沿用已入库各期 + 新各期
    lists = []
    for w, rec in old_weeks.items():
        try:
            lists.append(L.parse_archive(rec['ts'])['all'])
        except Exception:      # noqa: BLE001
            pass
    for week, c in chosen.items():
        if c:
            lists.append(c[0][3]['all'])
    cmap = L.aa_country_map(lists)

    new_records = []
    for week in sorted(chosen):
        c = chosen[week]
        if not c:
            continue
        (diff, ts, html, parsed), tried, cands = c
        blob = gzip.compress(html.encode('utf-8'), 9, mtime=0)
        fname = '%s.html.gz' % ts
        with open(os.path.join(L.RAW, fname), 'wb') as f:
            f.write(blob)
        manifest['files'][ts] = {'file': fname, 'sha256': hashlib.sha256(blob).hexdigest(),
                                 'gzip_bytes': len(blob), 'text_bytes': len(html.encode('utf-8')), 'origin': 'wayback'}
        original = None
        for d, t in cands:
            if t == ts:
                break
        url = 'https://web.archive.org/web/%sid_/%s' % (ts, BOARD)
        rec = {'week': week, 'ts': ts,
               'captured': '%s-%s-%s %s:%s UTC' % (ts[0:4], ts[4:6], ts[6:8], ts[8:10], ts[10:12]),
               'diff_days': diff, 'picked_reason': 'nearest-pass', 'url': url,
               'cdx_digest': plan.get('digest', {}).get(ts), 'candidates': tried}
        notes = list(notes_map.get(week, []))
        notes.insert(0, '该期页面未标注 AA 指数版本号；分数只在本周内可比，跨周横比仅供参考。')
        data = B.build_week(rec, parsed, cmap, notes)
        if data['meta']['counts']['with_cost'] == 0:
            data['meta']['cost_shape'] = None
            data['meta']['notes'].append('该期 AA 榜单页尚未公布「每任务成本」，本周只展示真实智能分与官方价格，不画每任务成本散点，也不用其他数字冒充。')
        data['meta']['schema'] = parsed.get('schema')
        with open(os.path.join(L.OUT, '%s.json' % week), 'w', encoding='utf-8') as f:
            f.write(B.dump(data))
        new_records.append(rec)
        m = data['meta']['counts']
        print('%-11s %s 差%d天 %s 配置=%d 有分=%d 模型=%d 有成本=%d' % (week, ts, diff, parsed.get('schema'), m['population'], m['rows'], m['models'], m['with_cost']))

    manifest['weeks'] = sorted(list(old_weeks.values()) + new_records, key=lambda r: r['week'])
    manifest['count'] = len(manifest['weeks'])
    with open(mpath, 'w', encoding='utf-8') as f:
        json.dump(manifest, f, ensure_ascii=False, indent=1)

    # index.json：旧周条目原样保留，新周条目按同一结构生成
    ipath = os.path.join(L.OUT, 'index.json')
    idx = json.load(open(ipath, encoding='utf-8'))
    by_week = {w['week']: w for w in idx['weeks']}
    for rec in new_records:
        week = rec['week']
        m = json.load(open(os.path.join(L.OUT, '%s.json' % week), encoding='utf-8'))['meta']
        by_week[week] = {
            'week': week, 'ts': m['ts'], 'captured': m['captured'], 'diff_days': m['diff_days'],
            'population': m['counts']['population'], 'rows': m['counts']['rows'], 'models': m['counts']['models'],
            'ge30': m['counts']['ge30'], 'with_cost': m['counts']['with_cost'],
            'cn': m['best']['cn'], 'us': m['best']['us'], 'gap': m['best']['gap'],
            'file': 'timemachine/%s.json' % week,
        }
    idx['weeks'] = [by_week[k] for k in sorted(by_week)]
    idx['count'] = len(idx['weeks'])
    with open(ipath, 'w', encoding='utf-8') as f:
        f.write(B.dump(idx))
    print('index.json %d 周' % idx['count'])


if __name__ == '__main__':
    main()
