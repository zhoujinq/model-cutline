"""v2.19.0 斩杀镜时光机闸门：解析契约 / 选档闸门 / 每周 JSON 不变量 / 逐字节可复现 / 与今天交叉验证。

跑法（在 src 目录下）：python -m unittest test_timemachine
覆盖：
  * 解析契约：'$undefined' 不当 0、三种成本形态、缺 name 只有 shortName、去重键不折叠思考档、
    intelligenceIndex=null + scores 的配置不被当解析失败丢掉；
  * 名称切分：'(0902)' 这类不是思考档，必须留在基座名里；
  * 行口径：国家 / logo / 官网 / 开源 override 一律沿用 build_data_v2 的站内口径；
  * 每周 JSON 不变量：counts 自洽、_id 唯一且带周前缀、best 与行一致、存档时间与 ts 一致；
  * manifest 与 raw 存档 sha256 一致，且「选档时看到的数」＝「入库的数」；
  * --check 逐字节一致（可复现）；
  * 12-20 期与今天 latest.json 交叉验证（同名同档同厂商的智能分中位差 ≤0.5）。
"""
import hashlib
import json
import os
import re
import subprocess
import sys
import unittest
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import timemachine_lib as L          # noqa: E402
import timemachine_build as B        # noqa: E402
from build_data_v2 import OFFICIAL, country_of, logo_dark, logo_of  # noqa: E402

WEEK_RE = re.compile(r'^\d{4}-\d{2}-\d{2}$')
TS_RE = re.compile(r'^\d{14}$')
CAP_RE = re.compile(r'^\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC$')
EFFORTS = ('', 'max', 'xhigh', 'high', 'medium', 'low', 'non-reasoning', 'minimal')
ROW_KEYS = ('n', 'e', 'c', 'color', 'i', 'ct', 'tpt', 't', 'ttft', 'ttfat', 'cn', 'o',
            'country', 'slug', 'logo', 'logoDark', 'pr', 'rel', 'web', '_id')


def load_week(week):
    with open(os.path.join(L.OUT, '%s.json' % week), encoding='utf-8') as f:
        return json.load(f)


def nk(s):
    return (s or '').lower().replace(' ', '')


