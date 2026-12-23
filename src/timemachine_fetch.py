"""斩杀镜时光机 · 抓取层：每个周日取 Wayback 上 AA 榜单页最近的一档存档，落 src/data/raw/timemachine/。

口径（用户拍板，2026-12-24）：
  * 周口径 = 周日；2026-08-23 起，每周一档，到最近一个已过去的周日为止。
  * 每档从「距离该周日 ±3 天内、status=200、text/html」的存档里，由近到远（同日取时间戳最早）逐档试，
    第一档通过解析闸门（配置总数 ≥250、有数值智能分 ≥60、带每任务成本 ≥30）即采用；都不通过则退回最近一档并标记。
  * 只存「解压后的 HTML 文本」再 gzip（mtime=0），保证重建逐字节可复现；原始响应可能是 gzip/brotli。

用法：
  python timemachine_fetch.py                      # 补齐所有缺失周（已落盘的不重复下载）
  python timemachine_fetch.py --adopt <目录>       # 目录里已有 aa_board_<ts>.html 时直接采用，不重复下载
  python timemachine_fetch.py --from 2026-08-23 --to 2026-12-20
"""
import argparse
import datetime
import gzip
import hashlib
import json
import os
import time
import urllib.request

import timemachine_lib as L

BOARD = 'https://artificialanalysis.ai/leaderboards/models'
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36'}
MAX_DIFF = 3          # 允许偏离目标周日的天数
CANDIDATES = 5        # 每档最多试几档存档


def cdx(from_day, to_day):
    """返回 [{ts, status, mime, digest, length}]，按 ts 升序、同 ts 只留一条。"""
    url = ('https://web.archive.org/cdx/search/cdx?url=artificialanalysis.ai/leaderboards/models'
           '&from=%s&to=%s&output=json&limit=3000'
           '&filter=statuscode:200&filter=mimetype:text/html' % (from_day, to_day))
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180) as r:
        rows = json.loads(r.read().decode('utf-8'))
    head, body = rows[0], rows[1:]
    idx = {k: i for i, k in enumerate(head)}
    out = {}
    for row in body:
        ts = row[idx['timestamp']]
        if ts in out:
            continue
        out[ts] = {'ts': ts,
                   'status': row[idx['statuscode']] if 'statuscode' in idx else None,
                   'mime': row[idx['mimetype']] if 'mimetype' in idx else None,
                   'digest': row[idx['digest']] if 'digest' in idx else None,
                   'length': row[idx['length']] if 'length' in idx else None}
    return sorted(out.values(), key=lambda x: x['ts'])


def store(ts, raw, origin):
    text = L.decode(raw)
    blob = gzip.compress(text.encode('utf-8'), 9, mtime=0)
    with open(os.path.join(L.RAW, '%s.html.gz' % ts), 'wb') as f:
        f.write(blob)
    return {'file': '%s.html.gz' % ts, 'sha256': hashlib.sha256(blob).hexdigest(),
            'gzip_bytes': len(blob), 'text_bytes': len(text.encode('utf-8')), 'origin': origin}


def nearest(target, caps):
    """返回 [(diff_days, ts)]，按 (diff, ts) 升序，只取 ±MAX_DIFF 天内。"""
    out = []
    for c in caps:
        day = datetime.datetime.strptime(c['ts'][:8], '%Y%m%d').date()
        diff = abs((day - target).days)
        if diff <= MAX_DIFF:
            out.append((diff, c['ts']))
    return sorted(out)


def fetch_raw(ts, adopt):
    if adopt:
        seed = os.path.join(adopt, 'aa_board_%s.html' % ts)
        if os.path.exists(seed):
            with open(seed, 'rb') as f:
                return f.read(), 'local-cache'
    url = 'https://web.archive.org/web/%sid_/%s' % (ts, BOARD)
    last = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=240) as r:
                return r.read(), 'wayback'
        except Exception as e:      # noqa: BLE001
            last = e
            time.sleep(4 + attempt * 4)
    raise RuntimeError('下载失败 %s: %s' % (ts, last))


