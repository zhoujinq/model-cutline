"""v2.21.0 健壮性单测：AIHOT 降级、防静默空榜硬门、AA 字段/结构变更与时间列漂移检测。"""
import gzip
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import robustness as R  # noqa: E402
import build_data_v2 as b  # noqa: E402

RAW = os.path.join(HERE, 'data', 'raw')
CUR = '20261225T075000Z'
PREV = '20261223T071019Z'


def gz_text(path):
    with gzip.open(path, 'rt', encoding='utf-8') as f:
        return f.read()


def build_copy(tmp, mutate, args=(CUR,)):
    work = os.path.join(tmp, 'repo')
    src = Path(work, 'src')
    src.mkdir(parents=True)
    shutil.copytree(Path(ROOT, 'assets', 'logos'), Path(work, 'assets', 'logos'))
    for name in ('build_data_v2.py', 'robustness.py', 'factuality.py', 'timemachine_lib.py'):
        shutil.copyfile(Path(HERE, name), src / name)
    for stamp in (PREV, CUR):
        shutil.copytree(Path(RAW, stamp), src / 'data' / 'raw' / stamp)
        name = 'snapshot_%s.json' % stamp
        shutil.copyfile(Path(HERE, 'data', name), src / 'data' / name)
    shutil.copyfile(Path(HERE, 'data', 'latest.json'), src / 'data' / 'latest.json')
    mutate(os.path.join(work, 'src', 'data', 'raw', CUR))
    p = subprocess.run([sys.executable, 'build_data_v2.py', *args], cwd=src,
                       capture_output=True, encoding='utf-8', timeout=300,
                       env=dict(os.environ, PYTHONIOENCODING='utf-8'))
    return work, p