class TestParseContract(unittest.TestCase):
    """存档解析：字段缺失标记、成本形态、去重键。"""

    def test_val_missing_markers(self):
        for bad in (None, '', '   ', '$undefined', 'undefined', 'null', True, False, [], {}):
            self.assertIsNone(L.val(bad), bad)

    def test_val_zero_is_not_missing(self):
        self.assertEqual(L.val(0), 0)
        self.assertEqual(L.val(0.0), 0.0)

    def test_val_non_finite_floats_are_missing(self):
        self.assertIsNone(L.val(float('nan')))
        self.assertIsNone(L.val(float('inf')))
        self.assertIsNone(L.val(float('-inf')))
        self.assertEqual(L.val(3.5), 3.5)
        self.assertEqual(L.val('x'), 'x')

    def test_cost_of_three_shapes(self):
        self.assertEqual(L.cost_of({'intelligenceIndexCostPerTask': {'cost': {'total': 1.25}}}), 1.25)
        self.assertEqual(L.cost_of({'intelligenceIndexCostPerTask': 2.5}), 2.5)
        self.assertIsNone(L.cost_of({'intelligenceIndexCostPerTask': '$undefined'}))
        self.assertIsNone(L.cost_of({'intelligenceIndexCostPerTask': {'cost': {'total': '$undefined'}}}))
        self.assertIsNone(L.cost_of({'intelligenceIndexCostPerTask': {'cost': 1}}))   # cost 不是对象
        self.assertIsNone(L.cost_of({}))

    def test_cost_shape(self):
        self.assertEqual(L.cost_shape({'intelligenceIndexCostPerTask': {'cost': {'total': 1}}}), 'nested')
        self.assertEqual(L.cost_shape({'intelligenceIndexCostPerTask': 1}), 'flat')
        self.assertIsNone(L.cost_shape({'intelligenceIndexCostPerTask': '$undefined'}))
        self.assertIsNone(L.cost_shape({}))

    def test_scan_objects_ignores_braces_in_strings(self):
        text = '{"a":"}{ 怪","b":{"c":1}} {"d":2}'
        objs = [json.loads(x) for x in L.scan_objects(text)]
        self.assertEqual(len(objs), 2)
        self.assertEqual(objs[0]['a'], '}{ 怪')
        self.assertEqual(objs[0]['b']['c'], 1)
        self.assertEqual(objs[1]['d'], 2)

    def test_regex_objects_finds_nested_objects(self):
        text = 'noise {"id":"x","name":"n","v":1} tail'
        objs = [json.loads(x) for x in L.regex_objects(text)]
        self.assertEqual(len(objs), 1)
        self.assertEqual(objs[0]['id'], 'x')

    def test_all_models_keeps_thinking_tiers(self):
        """同一 release 的不同思考档必须都留下——去重键不能拿 release.slug。"""
        text = ('{"id":"cfg-high","name":"M","slug":"m-high","intelligenceIndex":50,'
                '"release":{"slug":"m","name":"M"},"suffix":"High"} '
                '{"id":"cfg-max","name":"M","slug":"m-max","intelligenceIndex":52,'
                '"release":{"slug":"m","name":"M"},"suffix":"Max"}')
        got = L.all_models(text)
        self.assertEqual(len(got), 2)
        self.assertEqual({o['suffix'] for o in got.values()}, {'High', 'Max'})

    def test_all_models_keeps_unscored_configs(self):
        """intelligenceIndex=null 且带 scores 的配置是「未算分」，不是解析失败，必须保留在 population 里。"""
        text = ('{"id":"a","name":"Scored","slug":"s1","intelligenceIndex":40} '
                '{"id":"b","name":"Unscored","slug":"s2","intelligenceIndex":null,"scores":{"gpqa":1}}')
        got = L.all_models(text)
        self.assertEqual(len(got), 2)
        self.assertIn('b', got)

    def test_all_models_requires_identity(self):
        text = ('{"intelligenceIndex":40,"slug":"no-name"} '
                '{"name":"NoSlug","intelligenceIndex":40} '
                '{"name":"Neither","slug":"s","foo":1}')
        self.assertEqual(len(L.all_models(text)), 0)

    def test_all_models_keeps_most_complete_duplicate(self):
        text = ('{"id":"dup","name":"M","slug":"s","intelligenceIndex":40} '
                '{"id":"dup","name":"M","slug":"s","intelligenceIndex":40,'
                '"modelCreatorName":"Anthropic","releaseDate":"2026-01-01"}')
        got = L.all_models(text)
        self.assertEqual(len(got), 1)
        self.assertEqual(got['dup']['modelCreatorName'], 'Anthropic')

    def test_short_name_only_is_accepted(self):
        """后期对象缺 name，只有 shortName，也必须能解析。"""
        text = '{"id":"sn","shortName":"Only Short","slug":"s","intelligenceIndex":33}'
        got = L.all_models(text)
        self.assertEqual(len(got), 1)
        self.assertEqual(got['sn']['shortName'], 'Only Short')


class TestGate(unittest.TestCase):
    """选档闸门：常量 + 抽一档真存档验证。"""

    def test_gate_constants(self):
        self.assertEqual((L.MIN_POP, L.MIN_ROWS, L.MIN_COST), (250, 60, 30))

    def test_parse_archive_gate_matches_manifest(self):
        with open(os.path.join(L.RAW, 'manifest.json'), encoding='utf-8') as f:
            man = json.load(f)
        rec = [w for w in man['weeks'] if w['week'] == '2026-12-20'][0]
        parsed = L.parse_archive(rec['ts'])
        gate = L.gate_of(parsed)
        self.assertTrue(gate['pass'])
        self.assertGreaterEqual(gate['population'], L.MIN_POP)
        self.assertGreaterEqual(gate['rows'], L.MIN_ROWS)
        self.assertGreaterEqual(gate['with_cost'], L.MIN_COST)
        picked = [c for c in rec['candidates'] if c['ts'] == rec['ts']]
        self.assertEqual(len(picked), 1)
        self.assertEqual(picked[0]['gate'], gate)          # 选档时看到的数 == 重新解析的数
        self.assertEqual(parsed['population'], gate['population'])
        self.assertEqual(len(parsed['live']), gate['rows'])