def ensure(ts, files, adopt, sleep):
    path = os.path.join(L.RAW, '%s.html.gz' % ts)
    if ts in files and os.path.exists(path):
        return files[ts]
    raw, origin = fetch_raw(ts, adopt)
    files[ts] = store(ts, raw, origin)
    if origin == 'wayback':
        time.sleep(sleep)
    return files[ts]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--from', dest='start', default='2026-08-23')
    ap.add_argument('--to', dest='end', default='')
    ap.add_argument('--adopt', default='')
    ap.add_argument('--sleep', type=float, default=1.5)
    args = ap.parse_args()

    os.makedirs(L.RAW, exist_ok=True)
    mpath = os.path.join(L.RAW, 'manifest.json')
    manifest = {'board': BOARD, 'weeks': [], 'files': {}}
    if os.path.exists(mpath):
        with open(mpath, encoding='utf-8') as f:
            old = json.load(f)
        manifest['files'] = old.get('files', {})

    start = datetime.date.fromisoformat(args.start)
    end = datetime.date.fromisoformat(args.end) if args.end else datetime.date.today()
    targets = []
    d = start
    while d <= end:
        targets.append(d)
        d += datetime.timedelta(days=7)

    caps = cdx((start - datetime.timedelta(days=MAX_DIFF)).strftime('%Y%m%d'),
               (end + datetime.timedelta(days=MAX_DIFF)).strftime('%Y%m%d'))
    print('CDX 存档 %d 档（%s ~ %s）' % (len(caps), caps[0]['ts'], caps[-1]['ts']))
    cap_by_ts = {c['ts']: c for c in caps}

    files = manifest['files']
    by_week = {}
    for t in targets:
        week = t.isoformat()
        cands = nearest(t, caps)[:CANDIDATES]
        if not cands:
            print('!! %s 无 ±%d 天内存档，跳过（不拿更远的档冒充）' % (week, MAX_DIFF))
            continue
        tried, picked, reason = [], None, None
        for diff, ts in cands:
            try:
                ensure(ts, files, args.adopt, args.sleep)
                gate = L.parse_archive(ts)['gate']
            except Exception as e:      # noqa: BLE001
                gate = {'population': 0, 'rows': 0, 'with_cost': 0, 'pass': False, 'error': str(e)[:160]}
            tried.append({'ts': ts, 'diff_days': diff, 'gate': gate})
            if gate['pass']:
                picked, reason = (diff, ts), 'nearest-pass'
                break
        if picked is None:
            picked, reason = (cands[0][0], cands[0][1]), 'fallback-nearest'
        diff, ts = picked
        c = cap_by_ts.get(ts, {})
        by_week[week] = {
            'week': week,
            'ts': ts,
            # ts 是 14 位 YYYYMMDDHHMMSS（没有 T），小时=ts[8:10]、分钟=ts[10:12]
            'captured': '%s-%s-%s %s:%s UTC' % (ts[0:4], ts[4:6], ts[6:8], ts[8:10], ts[10:12]),
            'diff_days': diff,
            'picked_reason': reason,
            'url': 'https://web.archive.org/web/%sid_/%s' % (ts, BOARD),
            'cdx_digest': c.get('digest'),
            'candidates': tried,
        }
        g = tried[0]['gate'] if tried else {}
        print('%-11s -> %s（差 %d 天，%s，配置 %s / 有分 %s / 有成本 %s，试 %d 档）' %
              (week, ts, diff, reason, g.get('population'), g.get('rows'), g.get('with_cost'), len(tried)))

    manifest['weeks'] = [by_week[k] for k in sorted(by_week)]
    manifest['count'] = len(manifest['weeks'])
    with open(mpath, 'w', encoding='utf-8') as f:
        json.dump(manifest, f, ensure_ascii=False, indent=1)
    print('manifest: %s（%d 周 / %d 档存档）' % (mpath, manifest['count'], len(files)))


if __name__ == '__main__':
    main()
