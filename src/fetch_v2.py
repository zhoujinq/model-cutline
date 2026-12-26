"""模型斩杀线 v2 抓取脚本：AA 免费 API + AA 榜单页 + AIHOT 榜单页。
原始响应 gzip 落盘到 src/data/raw/<UTC时间戳>/，保证快照可复现（v1 的 TEMP 清理事故不再重演）。
用法：AA_API_KEY=xxx python fetch_v2.py
"""
import os, sys, json, gzip, urllib.request, urllib.parse, urllib.error, datetime, re, subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from build_data_v2 import model_evidence, parse_aihot  # noqa: E402  v2.8.0 模型页证据片段抽取
import robustness  # noqa: E402  v2.21.0 AIHOT 降级
# key 永不入库：优先环境变量，其次用户_home 下的本地 key 文件（每周定时任务走这条路）
KEY = os.environ.get('AA_API_KEY', '')
if not KEY:
    _kf = os.path.join(os.path.expanduser('~'), '.aa_api_key')
    if os.path.exists(_kf):
        KEY = open(_kf, encoding='utf-8').read().strip()
UA = ('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36')

if not KEY:
    print('ERR: AA_API_KEY not set'); sys.exit(1)


def fetch(url, headers=None):
    h = {'User-Agent': UA, 'Accept': '*/*'}
    h.update(headers or {})
    last = None
    for attempt in range(3):   # 网络抖动重试≤2（周更无人值守，不能一次超时就死）
        try:
            req = urllib.request.Request(url, headers=h)
            with urllib.request.urlopen(req, timeout=120) as r:
                return r.read()
        except Exception as e:
            last = e
            if attempt < 2:
                import time
                time.sleep(5 * (attempt + 1))
    raise last


def fetch_omniscience(out):
    """保存同批次 HTML 与全量模型清单；页面内嵌前 30 条，完整清单需按官方算法解码。"""
    url = 'https://artificialanalysis.ai/evaluations/omniscience'
    raw = fetch(url)
    with gzip.open(os.path.join(out, 'aa_omniscience.html.gz'), 'wb') as f:
        f.write(raw)
    text = raw.decode('utf-8')
    marker = re.search(r'\\"manifest\\":\{\\"path\\":\\"(.*?)\\",\\"key\\":\\"(.*?)\\"\}', text)
    if not marker:
        raise ValueError('Omniscience 页面缺少全量 manifest，停止发版而不是只取前 30 条')
    path, public_key = marker.groups()
    manifest_url = urllib.parse.urljoin(url, path)
    encrypted = fetch(manifest_url)
    proc = subprocess.run(
        ['node', os.path.join(HERE, 'decode_aa_manifest.mjs'), public_key],
        input=encrypted, capture_output=True, timeout=120)
    if proc.returncode:
        raise RuntimeError('Omniscience manifest 解码失败：' + proc.stderr.decode('utf-8', 'replace')[:300])
    data = json.loads(proc.stdout.decode('utf-8'))
    if not data.get('models'):
        raise ValueError('Omniscience manifest 模型数组为空')
    with gzip.open(os.path.join(out, 'aa_omniscience_models.json.gz'), 'wb') as f:
        f.write(proc.stdout)
    return {'url': url, 'bytes': len(raw), 'manifest_url': manifest_url,
            'manifest_bytes': len(encrypted), 'model_configs': len(data['models'])}