class TestNameSplit(unittest.TestCase):
    """思考档切分：'(0902)' 这类不是档位，必须留在基座名里。"""

    def test_paren_date_is_not_effort(self):
        self.assertEqual(B.split_name('Qwen3.8 Max (0902)'), ('Qwen3.8 Max (0902)', '', ''))

    def test_paren_effort(self):
        self.assertEqual(B.split_name('Claude Opus 5 (High)'), ('Claude Opus 5', 'high', 'High'))
        self.assertEqual(B.split_name('Foo (Non-Reasoning)'), ('Foo', 'non-reasoning', 'Non-Reasoning'))

    def test_tail_effort(self):
        self.assertEqual(B.split_name('Bar High'), ('Bar', 'high', 'High'))
        self.assertEqual(B.split_name('Baz'), ('Baz', '', ''))

    def test_effort_of_tokens(self):
        self.assertEqual(B.effort_of('xhigh'), 'xhigh')
        self.assertEqual(B.effort_of('X-High'), 'xhigh')
        self.assertEqual(B.effort_of('high'), 'high')
        self.assertEqual(B.effort_of('non-reasoning'), 'non-reasoning')
        self.assertEqual(B.effort_of('Max, Default Fallback'), 'max')
        self.assertIsNone(B.effort_of('0902'))
        self.assertIsNone(B.effort_of('Sol'))


class TestRowOf(unittest.TestCase):
    """行口径：与站内 aa 行同 schema，厂商口径沿用 build_data_v2。"""

    def test_row_from_release_and_suffix(self):
        o = {
            'name': 'Claude Opus 5 (High)', 'shortName': 'Opus 5', 'slug': 'claude-opus-5',
            'intelligenceIndex': 63.05123456,
            'intelligenceIndexCostPerTask': {'cost': {'total': 2.3368591}},
            'modelCreatorName': 'Anthropic', 'modelCreatorColor': '#D97757',
            'release': {'name': 'Claude Opus 5', 'slug': 'claude-opus-5'},
            'suffix': 'High', 'releaseDate': '2026-08-01',
            'intelligenceIndexTimePerTask': 340.965,
            'outputSpeed': 88.1234, 'timeToFirstToken': 1.23456, 'timeToFirstAnswerToken': 2.34567,
            'isOpenWeights': False, 'price1mInputTokens': 5, 'price1mOutputTokens': 25,
            'cacheHitPrice': '$undefined',
        }
        r = B.row_of(o, '20260823', 7)
        self.assertEqual(r['n'], 'Claude Opus 5')
        self.assertEqual(r['e'], 'high')
        self.assertEqual(r['es'], 'High')            # 原始后缀与归一档位不同 → 保留 es
        self.assertEqual(r['i'], 63.0512)            # 4 位小数
        self.assertEqual(r['ct'], 2.336859)          # 6 位小数
        self.assertEqual(r['tpt'], 5.68)             # 存档是秒，站内是分钟
        self.assertEqual((r['t'], r['ttft'], r['ttfat']), (88.123, 1.235, 2.346))
        self.assertEqual((r['cn'], r['country']), (0, 'us'))
        self.assertEqual(r['logo'], 'assets/logos/anthropic.svg')
        self.assertEqual(r['logoDark'], logo_dark(r['logo']))
        self.assertEqual(r['web'], 'https://www.anthropic.com')
        self.assertEqual(r['pr'], [None, 5, 25, None])
        self.assertEqual(r['rel'], '2026-08-01')
        self.assertEqual(r['_id'], 't20260823-0007')
        self.assertNotIn('est', r)

    def test_row_without_release_keeps_date_suffix(self):
        o = {'name': 'Qwen3.8 Max (0902)', 'slug': 'qwen38-max', 'intelligenceIndex': 45.42,
             'intelligenceIndexCostPerTask': 1.5, 'modelCreatorName': 'Alibaba',
             'intelligenceIndexIsEstimated': True}
        r = B.row_of(o, '20260920', 1)
        self.assertEqual(r['n'], 'Qwen3.8 Max (0902)')
        self.assertEqual(r['e'], '')
        self.assertNotIn('es', r)
        self.assertEqual(r['ct'], 1.5)
        self.assertEqual((r['cn'], r['country']), (1, 'cn'))
        self.assertEqual(r['logo'], 'assets/logos/qianwen.svg')
        self.assertEqual(r['web'], 'https://www.qwen.ai')
        self.assertEqual(r['pr'], [None, None, None, None])
        self.assertEqual(r['est'], 1)

    def test_row_unknown_creator_is_other(self):
        o = {'name': 'Mystery 1', 'slug': 'm1', 'intelligenceIndex': 30,
             'intelligenceIndexCostPerTask': {'cost': {'total': '$undefined'}},
             'modelCreatorName': 'Nowhere Lab'}
        r = B.row_of(o, '20261220', 3)
        self.assertEqual(r['country'], 'other')
        self.assertEqual(r['cn'], 0)
        self.assertIsNone(r['logo'])
        self.assertEqual(r['logoDark'], 0)
        self.assertIsNone(r['web'])
        self.assertIsNone(r['ct'])

    def test_open_override_wins_over_flag(self):
        o = {'name': 'Kimi K3.1 Pro', 'slug': 'kimi-k31-pro', 'intelligenceIndex': 43.06,
             'modelCreatorName': 'Kimi', 'isOpenWeights': False}
        self.assertEqual(B.row_of(o, '20261220', 2)['o'], 1)   # 站内 override 判开源

    def test_best_of(self):
        rows = [{'n': 'A', 'e': '', 'c': 'X', 'i': 50.0, 'ct': 1.0},
                {'n': 'B', 'e': '', 'c': 'X', 'i': 50.0, 'ct': 2.0},
                {'n': 'C', 'e': '', 'c': 'X', 'i': 49.9, 'ct': 0.5}]
        self.assertEqual(B.best_of(rows, lambda r: True)['n'], 'B')   # 同分按名字取大
        self.assertIsNone(B.best_of([], lambda r: True))


