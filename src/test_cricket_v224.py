"""v2.25.0 《赛博斗蛐蛐主榜》九列改版验收：新增 6 列的真实数据来源、覆盖率、方向排名与排序。"""
import json
import os
import subprocess
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

DOMAINS = ['coding', 'reasoning', 'professional', 'knowledge']


def read(rel):
    with open(os.path.join(ROOT, rel), encoding='utf-8') as f:
        return f.read()


def board_from_node(expr='b'):
    script = (
        "import('./src/core.js').then(async c => {"
        "const fs = await import('node:fs');"
        "const d = JSON.parse(fs.readFileSync('src/data/latest.json', 'utf8'));"
        "const b = c.cricketBoard(d.allround.models, d.aa, d.aihot);"
        "console.log(JSON.stringify(%s)); })" % expr
    )
    p = subprocess.run(['node', '-e', script], cwd=ROOT, capture_output=True, encoding='utf-8', timeout=60)
    if p.returncode != 0:
        raise AssertionError(p.stderr)
    return json.loads(p.stdout)


class TestCricketColumns(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import robustness as rb
        cls.rb = rb
        cls.d = json.loads(read('src/data/latest.json'))
        cls.board = board_from_node()
        cls.off = cls.board['official']

    def key(self, n, c):
        return (self.rb.cricket_key(n), self.rb.maker_key(c))

    def test_version(self):
        self.assertEqual(self.d['meta']['version'], 'v2.26.0')
        self.assertIn('<title>模型斩杀线v2.26.0-20261229</title>', read('index.html'))

    def test_release_dates_match_sources(self):
        aa = {a['slug']: a for a in self.d['aa']}
        ah = {}
        for h in self.d['aihot']:
            ah.setdefault(self.key(h['n'], h['c']), []).append(h)
        for r in self.off:
            src = aa[r['aa_slug']].get('rel')
            self.assertRegex(r['rel'], r'^\d{4}-\d{2}-\d{2}$', r['n'])
            self.assertEqual(r['rel'], src, r['n'])
            for h in ah.get((r['model_key'], r['maker_key']), []):
                if h.get('rel'):
                    self.assertEqual(h['rel'], r['rel'], r['n'] + ' AA/AIHOT 发布日期不一致')
        self.assertEqual(sum(1 for r in self.off if r['rel']), 23)

    def test_speed_is_allround_tps(self):
        ar = {}
        for m in self.d['allround']['models']:
            ar.setdefault(self.key(m['n'], m['c']), m)
        missing = []
        for r in self.off:
            src = ar[(r['model_key'], r['maker_key'])].get('tps')
            if src is None:
                missing.append(r['n'])
                self.assertIsNone(r['tps'])
            else:
                self.assertEqual(r['tps'], src, r['n'])
        self.assertEqual(missing, ['Grok 4.7'])

    def test_domain_scores_are_aihot_category_scores(self):
        ah = {}
        for h in self.d['aihot']:
            ah.setdefault(self.key(h['n'], h['c']), h)
        missing = {k: [] for k in DOMAINS}
        for r in self.off:
            cats = ah[(r['model_key'], r['maker_key'])].get('cats') or {}
            for k in DOMAINS:
                if k in cats:
                    self.assertEqual(r['dom'][k], cats[k], (r['n'], k))
                else:
                    missing[k].append(r['n'])
                    self.assertIsNone(r['dom'][k])
                    self.assertIsNone(r['domRank'][k])
        self.assertEqual(missing, {'coding': [], 'reasoning': [], 'professional': ['Claude Haiku 5.5'], 'knowledge': []})

    def test_domain_ranks_competition_ranking(self):
        for k in DOMAINS:
            scored = sorted([r for r in self.off if r['dom'][k] is not None], key=lambda r: -r['dom'][k])
            for r in scored:
                expect = 1 + sum(1 for o in scored if o['dom'][k] > r['dom'][k])
                self.assertEqual(r['domRank'][k], expect, (r['n'], k))
        top = {k: sorted(r['n'] for r in self.off if r['domRank'][k] == 1) for k in DOMAINS}
        # 与 AIHOT 2026-12-29 页面自述一致：Opus 5.6 编程与知识问答第一，Astra 科研第一，Neon 专业办公第一
        self.assertEqual(top, {'coding': ['Claude Opus 5.6'], 'reasoning': ['GPT 6.3 Astra'],
                               'professional': ['Gemini 4 Neon'], 'knowledge': ['Claude Opus 5.6']})
        sci = {r['n']: r['domRank']['reasoning'] for r in self.off}
        self.assertEqual(sci['Gemini 4 Neon'], 4)
        self.assertEqual(sci['Gemini 4 Carbon'], 4)
        self.assertEqual(sci['Claude Sonnet 5.6'], 6)

    def test_reference_rows_have_no_domain_rank(self):
        for r in self.board['reference']:
            for k in DOMAINS:
                self.assertIsNone(r['domRank'][k], r['n'])

    def test_overall_order_unchanged(self):
        names = [r['n'] for r in self.off]
        self.assertLess(names.index('Gemini 4 Neon'), names.index('GPT 6.2 Sol'))
        self.assertEqual([r['score100'] for r in self.off[:6]], [8761, 8724, 7969, 7690, 7664, 7443])

    def test_sort_missing_last_both_directions(self):
        for d in ('asc', 'desc'):
            rows = board_from_node("c.cricketSort(b.official, 'speed', '%s').map(r => r.n)" % d)
            self.assertEqual(rows[-1], 'Grok 4.7', d)
            rows = board_from_node("c.cricketSort(b.official, 'professional', '%s').map(r => r.n)" % d)
            self.assertEqual(rows[-1], 'Claude Haiku 5.5', d)
        asc = board_from_node("c.cricketSort(b.official, 'speed', 'asc').map(r => r.tps)")
        self.assertEqual(asc[:-1], sorted(asc[:-1]))
        by_rank = board_from_node("c.cricketSort(b.official, 'rank', 'asc').map(r => r.rank)")
        self.assertEqual(by_rank, list(range(1, 24)))

    def test_page_markup_and_rules(self):
        app = read('src/app.js')
        for s in ("th('rel', '上线日期'", "th('speed', '平均速度'", "th('score', '综合评分', '作者主观评分'",
                  '作者主观评分', '查看评分规则与参考榜单', '四个方向的主观评分与排名', '上线日期与平均速度'):
            self.assertIn(s, app)
        self.assertIn('max-width:min(1840px,96vw)', read('src/_template_v2.html'))
        self.assertIn('API 计价', read('src/core.js'))


if __name__ == '__main__':
    unittest.main()
