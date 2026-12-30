"""v2.22.0 《赛博斗蛐蛐主榜》验收：最新快照（含 Ling 3.3 Flash 与实时 AIHOT）、固定四分位换算、
跨语言逐字节一致、默认折叠/展开交互与移动端提速。"""
import hashlib
import json
import os
import re
import subprocess
import sys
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

    def test_versions_and_fresh_sources(self):
        m = self.d['meta']
        self.assertEqual(m['version'], 'v2.28.0')
        self.assertEqual(m['stamp'], '20261229T080727Z')
        self.assertEqual(m['sources']['aa_board']['index_version'], '5.1.1')
        self.assertEqual(self.d['allround']['updated'], '2026-12-23')
        self.assertEqual(len(self.d['allround']['models']), 37)
        self.assertEqual(m['sources']['aihot'].get('status'), 'fresh')
        self.assertEqual(m['sources']['aihot'].get('snapshot'), '2026-12-29')
        self.assertEqual(len(self.d['aihot']), 49)

    def test_ling_3_3_flash_present_in_aa(self):
        lings = [r for r in self.d['aa'] if r.get('n') == 'Ling 3.3 Flash']
        self.assertEqual(len(lings), 1)
        ling = lings[0]
        self.assertEqual(ling['c'], 'InclusionAI')
        self.assertEqual(ling['i'], 41)
        self.assertEqual(ling['cn'], 1)
        self.assertEqual(ling['o'], 1)


class TestCricketBoard(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d = json.loads(read('src/data/latest.json'))
        cls.board = board_from_node()

    def test_official_top6_and_anchors(self):
        import robustness as rb
        off = self.board['official']
        self.assertEqual(len(off), 23)
        self.assertEqual(len(self.board['reference']), 52)
        self.assertEqual(
            [(r['rank'], r['n'], r['score100']) for r in off[:6]],
            [
                (1, 'GPT 6.3 Astra', 8761),
                (2, 'Claude Opus 5.6', 8724),
                (3, 'Claude Sonnet 5.6', 7969),
                (4, 'Gemini 4 Neon', 7690),
                (5, 'Claude Fable 5.2', 7664),
                (6, 'GPT 6.2 Sol', 7443),
            ],
        )
        self.assertEqual(rb.anchor_problems(off), [])

    def test_reference_key_models(self):
        ref = {r['n']: r for r in self.board['reference']}
        self.assertEqual(ref['Ling 3.3 Flash']['score100'], 3500)
        self.assertEqual(ref['Claude Opus 4.8']['score100'], 2356)
        self.assertEqual(ref['Kimi K3.2 Flash']['score100'], 4534)
        self.assertEqual(ref['GPT 6.2 Astra']['score100'], 8250)
        self.assertGreater(ref['Ling 3.3 Flash']['score100'], ref['Claude Opus 4.8']['score100'])
        for r in self.board['reference']:
            self.assertIsNone(r['rank'])
            self.assertFalse(r['complete'])

    def test_full_python_js_sha256_parity(self):
        import robustness as rb
        py_off, py_ref = rb.cricket_board(self.d['allround']['models'], self.d['aa'], self.d['aihot'])

        def enc_py(rows):
            return [[r['model_key'], r['maker_key'],
                     (4 if 'allround' in r else 0) + (2 if 'aa' in r else 0) + (1 if 'aihot' in r else 0),
                     r['score100'], r['rank']] for r in rows]

        def enc_js(rows):
            return [[r['model_key'], r['maker_key'],
                     (4 if r['allround'] is not None else 0) + (2 if r['aa'] is not None else 0) + (1 if r['aihot'] is not None else 0),
                     r['score100'], r['rank']] for r in rows]

        py_bytes = json.dumps([enc_py(py_off), enc_py(py_ref)], ensure_ascii=False, separators=(',', ':')).encode('utf-8')
        js_bytes = json.dumps([enc_js(self.board['official']), enc_js(self.board['reference'])], ensure_ascii=False, separators=(',', ':')).encode('utf-8')
        self.assertEqual(py_bytes, js_bytes)
        self.assertEqual(len(py_bytes), 2807)
        self.assertEqual(hashlib.sha256(py_bytes).hexdigest(),
                         '0bfeb2873dd65afedea43329622d454a568180af05418fbd389ca2764dd064ce')


class TestCricketPage(unittest.TestCase):
    def test_default_collapsed_and_inline_assets(self):
        html = read('index.html')
        app = read('src/app.js')
        self.assertIn('<title>模型斩杀线v2.28.0-20261229</title>', html)
        self.assertIn('<body class="view-cricket">', html)
        self.assertIn('window.__ASSETS__ = {', html)
        self.assertLess(len(html.encode('utf-8')), 600_000, '线上 index.html 应懒加载时光机，保持轻量')
        self.assertIn('ckDetails: false', app)
        self.assertIn('作者主观评分', app)
        self.assertIn('查看评分规则与参考榜单', app)
        self.assertIn('收起评分规则与参考榜单', app)
        self.assertIn('aria-expanded', app)


if __name__ == '__main__':
    unittest.main()