class TestWeekFiles(unittest.TestCase):
    """18 周 JSON + index.json 的不变量。"""

    @classmethod
    def setUpClass(cls):
        with open(os.path.join(L.OUT, 'index.json'), encoding='utf-8') as f:
            cls.index = json.load(f)
        cls.weeks = [w['week'] for w in cls.index['weeks']]
        cls.data = {w: load_week(w) for w in cls.weeks}

    def test_index_shape_and_sundays(self):
        self.assertEqual(self.index['count'], 52)   # v2.28.0：2026-01-04 ~ 2026-12-27 共 52 个周日
        self.assertEqual(len(self.weeks), 52)
        days = [date.fromisoformat(w) for w in self.weeks]
        for d in days:
            self.assertEqual(d.weekday(), 6, '%s 不是周日' % d)
        for a, b in zip(days, days[1:]):
            self.assertEqual((b - a).days, 7)
        self.assertEqual(self.weeks[0], '2026-01-04')
        self.assertEqual(self.weeks[-1], '2026-12-27')

    def test_captured_matches_ts(self):
        """回归：14 位 ts 没有 T，小时/分钟下标曾错位成 '25:51' 这种值。"""
        for w in self.weeks:
            m = self.data[w]['meta']
            ts = m['ts']
            self.assertRegex(ts, TS_RE)
            self.assertRegex(m['captured'], CAP_RE)
            self.assertEqual(m['captured'], '%s-%s-%s %s:%s UTC' % (
                ts[0:4], ts[4:6], ts[6:8], ts[8:10], ts[10:12]), w)

    def test_url_and_diff_days(self):
        for w in self.weeks:
            m = self.data[w]['meta']
            self.assertTrue(0 <= m['diff_days'] <= 3, w)
            self.assertIn(m['ts'], m['url'])
            self.assertIn('id_', m['url'])
            self.assertIn('artificialanalysis.ai/leaderboards/models', m['url'])
            self.assertIsNone(m['index_version'])   # 历史页面查不到指数版本号，不许编

    def test_counts_self_consistent(self):
        for w in self.weeks:
            m, rows = self.data[w]['meta'], self.data[w]['aa']
            c = m['counts']
            self.assertEqual(c['rows'], len(rows), w)
            self.assertEqual(c['models'], len({(nk(r['n']), r['c']) for r in rows}), w)
            self.assertEqual(c['ge30'], sum(1 for r in rows if r['i'] >= 30), w)
            self.assertEqual(c['with_cost'], sum(1 for r in rows if r['ct'] is not None), w)
            if w < '2026-08-23':   # v2.28.0 补入的早期周：配置数本来就少，且 06-14 前没有每任务成本
                self.assertGreaterEqual(c['population'], 150, w)
            else:
                self.assertGreaterEqual(c['population'], L.MIN_POP, w)
                self.assertGreaterEqual(c['with_cost'], L.MIN_COST, w)
            self.assertGreaterEqual(c['rows'], L.MIN_ROWS, w)
            self.assertLessEqual(c['rows'], c['population'], w)

    def test_row_ids_unique_and_week_prefixed(self):
        for w in self.weeks:
            rows = self.data[w]['aa']
            ids = [r['_id'] for r in rows]
            self.assertEqual(len(ids), len(set(ids)), w)
            pat = re.compile(r'^t%s-\d{4}$' % w.replace('-', ''))
            for i in ids:
                self.assertRegex(i, pat)

    def test_row_schema_and_site_conventions(self):
        for w in self.weeks:
            for r in self.data[w]['aa']:
                for k in ROW_KEYS:
                    self.assertIn(k, r, '%s %s 缺字段 %s' % (w, r.get('n'), k))
                self.assertIsInstance(r['i'], float)
                self.assertTrue(r['ct'] is None or isinstance(r['ct'], float))
                self.assertIn(r['e'], EFFORTS)
                self.assertIn(r['country'], ('cn', 'us', 'other'))
                self.assertEqual(r['cn'], 1 if r['country'] == 'cn' else 0)
                self.assertEqual(len(r['pr']), 4)
                self.assertEqual(r['country'], country_of(r['c']), w)      # 国家沿用站内名单
                self.assertEqual(r['logo'], logo_of(r['c']), w)            # logo 沿用站内素材
                self.assertEqual(r['web'], OFFICIAL.get(r['c']), w)        # 官网沿用站内表

    def test_best_matches_rows(self):
        for w in self.weeks:
            m, rows = self.data[w]['meta'], self.data[w]['aa']
            self.assertEqual(m['best']['cn'], B.best_of(rows, lambda r: r['country'] == 'cn'), w)
            self.assertEqual(m['best']['us'], B.best_of(rows, lambda r: r['country'] == 'us'), w)
            cn, us = m['best']['cn'], m['best']['us']
            if cn and us:
                self.assertEqual(m['best']['gap'], round(us['i'] - cn['i'], 2), w)
            for side in ('cn_outside_site_set', 'us_outside_site_set'):
                v = m[side]
                self.assertTrue(v is None or set(v) == {'n', 'e', 'c', 'i', 'ct'}, w)

    def test_notes_first_line_and_spike_note(self):
        for w in self.weeks:
            notes = self.data[w]['meta']['notes']
            self.assertIsInstance(notes, list)
            self.assertIn('未标注', notes[0])
            self.assertIn('本周内可比', notes[0])
        self.assertGreaterEqual(len(self.data['2026-10-25']['meta']['notes']), 2)

    def test_index_matches_week_files(self):
        for entry in self.index['weeks']:
            w = entry['week']
            self.assertEqual(entry['file'], 'timemachine/%s.json' % w)
            self.assertTrue(os.path.exists(os.path.join(ROOT, entry['file'].replace('/', os.sep))))
            m = self.data[w]['meta']
            for k in ('week', 'ts', 'captured', 'diff_days'):
                self.assertEqual(entry[k], m[k], w)
            for k in ('population', 'rows', 'models', 'ge30', 'with_cost'):
                self.assertEqual(entry[k], m['counts'][k], w)
            self.assertEqual(entry['cn'], m['best']['cn'], w)
            self.assertEqual(entry['us'], m['best']['us'], w)
            self.assertEqual(entry['gap'], m['best']['gap'], w)

    def test_notes_file_present(self):
        self.assertTrue(os.path.exists(L.NOTES))
        with open(L.NOTES, encoding='utf-8') as f:
            notes = json.load(f)
        self.assertIsInstance(notes, dict)
        self.assertIn('2026-10-25', notes)
        self.assertTrue(all(isinstance(v, list) for v in notes.values()))