class TestAihotFallback(unittest.TestCase):
    def test_403_non_200_empty_and_short_are_problems(self):
        self.assertEqual(R.aihot_response_problem(403, b'{"error":"use_open_interfaces"}'), 'HTTP 403')
        self.assertEqual(R.aihot_response_problem(500, b'x'), 'HTTP 500')
        self.assertEqual(R.aihot_response_problem(200, b''), '空响应')
        self.assertEqual(R.aihot_response_problem(None, None), '网络异常或无响应')
        self.assertIn('解析仅', R.aihot_response_problem(200, b'<html></html>', b.parse_aihot))
        good = gz_text(os.path.join(RAW, PREV, 'aihot.html.gz'))
        self.assertIsNone(R.aihot_response_problem(200, good, b.parse_aihot))

    def _rawroot(self, tmp):
        root = os.path.join(tmp, 'raw')
        shutil.copytree(os.path.join(RAW, PREV), os.path.join(root, PREV))
        os.makedirs(os.path.join(root, CUR))
        with open(os.path.join(root, CUR, 'meta.json'), 'w', encoding='utf-8') as f:
            json.dump({'fetched_at': CUR, 'sources': {'aihot': {'url': 'https://aihot.news/leaderboard'}}}, f)
        return root

    def test_fallback_copies_last_valid_snapshot_and_marks_metadata(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = self._rawroot(tmp)
            info = R.apply_aihot_fallback(os.path.join(root, CUR), root, 'HTTP 403', b.parse_aihot)
            self.assertEqual(info['status'], 'stale/fallback')
            self.assertEqual(info['fallback_from'], PREV)
            self.assertEqual(info['snapshot'], '2026-12-23')
            self.assertEqual(info['reason'], 'HTTP 403')
            for name in R.AIHOT_FILES:
                with open(os.path.join(root, CUR, name), 'rb') as f1, open(os.path.join(root, PREV, name), 'rb') as f2:
                    self.assertEqual(f1.read(), f2.read(), name)
            with open(os.path.join(root, CUR, 'meta.json'), encoding='utf-8') as f:
                self.assertEqual(json.load(f)['sources']['aihot']['status'], 'stale/fallback')

    def test_fallback_without_valid_history_is_hard_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = os.path.join(tmp, 'raw')
            os.makedirs(os.path.join(root, CUR))
            with self.assertRaises(R.GateError):
                R.apply_aihot_fallback(os.path.join(root, CUR), root, 'HTTP 403', b.parse_aihot)

    def test_build_falls_back_when_aihot_file_is_403_page(self):
        def mutate(d):
            with gzip.open(os.path.join(d, 'aihot.html.gz'), 'wt', encoding='utf-8') as f:
                f.write('{"error":"use_open_interfaces"}')
            mp = Path(d, 'meta.json')
            m = json.loads(mp.read_text(encoding='utf-8'))
            m['sources']['aihot'] = {'url': 'https://aihot.news/leaderboard'}
            mp.write_text(json.dumps(m, ensure_ascii=False), encoding='utf-8')
        with tempfile.TemporaryDirectory() as tmp:
            work, p = build_copy(tmp, mutate)
            self.assertEqual(p.returncode, 0, p.stdout[-800:] + p.stderr[-800:])
            self.assertIn('stale/fallback', p.stdout)
            d = json.loads(Path(work, 'src', 'data', 'latest.json').read_text(encoding='utf-8'))
            self.assertEqual(len(d['aihot']), 49)
            self.assertEqual(d['meta']['robustness']['aihot_status'], 'stale/fallback')
            self.assertEqual(d['meta']['robustness']['aihot_snapshot'], '2026-12-23')
            self.assertEqual(d['meta']['sources']['aihot']['fallback_from'], PREV)

    def test_build_falls_back_when_aihot_file_missing(self):
        def mutate(d):
            os.remove(os.path.join(d, 'aihot.html.gz'))
        with tempfile.TemporaryDirectory() as tmp:
            work, p = build_copy(tmp, mutate, args=())
            self.assertEqual(p.returncode, 0, p.stdout[-800:] + p.stderr[-800:])
            d = json.loads(Path(work, 'src', 'data', 'latest.json').read_text(encoding='utf-8'))
            self.assertEqual(d['meta']['stamp'], CUR)
            self.assertEqual(len(d['aihot']), 49)
            self.assertEqual(d['meta']['sources']['aihot']['status'], 'stale/fallback')

    def test_bad_category_reuses_one_complete_batch(self):
        def mutate(d):
            Path(d, 'aihot_cat_coding.html.gz').write_bytes(b'invalid gzip')
        with tempfile.TemporaryDirectory() as tmp:
            work, p = build_copy(tmp, mutate)
            self.assertEqual(p.returncode, 0, p.stderr[-300:])
            d = json.loads(Path(work, 'src', 'data', 'latest.json').read_text(encoding='utf-8'))
            self.assertEqual(d['meta']['robustness']['aihot_snapshot'], '2026-12-23')
            self.assertEqual(d['meta']['sources']['aihot']['fallback_from'], PREV)
            self.assertEqual(d['meta']['counts']['aihot_cats'], dict.fromkeys(b.CATKEYS, 49))

    def test_incomplete_history_is_not_a_valid_fallback(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = self._rawroot(tmp)
            Path(root, PREV, 'aihot_cat_coding.html.gz').unlink()
            with self.assertRaises(R.GateError):
                R.apply_aihot_fallback(os.path.join(root, CUR), root, 'HTTP 403', b.parse_aihot)

    def test_join_collapse_or_missing_declared_aa_archive_stops_both_writes(self):
        def break_join(d):
            path = Path(d, 'allround_models.json.gz')
            models = json.loads(gzip.decompress(path.read_bytes()))
            for model in models:
                if model['name'] not in R.CRICKET_ANCHORS:
                    model['name'] += ' updated'
            path.write_bytes(gzip.compress(json.dumps(models).encode()))
        def drop_archive(d):
            Path(d, 'aa_board_v511.html.gz').unlink()
        for change, message in ((break_join, '骤降'), (drop_archive, '存档页')):
            with self.subTest(message=message), tempfile.TemporaryDirectory() as tmp:
                work, p = build_copy(tmp, change)
                self.assertNotEqual(p.returncode, 0)
                self.assertIn(message, p.stdout)
                for name in ('latest.json', 'snapshot_%s.json' % CUR):
                    self.assertEqual(Path(work, 'src', 'data', name).read_bytes(),
                                     Path(HERE, 'data', name).read_bytes())


class TestEmptyBoardGates(unittest.TestCase):
    def test_scoring_matches_browser_and_tied_anchors_fail(self):
        rows = [dict(n=n, total=v, i=1, sc=2) for n, v in [('Z', 1), ('A', 1), ('B', 0)]]
        invalid = [dict(n='X', total=7, i=v, sc=1) for v in (True, float('nan'), float('inf'))]
        rows.extend(invalid)
        off = R.cricket_official(rows, rows, rows)
        self.assertEqual([(r['n'], r['rank']) for r in off], [('A', 1), ('Z', 1), ('B', 3)])
        self.assertTrue(R.anchor_problems([{'n': n, 'rank': 1} for n in R.CRICKET_ANCHORS]))
        self.assertFalse(R.cricket_official([{'n':'M', 'c':'A', 'total':1}],
                                            [{'n':'M', 'c':'B', 'i':1}], [{'n':'M', 'c':'A', 'sc':1}]))

    def test_empty_and_sudden_drop(self):
        self.assertTrue(R.drop_problems({'AIHOT': 0}, {'AIHOT': 49}))
        probs = R.drop_problems({'AIHOT': 30}, {'AIHOT': 49})
        self.assertTrue(any('骤降' in p for p in probs))
        self.assertEqual(R.drop_problems({'AIHOT': 49, 'AA 配置': 110}, {'AIHOT': 49, 'AA 配置': 110}), [])

    def test_anchor_missing_or_displaced(self):
        self.assertTrue(R.anchor_problems([]))
        self.assertTrue(any('缺少锚点' in p for p in R.anchor_problems([{'n': 'GPT 6.3 Astra'}])))
        swapped = [{'n': 'Claude Opus 5.6'}, {'n': 'GPT 6.3 Astra'}]
        self.assertTrue(any('第 1 名' in p for p in R.anchor_problems(swapped)))
        ok_rows = [
            {'n': 'GPT 6.3 Astra', 'c': 'OpenAI', 'score100': 8761, 'rank': 1},
            {'n': 'Claude Opus 5.6', 'c': 'Anthropic', 'score100': 8724, 'rank': 2},
            {'n': 'Gemini 4 Neon', 'c': 'Google', 'score100': 7690, 'rank': 3},
            {'n': 'GPT 6.2 Sol', 'c': 'OpenAI', 'score100': 7443, 'rank': 4},
        ]
        self.assertEqual(R.anchor_problems(ok_rows), [])
        # 相对锚点反例：Neon 与 Sol 同分或逆序均应阻断
        tied_pair = [dict(r) for r in ok_rows]
        tied_pair[3]['score100'] = 7690
        self.assertTrue(any('相对锚点' in p for p in R.anchor_problems(tied_pair)))
        # 第 2 名并列应阻断
        tied_top2 = [dict(r) for r in ok_rows]
        tied_top2[2]['rank'] = 2
        self.assertTrue(any('并列' in p for p in R.anchor_problems(tied_top2)))

    def test_build_stops_before_writing_when_allround_missing(self):
        def mutate(d):
            for path in Path(d).glob('allround_*'):
                path.unlink()
        with tempfile.TemporaryDirectory() as tmp:
            work, p = build_copy(tmp, mutate)
            self.assertNotEqual(p.returncode, 0)
            self.assertIn('硬门', p.stdout)
            self.assertEqual(Path(work, 'src', 'data', 'latest.json').read_bytes(),
                             Path(HERE, 'data', 'latest.json').read_bytes())


class TestAAStructure(unittest.TestCase):
    def setUp(self):
        self.old = gz_text(os.path.join(RAW, PREV, 'aa_board.html.gz'))
        self.new = gz_text(os.path.join(RAW, CUR, 'aa_board_v511.html.gz'))

    def test_real_pages_pass_structure_check(self):
        self.assertEqual(R.aa_board_structure_problems(self.old), [])
        self.assertEqual(R.aa_board_structure_problems(self.new, '5.1.1'), [])

    def test_missing_or_renamed_column_detected(self):
        renamed = self.new.replace('>Minutes</span>', '>Seconds</span>')   # 表头拆成「Time per Task」+「Minutes」两个 span
        probs = R.aa_board_structure_problems(renamed)
        self.assertTrue(any('Time per Task Minutes' in p for p in probs))

    def test_aa_column_order_matters_to_positional_parser(self):
        heads = list(R.AA_REQUIRED_HEADERS)
        heads[2], heads[3] = heads[3], heads[2]
        html = 'Intelligence Index v5.1.1' + ''.join('<th>%s</th>' % h for h in heads)
        self.assertTrue(R.aa_board_structure_problems(html))

    def test_version_missing_or_mismatch_detected(self):
        self.assertTrue(any('版本号' in p for p in R.aa_board_structure_problems(self.new.replace('Intelligence Index v', 'Intelligence Index '))))
        self.assertTrue(any('不一致' in p for p in R.aa_board_structure_problems(self.new, '5.2')))

    def test_time_column_jump_detected_on_v511_page(self):
        drift = R.tpt_drift(b.parse_board(self.old), b.parse_board(self.new))
        self.assertEqual([d['name'] for d in drift], ['Muse Glimmer 1.5 Xhigh'])
        self.assertEqual((drift[0]['prev'], drift[0]['cur']), (308.1, 10.7))

    def test_build_stops_when_used_board_time_column_jumps(self):
        def mutate(d):
            shutil.copyfile(Path(d, 'aa_board_v511.html.gz'), Path(d, 'aa_board.html.gz'))
        with tempfile.TemporaryDirectory() as tmp:
            work, p = build_copy(tmp, mutate)
            self.assertNotEqual(p.returncode, 0)
            self.assertIn('每任务时间列剧烈跳变', p.stdout)
            self.assertEqual(Path(work, 'src', 'data', 'latest.json').read_bytes(),
                             Path(HERE, 'data', 'latest.json').read_bytes())

    def test_unverified_carryover_cannot_change_silently(self):
        def mutate(d):
            for path in Path(d).glob('aa_api_p*.json.gz'):
                page = json.loads(gzip.decompress(path.read_bytes()))
                for r in page['data']:
                    if r['slug'] == 'claude-opus-5-5':
                        r['evaluations']['artificial_analysis_intelligence_index'] += 1
                        path.write_bytes(gzip.compress(json.dumps(page).encode()))
                        return
            self.fail('找不到待核验的沿用配置')
        with tempfile.TemporaryDirectory() as tmp:
            work, p = build_copy(tmp, mutate)
            self.assertNotEqual(p.returncode, 0)
            self.assertIn('无法核实', p.stdout)
            self.assertEqual(Path(work, 'src', 'data', 'latest.json').read_bytes(),
                             Path(HERE, 'data', 'latest.json').read_bytes())

    def test_committed_snapshot_records_audit(self):
        d = json.loads(Path(HERE, 'data', 'latest.json').read_text(encoding='utf-8'))
        rb = d['meta']['robustness']
        self.assertEqual(rb['aihot_status'], 'fresh')
        self.assertEqual(rb['aihot_snapshot'], '2026-12-29')
        self.assertEqual(rb['cricket_top2'], ['GPT 6.3 Astra', 'Claude Opus 5.6'])
        self.assertEqual(len(rb['aa']['tpt_drift_used_board']), 2)
        self.assertTrue(any('已人工核实放行' in w for w in rb['aa']['warnings']))


if __name__ == '__main__':
    unittest.main()
