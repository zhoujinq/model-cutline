"""v2.21.0 《赛博斗蛐蛐主榜》验收：数据版本、默认首屏、锚点名次、缺项处理、原有 1–7 榜不回归。"""
import gzip
import json
import os
import re
import subprocess
import sys
import tempfile
import shutil
from pathlib import Path
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)


def read(rel):
    with open(os.path.join(ROOT, rel), encoding='utf-8') as f:
        return f.read()


def board_from_node():
    script = (
        "import('./src/core.js').then(async c => {"
        "const fs = await import('node:fs');"
        "const d = JSON.parse(fs.readFileSync('src/data/latest.json', 'utf8'));"
        "const b = c.cricketBoard(d.allround.models, d.aa, d.aihot);"
        "console.log(JSON.stringify(b)); })"
    )
    p = subprocess.run(['node', '-e', script], cwd=ROOT, capture_output=True, encoding='utf-8', timeout=60)
    if p.returncode != 0:
        raise AssertionError(p.stderr)
    return json.loads(p.stdout)


class TestCricketData(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d = json.loads(read('src/data/latest.json'))
        cls.base = json.loads(read('src/data/snapshot_20261223T071019Z.json'))

    def test_versions(self):
        m = self.d['meta']
        self.assertEqual(m['version'], 'v2.21.0')
        self.assertEqual(m['sources']['aa_board']['index_version'], '5.1.1')
        self.assertEqual(self.d['allround']['updated'], '2026-12-23')
        self.assertEqual(self.d['allround']['counts']['models'], 37)
        self.assertEqual(len(self.d['allround']['models']), 37)
        self.assertEqual(m['sources']['aihot'].get('snapshot'), '2026-12-23')
        self.assertEqual(len(self.d['aihot']), 49)
        self.assertEqual(self.d['aihot'], self.base['aihot'], 'AIHOT 沿用 2026-12-23 快照，不应变化')

    def _board(self, stamp, name='aa_board.html.gz'):
        import build_data_v2 as b
        with gzip.open(os.path.join(HERE, 'data', 'raw', stamp, name), 'rt', encoding='utf-8') as f:
            return {x['name']: x['i_page'] for x in b.parse_board(f.read())}

    def test_aa_public_board_seven_changes_and_anchors(self):
        new = self._board(self.d['meta']['stamp'], 'aa_board_v511.html.gz')
        old = self._board('20261223T071019Z')
        changed = {n: (old.get(n), v) for n, v in new.items() if old.get(n) != v}
        self.assertEqual(changed, {
            'DeepSeek V4.1 Flash 1214 Max': (38.0, 40.0),
            'Gemini 4 Hydrogen Xhigh': (50.0, 51.0),
            'Kimi K3.2 Flash Max': (43.0, 44.0),
            'Ling 3.2 Flash': (29.0, 30.0),
            'Mistral 5 Nano Max': (33.0, 34.0),
            'Step 5': (36.0, 37.0),
            'SubQ Savant 1.5': (37.0, 38.0),
        })
        self.assertEqual(new['Claude Opus 5.6 Max, Default Fallback'], 65.0)
        self.assertEqual(new['Claude Fable 5.2 Max, Default Fallback'], 62.0)
        self.assertEqual(new['GPT-6.3 Astra Max'], 61.0)

    def test_aa_rows_match_public_board_and_only_expected_configs_change(self):
        old = {(r['n'], r['e']): r for r in self.base['aa']}
        diffs = {}
        for r in self.d['aa']:
            o = old[(r['n'], r['e'])]
            if o['i'] != r['i']:
                diffs[(r['n'], r['e'])] = (o['i'], r['i'])
            for k in set(o) | set(r):
                if k == 'i':
                    continue
                self.assertEqual(o.get(k), r.get(k), '%s %s 的 %s 不应变化' % (r['n'], r['e'], k))
        self.assertEqual(diffs, {
            ('DeepSeek V4.1 Flash 1214', 'max'): (38, 40),
            ('DeepSeek V4.1 Flash 1214', 'high'): (36, 37),
            ('Gemini 4 Hydrogen', 'xhigh'): (50, 51),
            ('Grok 4.7', 'high'): (33, 34),
            ('Kimi K3.2 Flash', 'max'): (43, 44),
            ('Ling 3.2 Flash', ''): (29, 30),
            ('MiniMax-M4', 'low'): (37, 38),
            ('Mistral 5 Nano', 'max'): (33, 34),
            ('Muse Ember 1.1', 'xhigh'): (35, 36),
            ('Muse Wonder', 'high'): (36, 37),
            ('Step 5', ''): (36, 37),
            ('SubQ Savant 1.5', ''): (37, 38),
        })
        self.assertEqual(len(self.d['aa']), len(self.base['aa']))

    def test_aa_config_provenance(self):
        audit = self.d['meta']['robustness']['aa']['index_sources']
        self.assertEqual(audit['verified'], 98)
        self.assertEqual((audit['prior_version'], audit['prior_date']), ('5.1', '2026-12-23'))
        old = {r['slug']: r['i'] for r in self.base['aa']}
        prior = [r for r in self.d['aa'] if r['slug'] in audit['prior_slugs']]
        self.assertEqual(len(prior), 12)
        self.assertEqual({r['n'] for r in prior}, {'Claude Opus 5.5', 'Claude Sonnet 5.5',
                                                  'DeepSeek V4.1 Flash 1017', 'Muse Glimmer'})
        self.assertTrue(all(r['i'] == old[r['slug']] for r in prior))

    def test_allround_new_model(self):
        rows = {r['n']: r for r in self.d['allround']['models']}
        self.assertEqual(rows['Claude Sonnet 5.6']['total'], 76.6)
        self.assertEqual(rows['Claude Sonnet 5.6']['rank'], 5)
        self.assertEqual(rows['GPT 6.3 Astra']['rank'], 1)
        self.assertEqual(rows['Claude Opus 5.6']['rank'], 2)
        old = {r['n']: r['total'] for r in self.base['allround']['models']}
        for n, t in old.items():
            self.assertEqual(rows[n]['total'], t, n)

    def test_other_sources_unchanged(self):
        for k in ('vectara', 'omniscience', 'image', 'video'):
            self.assertEqual(self.d[k], self.base[k], k)
        # 事实准确率行带着 AA 智能分；除智能分外其余字段不变
        strip = lambda rows: [{k: v for k, v in r.items() if k != 'i'} for r in rows]
        self.assertEqual(strip(self.d['facts']), strip(self.base['facts']))


class TestCricketBoard(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.b = board_from_node()

    def test_full_python_browser_parity(self):
        import robustness
        data = json.loads(read('src/data/latest.json'))
        rows = robustness.cricket_official(data['allround']['models'], data['aa'], data['aihot'])
        self.assertEqual((len(rows), len(self.b['reference'])), (23, 51))
        keys = ('n', 'allround', 'aa', 'aihot', 'score', 'rank')
        self.assertEqual([[r[k] for k in keys] for r in rows],
                         [[r[k] for k in keys] for r in self.b['official']])

    def test_anchor_top_two(self):
        off = self.b['official']
        self.assertEqual(off[0]['n'], 'GPT 6.3 Astra')
        self.assertEqual(off[0]['rank'], 1)
        self.assertEqual(off[1]['n'], 'Claude Opus 5.6')
        self.assertEqual(off[1]['rank'], 2)

    def test_official_rows_are_complete_and_weighted_raw(self):
        for r in self.b['official']:
            self.assertTrue(r['complete'], r['n'])
            self.assertEqual(r['missing'], [])
            want = 0.6 * r['allround'] + 0.2 * r['aa'] + 0.2 * r['aihot']
            self.assertAlmostEqual(r['score'], want, places=9, msg=r['n'])
        scores = [r['score'] for r in self.b['official']]
        self.assertEqual(scores, sorted(scores, reverse=True))
        self.assertAlmostEqual(self.b['official'][0]['score'], 83.06, places=6)
        self.assertAlmostEqual(self.b['official'][1]['score'], 82.72, places=6)

    def test_missing_rows_go_to_reference_without_zero_fill(self):
        ref = {r['n']: r for r in self.b['reference']}
        self.assertTrue(ref)
        names = [r['n'] for r in self.b['official']]
        w = {'allround': 0.6, 'aa': 0.2, 'aihot': 0.2}
        for n, r in ref.items():
            self.assertNotIn(n, names)
            self.assertIsNone(r['rank'])
            self.assertTrue(r['missing'], n)
            parts = {'allround': r['allround'], 'aa': r['aa'], 'aihot': r['aihot']}
            have = {k: v for k, v in parts.items() if v is not None}
            self.assertEqual(set(r['missing']), set(parts) - set(have), n)
            want = sum(w[k] * v for k, v in have.items()) / sum(w[k] for k in have)
            self.assertAlmostEqual(r['score'], want, places=9, msg=n)
        # 缺项高分模型确实存在：GPT 6.2 Astra 缺 AA，参考分高于正式第 3 名，若混排会插到第 3
        self.assertIn('aa', ref['GPT 6.2 Astra']['missing'])
        self.assertGreater(ref['GPT 6.2 Astra']['score'], self.b['official'][2]['score'])

    def test_aliases_join_same_model(self):
        off = {r['n']: r for r in self.b['official']}
        self.assertEqual(off['Gemini 4 Helium']['aa'], 55)
        self.assertEqual(off['Hy4']['aa'], 32)
        ref = {r['n']: r for r in self.b['reference']}
        self.assertEqual(ref['ERNIE 5.5 Flash']['aa'], 29)
        self.assertNotIn('Gemini Helium', ref)
        self.assertNotIn('Tencent Hy4', ref)


class TestCricketPage(unittest.TestCase):
    def test_default_first_screen_and_name(self):
        html = read('src/_template_v2.html')
        app = read('src/app.js')
        self.assertIn('data-view="cricket" aria-selected="true">《赛博斗蛐蛐主榜》</button>', html)
        self.assertIn('id="panel-cricket"', html)
        self.assertIn('<h2>《赛博斗蛐蛐主榜》</h2>', app)
        self.assertIn("view: h || 'cricket'", app)
        self.assertIn("setView(p0.view || 'cricket', true)", app)
        self.assertIn('参考区（缺项）', app)
        self.assertIn('重新归一', app)
        nos = re.findall(r'<span class="vno">(\d)</span>', html)
        self.assertEqual(nos, ['1', '2', '3', '4', '5', '6', '7'])
        for v in ('cost', 'allround', 'price', 'fact', 'time', 'ttft', 'ttfat'):
            self.assertIn('id="panel-%s"' % v, html)

    def test_embedded_text_stays_data_and_fresh_status_is_not_stale(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp, 'src')
            (src / 'data').mkdir(parents=True)
            for name in ('build_site_v2.py', '_template_v2.html', 'app.js', 'core.js'):
                shutil.copyfile(Path(HERE, name), src / name)
            d = json.loads(read('src/data/latest.json'))
            d['meta']['sources']['aihot'] = {'status': 'fresh', 'snapshot': '2026-12-25'}
            d['meta']['robustness'].update(aihot_status='fresh', aihot_snapshot='2026-12-25')
            d['allround']['models'][0]['n'] = '<b>__APP__ & __VER__</b> </script> <!-- <script>'
            (src / 'data' / 'latest.json').write_text(json.dumps(d), encoding='utf-8')
            subprocess.run([sys.executable, 'build_site_v2.py'], cwd=src, check=True,
                           env=dict(os.environ, PYTHONIOENCODING='utf-8'), capture_output=True)
            page = Path(tmp, 'index.html').read_text(encoding='utf-8')
            self.assertIn('<span>AIHOT 2026-12-25</span>', page)
            self.assertNotIn('AIHOT 沿用', page)
            blob = page.split('window.__DATA__ = ', 1)[1].split(';\n', 1)[0]
            self.assertNotIn('<', blob)
            self.assertEqual(json.loads(blob), d)

    def test_built_index_contains_board(self):
        html = read('index.html')
        self.assertIn('《赛博斗蛐蛐主榜》', html)
        self.assertIn('function cricketBoard', html)
        self.assertIn('<title>模型斩杀线v2.21.0-20261225</title>', html)


if __name__ == '__main__':
    unittest.main()