class TestManifestRaw(unittest.TestCase):
    """manifest 与 raw 存档：sha256 一致、选档数 == 入库数。"""

    @classmethod
    def setUpClass(cls):
        with open(os.path.join(L.RAW, 'manifest.json'), encoding='utf-8') as f:
            cls.man = json.load(f)

    def test_weeks_and_files(self):
        self.assertEqual(len(self.man['weeks']), 52)
        self.assertGreaterEqual(len(self.man['files']), 18)
        for ts, f in self.man['files'].items():
            self.assertRegex(ts, TS_RE)
            self.assertEqual(f['file'], '%s.html.gz' % ts)
            p = os.path.join(L.RAW, f['file'])
            self.assertTrue(os.path.exists(p), f['file'])
            with open(p, 'rb') as fh:
                raw = fh.read()
            self.assertEqual(hashlib.sha256(raw).hexdigest(), f['sha256'], f['file'])
            self.assertEqual(len(raw), f['gzip_bytes'], f['file'])

    def test_picked_gate_equals_stored_counts(self):
        for rec in self.man['weeks']:
            self.assertIn(rec['ts'], self.man['files'])
            self.assertTrue(rec['candidates'])
            picked = [c for c in rec['candidates'] if c['ts'] == rec['ts']]
            self.assertEqual(len(picked), 1, rec['week'])
            gate = picked[0]['gate']
            self.assertTrue(gate['pass'], rec['week'])
            m = load_week(rec['week'])['meta']
            self.assertEqual(gate['population'], m['counts']['population'], rec['week'])
            self.assertEqual(gate['rows'], m['counts']['rows'], rec['week'])
            self.assertEqual(gate['with_cost'], m['counts']['with_cost'], rec['week'])
            self.assertEqual(rec['captured'], m['captured'], rec['week'])