def main():
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    out = os.path.join(HERE, 'data', 'raw', stamp)
    os.makedirs(out, exist_ok=True)
    meta = {'fetched_at': stamp, 'sources': {}}

    total = 0
    slugs = []
    for p in range(1, 11):
        url = 'https://artificialanalysis.ai/api/v2/language/models/free?page=%d' % p
        raw = fetch(url, {'x-api-key': KEY})
        j = json.loads(raw.decode('utf-8'))
        n = len(j.get('data', []))
        with gzip.open(os.path.join(out, 'aa_api_p%d.json.gz' % p), 'wb') as f:
            f.write(raw)
        total += n
        for r in j.get('data', []):
            if (r.get('evaluations') or {}).get('artificial_analysis_intelligence_index') is not None:
                s = r.get('slug')
                if s and s not in slugs:
                    slugs.append(s)
        print('api page %d: %d models' % (p, n))
        if n < 200:
            break
    meta['sources']['aa_api'] = {'url': 'https://artificialanalysis.ai/api/v2/language/models/free', 'configs': total}

    board = fetch('https://artificialanalysis.ai/leaderboards/models')
    with gzip.open(os.path.join(out, 'aa_board.html.gz'), 'wb') as f:
        f.write(board)
    mv = re.search(rb'Intelligence Index v(\d+\.\d+(?:\.\d+)?)', board)
    meta['sources']['aa_board'] = {'url': 'https://artificialanalysis.ai/leaderboards/models',
                                   'index_version': mv.group(1).decode() if mv else None}
    print('board: %d bytes, index version %s' % (len(board), meta['sources']['aa_board']['index_version']))

    # v2.21.0：AIHOT 403 / 非 200 / 空响应 / 行数不足 → 回退最近一次有效快照，meta 标注 stale/fallback 与快照日期；
    # 没有可回退快照则报错退出，不留下会被当成新数据的半成品。
    def _try(url):
        try:
            return 200, fetch(url), None
        except urllib.error.HTTPError as e:
            return e.code, None, 'HTTP %s' % e.code
        except Exception as e:
            return None, None, '网络异常：%s' % type(e).__name__
    status, aihot, err = _try('https://aihot.news/leaderboard')
    problem = err or robustness.aihot_response_problem(status, aihot, parse_aihot)
    cats_raw = {}
    if not problem:
        for key in ('coding', 'reasoning', 'professional', 'knowledge'):
            st, rawc, e2 = _try('https://aihot.news/leaderboard/category/' + key)
            p2 = e2 or robustness.aihot_response_problem(st, rawc, parse_aihot)
            if p2:
                problem = '分类榜 %s %s' % (key, p2)
                break
            cats_raw[key] = rawc
    if problem:
        with open(os.path.join(out, 'meta.json'), 'w', encoding='utf-8') as f:
            json.dump(meta, f, ensure_ascii=False, indent=1)
        try:
            info = robustness.apply_aihot_fallback(out, os.path.join(HERE, 'data', 'raw'), problem, parse_aihot)
        except robustness.GateError as e:
            print('ERR: %s' % e); sys.exit(1)
        with open(os.path.join(out, 'meta.json'), encoding='utf-8') as f:
            meta = json.load(f)
        print('WARN: AIHOT stale/fallback：%s；回退到 %s（快照日期 %s）' % (problem, info['fallback_from'], info['snapshot']))
    else:
        with gzip.open(os.path.join(out, 'aihot.html.gz'), 'wb') as f:
            f.write(aihot)
        meta['sources']['aihot'] = {'url': 'https://aihot.news/leaderboard', 'bytes': len(aihot),
                                    'status': 'fresh', 'snapshot': stamp[:4] + '-' + stamp[4:6] + '-' + stamp[6:8]}
        print('aihot: %d bytes' % len(aihot))
        cats = {}
        for key, rawc in cats_raw.items():
            with gzip.open(os.path.join(out, 'aihot_cat_%s.html.gz' % key), 'wb') as f:
                f.write(rawc)
            cats[key] = {'url': 'https://aihot.news/leaderboard/category/' + key, 'bytes': len(rawc)}
            print('aihot cat %s: %d bytes' % (key, len(rawc)))
        meta['sources']['aihot_cats'] = cats

    # v2.6.0：图像/视频 Arena 榜单（Elo + 官方价），类别管道 MVP
    media = {}
    for key, url in (('image', 'https://artificialanalysis.ai/image/leaderboard/text-to-image'),
                     ('video', 'https://artificialanalysis.ai/video/leaderboard/text-to-video')):
        rawm = fetch(url)
        with gzip.open(os.path.join(out, 'aa_%s_board.html.gz' % key), 'wb') as f:
            f.write(rawm)
        media[key] = {'url': url, 'bytes': len(rawm)}
        print('aa %s board: %d bytes' % (key, len(rawm)))
    meta['sources']['aa_media'] = media

    # v2.18.1：AI 十项全能（AI-All-Round-Bench / AI Decathlon，B 站 UP 主自建限时编程 agent 榜）。
    # 数据源改为「已发布站点数据」= 仓库 gh-pages 分支 decathlon/data/（与 octathlon.wendystars.com 逐字节一致）。
    # 仓库 main 的 website/topics/decathlon/data 与 meta/tasks_meta.json 落后于线上（缺 Claude Opus 5.6 等），不再作为主源。
    # 4 个源文件：分数 / 模型元数据 / 题目与分类元数据 / 零分原因。单源失败写入 meta，
    # v2.21.0 构建主榜需要十项全能，缺失时停止构建。
    allround = {}
    for key, path in (
        ('scores', 'decathlon/data/scores.json'),
        ('models', 'decathlon/data/models.json'),
        ('tasks', 'decathlon/data/tasks.json'),
        ('zeros', 'decathlon/data/zeros.json'),
    ):
        url = 'https://raw.githubusercontent.com/Wendystar0628/AI-All-Round-Bench/gh-pages/' + path
        try:
            rawa = fetch(url)
            with gzip.open(os.path.join(out, 'allround_%s.json.gz' % key), 'wb') as f:
                f.write(rawa)
            allround[key] = {'url': url, 'bytes': len(rawa)}
            print('allround %s: %d bytes' % (key, len(rawa)))
        except Exception as e:
            allround[key] = {'url': url, 'error': str(e)}
            print('allround %s FAIL: %s' % (key, e))
    meta['sources']['allround'] = {
        'repo': 'https://github.com/Wendystar0628/AI-All-Round-Bench',
        'site': 'https://octathlon.wendystars.com/decathlon/',
        'branch': 'gh-pages',
        'files': allround}

    # v2.10.0：事实性主图与辅助测评信源。单源失败写入 meta，不拿旧值/其他榜单补位。
    fact_sources = (
        ('epoch', 'https://epoch.ai/data/benchmarks.csv', 'epoch_benchmarks.csv.gz'),
        ('vectara', 'https://raw.githubusercontent.com/vectara/hallucination-leaderboard/main/README.md',
         'vectara_hhem_readme.md.gz'),
    )
    for key, url, filename in fact_sources:
        try:
            rawf = fetch(url)
            with gzip.open(os.path.join(out, filename), 'wb') as f:
                f.write(rawf)
            meta['sources'][key] = {'url': url, 'bytes': len(rawf)}
            print('%s: %d bytes' % (key, len(rawf)))
        except Exception as e:
            meta['sources'][key] = {'url': url, 'error': str(e)}
            print('%s FAIL: %s' % (key, e))

    try:
        meta['sources']['aa_omniscience'] = fetch_omniscience(out)
        print('aa_omniscience: full manifest %d configs' %
              meta['sources']['aa_omniscience']['model_configs'])
    except Exception as e:
        meta['sources']['aa_omniscience'] = {
            'url': 'https://artificialanalysis.ai/evaluations/omniscience', 'error': str(e)}
        print('aa_omniscience FAIL: %s' % e)

    # v2.7.1：AA 模型页开源权重标记（面包屑 Open weights model / Proprietary model）。
    # 全量有分 slug 每周自抓 → 新模型上榜当周自动定源，不留人工尾巴；单页失败重试≤2，
    # 仍失败记 missing（build 侧回退 AIHOT/家族兜底并在周更报告列出）。
    models_ok, models_missing = 0, []
    for s in slugs:
        url = 'https://artificialanalysis.ai/models/' + s
        rawm = None
        for attempt in range(3):
            try:
                rawm = fetch(url)
                break
            except Exception as e:
                if attempt == 2:
                    print('model page FAIL %s: %s' % (s, e))
        if rawm is None:
            models_missing.append(s)
            continue
        with gzip.open(os.path.join(out, 'aa_model_%s.html.gz' % s), 'wb') as f:
            f.write(model_evidence(rawm))   # v2.8.0：只存定源证据片段，整页 26MB/周不入库
        models_ok += 1
    meta['sources']['aa_models'] = {'url_pattern': 'https://artificialanalysis.ai/models/<slug>',
                                    'ok': models_ok, 'missing': models_missing}
    print('aa model pages: %d ok, %d missing' % (models_ok, len(models_missing)))

    with open(os.path.join(out, 'meta.json'), 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    print('RAW DIR:', out)


if __name__ == '__main__':
    main()