class TestReproducible(unittest.TestCase):
    def test_check_byte_identical(self):
        r = subprocess.run([sys.executable, 'timemachine_build.py', '--check'],
                           cwd=HERE, capture_output=True, encoding='utf-8', env=dict(os.environ, PYTHONIOENCODING='utf-8'))
        self.assertEqual(r.returncode, 0, (r.stdout or '')[-1500:] + (r.stderr or '')[-1500:])
        self.assertIn('全部一致', r.stdout)


class TestCrossValidateToday(unittest.TestCase):
    """12-20 期 vs 今天 latest.json：同名同档同厂商的智能分应基本一致（指数版本可能不同，只卡中位差）。"""

    def test_median_diff_small(self):
        with open(os.path.join(HERE, 'data', 'latest.json'), encoding='utf-8') as f:
            latest = json.load(f)
        tm = load_week('2026-12-20')
        key = lambda r: (nk(r['n']), (r.get('e') or '').lower(), (r.get('c') or '').lower())
        lat = {}
        for r in latest['aa']:
            lat.setdefault(key(r), r['i'])
        diffs = [r['i'] - lat[key(r)] for r in tm['aa'] if key(r) in lat]
        self.assertGreaterEqual(len(diffs), 50, '匹配行数过少，交叉验证失去意义')
        absd = sorted(abs(x) for x in diffs)
        self.assertLessEqual(absd[len(absd) // 2], 0.5)
        # v2.21.0：AA Intelligence Index 升到 v5.1.1 后，少数配置的整数分真实变动 1–2 分
        # （如 DeepSeek V4.1 Flash 1214 max 38→40），最大差不再 ≤1；整体一致性仍由中位差 ≤0.5 把关，
        # 最大差只拦明显错位（>3）。
        self.assertLessEqual(absd[-1], 3.0)


if __name__ == '__main__':
    unittest.main()
