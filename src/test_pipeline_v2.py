"""解析器单元测试：合成 fixture，不联网。运行：python -m unittest test_pipeline_v2 -v"""
import unittest
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import warnings
import build_data_v2 as b
import factuality as f

BOARD = """
<table>
<tr><td>Claude Fable 5.2 Max, Default Fallback</td><td>65</td><td>$26.54</td><td>40.4</td><td>239.86</td><td>1M</td><td>Model Providers</td></tr>
<tr><td>DeepSeek V4.1 Flash 1017 Max</td><td>32</td><td>$0.60</td><td>—</td><td>11.3</td><td>128K</td><td>Model Providers</td></tr>
<tr><td>not a model row</td><td>xx</td><td>yy</td></tr>
</table>
"""

API = [{
    'name': 'Claude Fable 5.2 (Max, Default Fallback)', 'slug': 'claude-fable-5-2-max',
    'model_creator': {'name': 'Anthropic', 'color': '#cc785c'},
    'evaluations': {'artificial_analysis_intelligence_index': 65.4,
                    'artificial_analysis_coding_index': 71.2,
                    'artificial_analysis_agentic_index': 60.5},
    'pricing': {'price_1m_input_tokens': 5.0, 'price_1m_output_tokens': 25.0,
                'price_1m_cache_hit_tokens': 0.5, 'price_1m_cache_write_tokens': None},
    'release_date': '2026-11-09',
    'artificial_analysis_intelligence_index_cost': {'cost_per_task': {'total_cost': 26.5412}},
    'performance_v3': {'mean_output_tokens_per_second': 55.0,
                       'mean_time_to_first_token_seconds': 2.0,
                       'mean_time_to_first_answer_token_seconds': 240.0},
}, {
    'name': 'DeepSeek V4.1 Flash 1017 (Max)', 'slug': 'deepseek-v4-1-flash-1017-max',
    'model_creator': {'name': 'DeepSeek', 'color': '#4d6bfe'},
    'evaluations': {'artificial_analysis_intelligence_index': 32.4},
    'artificial_analysis_intelligence_index_cost': {},
    'performance_v3': {'mean_output_tokens_per_second': 190.0,
                       'mean_time_to_first_token_seconds': 0.9,
                       'mean_time_to_first_answer_token_seconds': 11.3},
}]

AIHOT = """
<tr data-slug="claude-fable-5-2" class="x"><td>01</td>
<td><a href="/leaderboard/claude-fable-5-2"><strong class="a">Claude Fable 5.2</strong></a>
<small class="b">Anthropic</small></td>
<td><time dateTime="2026-11-09">2026-11-09</time></td>
<td><span class="num">38 项评测</span><span>覆盖 90%</span></td>
<td>¥1.33</td><td>¥53.24</td><td>¥266.18</td>
<td><strong aria-label="Claude Fable 5.2 AIHOT 评分 78.3">78.3</strong></td></tr>
<tr data-slug="deepseek-v4-1-flash-1017"><td>02</td>
<td><a href="/leaderboard/deepseek-v4-1-flash-1017"><strong>DeepSeek V4.1 Flash 1017</strong></a>
<small>DeepSeek</small></td>
<td><span>40 项评测</span></td>
<td>¥0.02</td><td>¥1</td><td>¥4</td>
<td><strong aria-label="DeepSeek V4.1 Flash 1017 AIHOT 评分 65.7">65.7</strong> 开源权重</td></tr>
"""


class TestParsers(unittest.TestCase):
    def test_board_rows_and_nulls(self):
        rows = b.parse_board(BOARD)
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0]['i_page'], 65.0)
        self.assertEqual(rows[0]['ct_page'], 26.54)
        self.assertEqual(rows[0]['tpt'], 40.4)
        self.assertIsNone(rows[1]['tpt'])

    def test_split_name(self):
        self.assertEqual(b.split_name('Claude Fable 5.2 Max, Default Fallback'),
                         ('Claude Fable 5.2', 'max'))
        self.assertEqual(b.split_name('Gemini 4 Neon Xhigh'), ('Gemini 4 Neon', 'xhigh'))
        self.assertEqual(b.split_name('Tencent Hy4'), ('Tencent Hy4', ''))

    def test_norm_fallback_equivalence(self):
        self.assertEqual(b.norm('Claude Fable 5.2 Max, Default Fallback'),
                         b.norm('Claude Fable 5.2 (Max, Default Fallback)'))

    def test_merge_prefers_api_and_falls_back(self):
        aa, missed, fb = b.merge(b.parse_board(BOARD), API)
        self.assertEqual(len(aa), 2)
        self.assertEqual(missed, [])
        f = aa[0]
        self.assertEqual(f['i'], 65.4)           # API 小数优先
        self.assertEqual(f['ct'], 26.5412)
        self.assertEqual(f['ttfat'], 240.0)
        self.assertEqual(f['c'], 'Anthropic')
        d = aa[1]
        self.assertEqual(d['ct'], 0.6)           # API 缺 cost 回退榜单页
        self.assertEqual(fb['ct'], 1)
        self.assertIsNone(d['tpt'])
        self.assertEqual(d['cn'], 1)

    def test_merge_missed_when_no_api(self):
        aa, missed, fb = b.merge(b.parse_board(BOARD), API[:1])
        self.assertEqual(len(aa), 1)
        self.assertEqual(missed, ['DeepSeek V4.1 Flash 1017 Max'])

    def test_universe_includes_api_only_configs(self):
        extra = dict(API[0])
        extra['name'] = 'Claude Fable 5.2 (Xhigh, Default Fallback)'
        extra['evaluations'] = {'artificial_analysis_intelligence_index': 63.0}
        aa, missed, fb = b.merge(b.parse_board(BOARD), API + [extra])
        self.assertEqual(len(aa), 3)
        x = [d for d in aa if d['e'] == 'xhigh'][0]
        self.assertIsNone(x['tpt'])      # 榜单页没有该配置 → 无每任务时间
        self.assertEqual(x['ct'], 26.5412)

    def test_aihot_fields(self):
        rows = b.parse_aihot(AIHOT)
        self.assertEqual(len(rows), 2)
        a = rows[0]
        self.assertEqual(a['n'], 'Claude Fable 5.2')
        self.assertEqual(a['sc'], 78.3)
        self.assertEqual((a['cache'], a['inp'], a['out']), (1.33, 53.24, 266.18))
        self.assertEqual(a['cov'], 38)
        self.assertEqual(a['slug'], 'claude-fable-5-2')
        self.assertEqual(rows[1]['o'], 1)
        self.assertEqual(rows[1]['cn'], 1)

    def test_aihot_empty_gate_input(self):
        self.assertEqual(b.parse_aihot('<html></html>'), [])

    def test_merge_detail_fields(self):
        aa, _, _ = b.merge(b.parse_board(BOARD), API)
        f = aa[0]
        self.assertEqual(f['pr'], [0.5, 5.0, 25.0, None])   # 缓存命中/输入/输出/缓存写入
        self.assertEqual(f['ev']['code'], 71.2)
        self.assertEqual(f['ev']['agent'], 60.5)
        self.assertEqual(f['rel'], '2026-11-09')
        self.assertEqual(f['web'], 'https://www.anthropic.com')
        self.assertEqual(aa[1]['web'], 'https://www.deepseek.com')
        self.assertEqual(aa[1]['pr'], [None, None, None, None])  # 缺价绝不补 0

    def test_aihot_rel_and_web(self):
        rows = b.parse_aihot(AIHOT)
        self.assertEqual(rows[0]['rel'], '2026-11-09')
        self.assertEqual(rows[0]['web'], 'https://www.anthropic.com')
        self.assertIsNone(rows[1]['rel'])

    def test_country_three_buckets(self):
        aa, _, _ = b.merge(b.parse_board(BOARD), API)
        self.assertEqual(aa[0]['country'], 'us')     # Anthropic
        self.assertEqual(aa[1]['country'], 'cn')     # DeepSeek
        self.assertEqual(b.country_of('Mistral'), 'other')
        self.assertEqual(b.country_of('Upstage'), 'other')
        self.assertEqual(b.country_of('Google'), 'us')
        rows = b.parse_aihot(AIHOT)
        self.assertEqual(rows[0]['country'], 'us')
        self.assertEqual(rows[1]['country'], 'cn')

    def test_cat_page_parse_and_attach(self):
        # 分类页行结构同综合榜，分数列即分类子分（v2.5.0 实测：coding 77.5 / reasoning 82.6）
        cat = ('<tr data-slug="m-one"><td><strong>Model One</strong><small>Anthropic</small></td>'
               '<td>AIHOT 评分 77.5</td><td>¥1.33</td><td>¥53.28</td><td>¥266.42</td></tr>')
        rows = b.parse_aihot(cat)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['sc'], 77.5)
        catmaps = {'coding': {'m-one': 77.5}, 'reasoning': {'m-one': 82.6}}
        aihot = [{'slug': 'm-one'}, {'slug': 'm-two'}]
        b.attach_cats(aihot, catmaps)
        self.assertEqual(aihot[0]['cats'], {'coding': 77.5, 'reasoning': 82.6})
        self.assertEqual(aihot[1]['cats'], {})

    def test_cat_missing_not_zero(self):
        aihot = [{'slug': 'm-one'}]
        b.attach_cats(aihot, {'coding': {}, 'knowledge': {'m-one': 60.3}})
        self.assertNotIn('coding', aihot[0]['cats'])   # 缺的分类不补 0
        self.assertEqual(aihot[0]['cats']['knowledge'], 60.3)

    def test_media_parse_fields_and_units(self):
        row = ('<tr><td>1</td><td>1-2</td>'
               '<td class="x [&>[role=checkbox]]:translate-y-[2px]"><img alt="OpenAI logo" src="/x.svg"/><span class="font-medium min-w-0 truncate group-hover:underline" data-state="closed">GPT Image X</span></td>'
               '<td><span>1266</span><span>±14</span></td><td class="a [&amp;&gt;[role=checkbox]]:x">5,716</td><td class="b [&amp;&gt;[role=checkbox]]:y">Nov 2026</td>'
               '<td>$210.72 /1k imgs</td></tr>')
        rows = b.parse_media(row)
        self.assertEqual(len(rows), 1)
        d = rows[0]
        self.assertEqual(d['n'], 'GPT Image X')
        self.assertEqual(d['c'], 'OpenAI')
        self.assertEqual(d['elo'], 1266)
        self.assertEqual(d['samples'], 5716)
        self.assertEqual(d['rel'], 'Nov 2026')
        self.assertEqual(d['unit'], 'img')
        self.assertAlmostEqual(d['price'], 0.21072)
        self.assertEqual(d['country'], 'us')


    def test_perf_v3_maps_headline_means(self):
        aa, _, _ = b.merge(b.parse_board(BOARD), API)
        f = aa[0]
        self.assertEqual(f['t'], 55.0)
        self.assertEqual(f['ttft'], 2.0)
        self.assertEqual(f['ttfat'], 240.0)
        self.assertIsNone(f['e2e'])  # 免费 v3 无端到端耗时
        self.assertEqual(aa[1]['t'], 190.0)
        self.assertTrue(b.complete(API[0]))
        self.assertFalse(b.complete({'performance_v3': {'mean_output_tokens_per_second': 1}}))

    def test_perf_v3_used_when_deprecated_performance_is_null(self):
        rec = dict(API[0])
        rec['performance'] = None  # 2026-12-10 起的线上形态
        rec['performance_v3'] = {'mean_output_tokens_per_second': 12.5,
                                 'mean_time_to_first_token_seconds': 1.5,
                                 'mean_time_to_first_answer_token_seconds': 4.0}
        aa, _, _ = b.merge(b.parse_board(BOARD), [rec])
        self.assertEqual(aa[0]['t'], 12.5)
        self.assertEqual(aa[0]['ttft'], 1.5)
        self.assertEqual(aa[0]['ttfat'], 4.0)
        self.assertIsNone(aa[0]['e2e'])

    def test_perf_v3_does_not_fall_back_to_old_performance(self):
        rec = dict(API[0])
        rec['performance'] = {'median_output_tokens_per_second': 999.0,
                              'median_time_to_first_token_seconds': 0.1,
                              'median_time_to_first_answer_token_seconds': 0.2,
                              'median_end_to_end_response_time_seconds': 0.3}
        rec['performance_v3'] = None
        aa, _, _ = b.merge(b.parse_board(BOARD), [rec])
        self.assertIsNone(aa[0]['t'])
        self.assertIsNone(aa[0]['ttft'])
        self.assertIsNone(aa[0]['ttfat'])
        self.assertIsNone(aa[0]['e2e'])
        # 两套同时存在时也只读 v3，不用旧中位数
        rec['performance_v3'] = {'mean_output_tokens_per_second': 10.0,
                                 'mean_time_to_first_token_seconds': 2.0,
                                 'mean_time_to_first_answer_token_seconds': 3.0}
        aa, _, _ = b.merge(b.parse_board(BOARD), [rec])
        self.assertEqual(aa[0]['t'], 10.0)
        self.assertEqual(aa[0]['ttft'], 2.0)
        self.assertEqual(aa[0]['ttfat'], 3.0)
        self.assertIsNone(aa[0]['e2e'])


    def test_media_no_api_null_and_dedup(self):
        row = ('<tr><td>1</td><td>1</td><td><span class="font-medium min-w-0 truncate">V</span></td>'
               '<td><span>1175</span></td><td>8,758</td><td>Sep 2026</td><td>No API available</td></tr>')
        rows = b.parse_media(row + row)
        self.assertEqual(len(rows), 1)          # 重复行去重
        self.assertIsNone(rows[0]['price'])     # 无 API 不补 0
        self.assertIsNone(rows[0]['unit'])
        vmin = ('<tr><td>2</td><td>2</td><td><span class="font-medium min-w-0 truncate">W</span></td>'
                '<td><span>1100</span></td><td>100</td><td>Oct 2026</td><td>$12.00 /min</td></tr>')
        self.assertEqual(b.parse_media(vmin)[0]['price'], 12.0)
        self.assertEqual(b.parse_media(vmin)[0]['unit'], 'min')


    def test_split_name_product_max_vs_effort(self):
        # v2.7.0：裸 Max 是闭源产品档（Qwen Max 系），不是思考档；思考档 max 带括号
        self.assertEqual(b.split_name('Qwen4 Max'), ('Qwen4 Max', ''))
        self.assertEqual(b.split_name('Qwen3.8 Max'), ('Qwen3.8 Max', ''))
        self.assertEqual(b.split_name('Kimi K3 (Max)'), ('Kimi K3', 'max'))
        self.assertEqual(b.split_name('Qwen4 Max (xhigh)'), ('Qwen4 Max', 'xhigh'))

    def test_open_authority_chain(self):
        # v2.7.0：override > AIHOT 标记 > 家族前缀＋Qwen Max/Plus 闭源守卫
        omap = {b.open_key('Qwen4 Max'): 0, b.open_key('Kimi K3.1 Pro'): 1,
                b.open_key('Qwen3.8 Flash Next'): 1}
        self.assertEqual(b.is_open('Qwen4 Max', omap), 0)
        self.assertEqual(b.is_open('Kimi K3.1 Pro', omap), 1)
        self.assertEqual(b.is_open('Qwen3.8-Flash-Next', omap), 1)   # 连字符归一
        self.assertEqual(b.is_open('Qwen3.8 Max'), 0)                # 无 AIHOT 时守卫兜底
        self.assertEqual(b.is_open('Qwen3.8 27B'), 1)
        self.assertEqual(b.is_open('Kimi K3'), 1)                    # 家族＋override
        self.assertEqual(b.is_open('Claude Fable 5.2'), 0)
        api = [dict(API[0], name='Qwen4 Max',
                    evaluations={'artificial_analysis_intelligence_index': 44.0})]
        aa, _, _ = b.merge(b.parse_board(BOARD), api, omap)
        self.assertEqual(aa[0]['n'], 'Qwen4 Max')
        self.assertEqual(aa[0]['o'], 0)


    def test_open_override_minimax_m4_m3(self):
        # v2.9.0 曾按用户口径把 MiniMax-M4 计入开源（当时权重未公开、AA 页标 Proprietary）。
        # v2.19.2（2026-12-24）曾收紧为「开源＝权重已公开可下载」并撤掉 M4 override；
        # v2.20.1（2026-12-25）用户口径：官方亲口承诺开源即算开源（第三方传闻不算）→ M4 重新 override 记开源。
        # M3 权重已在 HF 上，override 保留；GLM-5.4 于 2026-12-23 官方开放权重，override 记开源。
        self.assertEqual(b.open_key('MiniMax-M4'), 'minimax m4')
        self.assertEqual(b.open_key('MiniMax-M3'), 'minimax m3')
        pmap = {'minimax-m4': 0, 'minimax-m3': 0}
        omap = {b.open_key('MiniMax-M4'): 0}
        self.assertEqual(b.is_open('MiniMax-M4', omap, pmap, 'minimax-m4'), 1)   # v2.20.1：官方亲口承诺开源，override 压过 AA 页 Proprietary
        self.assertEqual(b.is_open('MiniMax-M3', {}, pmap, 'minimax-m3'), 1)      # override 仍压过 AA 页
        self.assertEqual(b.is_open('MiniMax-M3.1-Flash', {}, {}, 'minimax-m3-1-flash'), 1)  # 家族兜底不受影响
        self.assertEqual(b.is_open('GLM-5.4', {}, {'glm-5-4': 0}, 'glm-5-4'), 1)  # 已放权重，压过 AA 页旧标记
        for k in b.OPEN_PROMISED:
            self.assertEqual(b.OPEN_OVERRIDE.get(k), 1, '承诺态必须 override 记开源：' + k)

    def test_model_open_parse_and_chain(self):
        # v2.7.1：AA 模型页标记解析＋定源优先级 override > AA页 > AIHOT > 家族
        # v2.8.0：面包屑标签可插入（<p>Open weights <span>model</span></p>）；裸字面串每页都有，不可用
        self.assertEqual(b.parse_model_open('<p>Open weights <span class="text-neutral-600">model</span></p>'), 1)
        self.assertEqual(b.parse_model_open('<p>Proprietary <span class="text-neutral-600">model</span></p>'), 0)
        self.assertEqual(b.parse_model_open('<p>Open weights model</p>'), 1)   # 旧版无 span 形态
        self.assertEqual(b.parse_model_open('Yes, X is open weights.'), 1)   # FAQ 兜底
        self.assertEqual(b.parse_model_open('No, X is proprietary.'), 0)
        self.assertIsNone(b.parse_model_open('<html></html>'))
        self.assertIsNone(b.parse_model_open('is open weights ... is proprietary'))  # FAQ 计数打平→未定源
        omap = {b.open_key('Mistral Large 4'): 1}
        pmap = {'mistral-large-4': 0, 'kimi-k3-1-pro': 1}
        self.assertEqual(b.is_open('Mistral Large 4', omap, pmap, 'mistral-large-4'), 0)  # AA页压AIHOT
        self.assertEqual(b.is_open('Kimi K3.1 Pro', omap, pmap, 'kimi-k3-1-pro'), 1)
        self.assertEqual(b.is_open('Qwen4 Max', omap, {'qwen4-max': 1}, 'qwen4-max'), 0)  # override压AA页
        self.assertEqual(b.is_open('Qwen3.8 27B', omap, pmap, 'qwen3-8-27b'), 1)          # 家族兜底

    def test_model_open_not_fooled_by_generic_page_text(self):
        # v2.8.0 回归（v2.7.1 首版真事故）：真实 AA 页每页都含方法论文案
        # "Open weights models → …" 与 "Proprietary models → …"，裸字面串判断会把闭源全判成开源。
        page = ('<li class="-indent-1 !mt-2">Open weights models → compared only with other '
                'open weights models</li><li>Proprietary models → compared across proprietary '
                'and open weights models</li>'
                '<a href="/models/creators/anthropic">Anthropic</a><span>•</span>'
                '<p>Proprietary <span class="text-neutral-600">model</span></p>'
                '<p class="text-neutral-700">No, Claude Sonnet 5.5 is proprietary.</p>')
        self.assertEqual(b.parse_model_open(page), 0)
        kimi = page.replace('Proprietary <span class="text-neutral-600">model</span>',
                            'Open weights <span class="text-neutral-600">model</span>') \
                   .replace('is proprietary', 'is open weights')
        self.assertEqual(b.parse_model_open(kimi), 1)


    def test_model_evidence_keeps_verdict(self):
        # v2.8.0：模型页只入库证据片段（体积 ~1.1MB→KB 级），判定必须与整页一致
        full = ('<li>Open weights models → compared only with other open weights models</li>'
                '<li>Proprietary models → compared across proprietary and open weights models</li>'
                '<a href="/models/creators/kimi">Kimi</a><span>•</span>'
                '<p>Open weights <span class="text-neutral-600">model</span></p>'
                '<p class="text-neutral-700">Yes, Kimi K3.1 Pro is open weights. The model weights '
                'are publicly available.</p>')
        ev = b.model_evidence(full).decode('utf-8')
        self.assertLess(len(ev), len(full))
        self.assertIn('Open weights <span class="text-neutral-600">model</span>', ev)
        self.assertIn('is open weights', ev)
        self.assertEqual(b.parse_model_open(ev), b.parse_model_open(full))
        self.assertEqual(b.parse_model_open(ev), 1)
        closed = full.replace('Open weights <span', 'Proprietary <span').replace('is open weights', 'is proprietary')
        self.assertEqual(b.parse_model_open(b.model_evidence(closed).decode('utf-8')), 0)
        self.assertEqual(b.model_evidence(b'<html>nothing here</html>').decode('utf-8').strip(),
                         '<!-- model-open-evidence v2.8.0 -->')


class TestFactualityV2100(unittest.TestCase):
    EPOCH = """task,task version,model,Model,mean_score,started_at
SimpleQA Verified,1.2.0,deepseek-v4-pro-0813_max,DeepSeek V4 Pro 0813,0.5290581162324649,2026-08-27T19:30:20.000Z
SimpleQA Verified,1.2.0,claude-haiku-4-5-20251001_32K,Claude Haiku 4.5,0.126,2026-08-27T19:27:58.000Z
SimpleQA Verified,1.0.0,deepseek-v4-pro-0813_max,DeepSeek V4 Pro 0813,0.91,2026-01-01T00:00:00.000Z
SimpleQA,1.2.0,deepseek-v4-pro-0813_max,DeepSeek V4 Pro 0813,0.99,2026-08-27T19:30:20.000Z
"""

    def test_epoch_only_current_simpleqa_verified_version(self):
        rows = f.parse_epoch_simpleqa(self.EPOCH)
        self.assertEqual(len(rows), 3)  # SimpleQA 非 Verified 不进入
        current, excluded = f.select_current_epoch(rows)
        self.assertEqual(current[0]['task_version'], '1.2.0')
        self.assertEqual(len(current), 2)
        self.assertEqual(len(excluded), 1)
        self.assertEqual(excluded[0]['task_version'], '1.0.0')
        self.assertNotEqual(current[0]['accuracy'], 91.0)

    def test_epoch_effort_suffix_and_non_reasoning(self):
        self.assertEqual(f.epoch_effort('deepseek-v4-pro-0813_max'), 'max')
        self.assertEqual(f.epoch_effort('gemini-4-carbon_high'), 'high')
        self.assertEqual(f.epoch_effort('gpt-6.1-sol_non-reasoning'), 'non-reasoning')
        self.assertEqual(f.epoch_effort('claude-haiku-4-5-20251001_32K'), '')

    def test_join_same_effort_alias_and_no_zero_fill(self):
        epoch, _ = f.select_current_epoch(f.parse_epoch_simpleqa(self.EPOCH))
        aa = [
            {'_id': 'a0', 'n': 'DeepSeek V4 Pro 0813', 'e': 'max', 'c': 'DeepSeek', 'i': 77},
            {'_id': 'a1', 'n': 'Claude 4.5 Haiku', 'e': '', 'c': 'Anthropic', 'i': 40},
            {'_id': 'a2', 'n': 'Claude 4.5 Haiku', 'e': 'high', 'c': 'Anthropic', 'i': 41},
            {'_id': 'a3', 'n': 'MiniMax-M4', 'e': '', 'c': 'MiniMax', 'i': 47},
        ]
        joined, audit = f.join_factuality(aa, epoch)
        self.assertEqual([x['_id'] for x in joined], ['fa0', 'fa1'])
        self.assertAlmostEqual(joined[0]['accuracy'], 52.90581162324649)
        self.assertEqual(joined[0]['join_rule'], 'same-effort')
        self.assertEqual(joined[1]['join_rule'], 'epoch-highest-unmarked')
        self.assertEqual(joined[1]['epoch_model'], 'Claude Haiku 4.5')
        reasons = {x['aa_id']: x['reason'] for x in audit if x.get('aa_id')}
        self.assertIn('未参评', reasons['a3'])
        self.assertIn('无同档', reasons['a2'])
        self.assertFalse(any(x.get('accuracy') == 0 for x in joined))

    def test_join_duplicate_effort_uses_latest_and_aa_gap_is_audited(self):
        rows = [
            {'task': 'SimpleQA Verified', 'task_version': '1.2.0', 'model': 'x_high', 'Model': 'X',
             'accuracy': 20.0, 'started_at': '2026-01-01'},
            {'task': 'SimpleQA Verified', 'task_version': '1.2.0', 'model': 'x_high', 'Model': 'X',
             'accuracy': 22.0, 'started_at': '2026-02-01'},
            {'task': 'SimpleQA Verified', 'task_version': '1.2.0', 'model': 'y_max', 'Model': 'Y',
             'accuracy': 50.0, 'started_at': '2026-02-01'},
        ]
        joined, audit = f.join_factuality([{'_id': 'a0', 'n': 'X', 'e': 'high', 'c': 'C', 'i': 40}], rows)
        self.assertEqual(joined[0]['accuracy'], 22.0)
        self.assertTrue(any(x.get('epoch_model') == 'Y' and 'AA' in x['reason'] for x in audit))

    def test_vectara_current_table_answer_rate_and_old_corpus_rejected(self):
        md = """before
<!-- LEADERBOARD_START -->
Last updated on November 30th, 2026
|Model|Hallucination Rate|Factual Consistency Rate|Answer Rate|Average Summary Length (Words)|
|---|---|---|---|---|
|z-model|6.4%|93.6%|99.9%|120.5|
|a-model|0.8%|99.2%|89.9%|80.2|
|b-model|1.0%|99.0%|90.0%|95.0%|
<!-- LEADERBOARD_END -->
HHEM-2.3 is used to evaluate over 7700 articles.
|old-model|99%|100%|1%|0%|
"""
        parsed = f.parse_vectara_hhem(md)
        self.assertEqual(parsed['updated'], '2026-11-30')
        self.assertEqual(len(parsed['rows']), 3)
        self.assertEqual(parsed['rows'][0]['n'], 'z-model')
        self.assertEqual(parsed['rows'][0]['answer'], 99.9)
        self.assertEqual(parsed['rows'][0]['consistency'], 93.6)
        self.assertEqual(parsed['rows'][0]['avg_words'], 120.5)
        self.assertNotIn('correction', parsed['rows'][0])
        self.assertTrue(parsed['rows'][1]['low_answer'])
        self.assertFalse(parsed['rows'][2]['low_answer'])
        self.assertEqual(f.LOW_ANSWER_RATE, 90.0)
        self.assertNotIn('old-model', {x['n'] for x in parsed['rows']})
        with self.assertRaises(ValueError):
            f.parse_vectara_hhem('<!-- LEADERBOARD_START --><!-- LEADERBOARD_END --> old 1,000 documents')

    def test_omniscience_current_metrics_only(self):
        html = (r'{\"release\":{\"slug\":\"deepseek-v4-pro\",\"name\":\"DeepSeek V4 Pro\"},'
                r'\"creator\":{\"name\":\"DeepSeek\"},'
                r'\"omniscience\":-2.7,\"omniscienceBreakdown\":{\"accuracy\":0.46,'
                r'\"hallucinationRate\":0.45},\"omniscienceV1\":{\"netScore\":8}}')
        rows = f.parse_omniscience(html)
        self.assertEqual(rows, [{'n': 'DeepSeek V4 Pro', 'maker': 'DeepSeek',
                                 'accuracy': 46.0, 'net': -2.7}])
        self.assertNotIn('hallucination', rows[0])
        self.assertNotIn('hallucinationRate', rows[0])
    def test_omniscience_full_manifest_keeps_effort_configurations(self):
        manifest = {'models': [
            {'name': 'DeepSeek V4 Pro 0813 (Max)', 'creator': {'name': 'DeepSeek'},
             'effort': {'slug': 'max'}, 'omniscience': -6.4,
             'omniscienceBreakdown': {'accuracy': 0.452, 'hallucinationRate': 0.6}},
            {'name': 'DeepSeek V4 Pro 0813 (High)', 'creator': {'name': 'DeepSeek'},
             'effort': {'slug': 'high'}, 'omniscience': -6.5,
             'omniscienceBreakdown': {'accuracy': 0.451}},
            {'name': 'No current score', 'omniscience': None,
             'omniscienceBreakdown': {'accuracy': 0.9}},
        ]}
        rows = f.parse_omniscience(json.dumps(manifest))
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0]['effort'], 'max')
        self.assertEqual(rows[1]['effort'], 'high')
        self.assertAlmostEqual(rows[0]['accuracy'], 45.2)
        self.assertTrue(all('hallucinationRate' not in row for row in rows))

    def test_omniscience_upstream_change_degrades_instead_of_blocking(self):
        # v2.12.0：上游改版（页面无全量 manifest、字段改扁平）解析不足 50 行 → 记状态、不阻断发版
        html = (r'{\"release\":{\"slug\":\"x\",\"name\":\"X\"},\"creator\":{\"name\":\"Y\"},'
                r'\"accuracy\":0.46,\"hallucinationRate\":0.45,\"attemptRate\":0.9,\"score\":1}')
        rows, status, error = b.resolve_omniscience({'aa_omniscience': html})
        self.assertEqual(rows, [])
        self.assertEqual(status, b.OMNI_UNAVAILABLE)
        self.assertIn('全量清单', error)
        # 正常全量清单（>=50 行）保持原样：不记状态、不清空
        manifest = {'models': [{'name': 'M%d' % i, 'creator': {'name': 'C'},
                                'omniscience': -1.0,
                                'omniscienceBreakdown': {'accuracy': 0.5}} for i in range(60)]}
        rows, status, error = b.resolve_omniscience({'aa_omniscience': json.dumps(manifest)})
        self.assertEqual(len(rows), 60)
        self.assertIsNone(status)
        self.assertIsNone(error)
        # 本周没抓到原始文件：空态、无状态（前端走「未收录或抓取失败」）
        self.assertEqual(b.resolve_omniscience({}), ([], None, None))



class TestAllroundV2180(unittest.TestCase):
    """v2.18.0 AI 十项全能（AI Decathlon）：13 题 / 10 类；零分原因、参测 harness、成本字段；源缺失降级空态。"""
    SCORES = {
        'updated': '2026-12-19',
        'cost_source': {'fetched': '2026-11-13', 'usd_cny': 6.7133},
        'order': ['m1', 'm2', 'm3'],
        'scores': {
            'm1': {'total': 92.1, 'rank': 1, 'status': 'ranked', 'done': 13,
                   'kinds': {'standard': 95.0, 'design': 89.0},
                   'categories': {'reason': 100.0, 'algo': 90.0},
                   'tasks': {'t1': 100.0, 't2': 0},
                   'cost': {'cny': 24.7, 'api_usd': 220.6, 'tokens': 370371400, 'tps': 40.9,
                            'basis': 'subscription', 'method': 'api_price',
                            'plan': {'name': 'OpenAI Pro 200'}}},
            'm2': {'total': 46.5, 'rank': 2, 'status': 'ranked', 'done': 13,
                   'kinds': {'standard': 50.0, 'design': 40.0},
                   'categories': {'reason': 60.0}, 'tasks': {'t1': 60.0}, 'cost': {}},
            'm3': {'total': None, 'rank': None, 'status': 'testing', 'done': 0,
                   'kinds': {}, 'categories': {}, 'tasks': {}, 'cost': {}},
        }}
    MODELS = [{'id': 'm1', 'name': 'Model One', 'vendor': 'OpenAI', 'region': 'us',
               'agent': 'Codex', 'effort': 'xhigh', 'tested': '2026-11-04', 'released': '2026-10-01'},
              {'id': 'm2', 'name': 'Model Two', 'vendor': 'Zhipu', 'region': 'cn',
               'agent': 'ZCode', 'effort': 'max'},
              {'id': 'm3', 'name': 'Model Three', 'vendor': 'ByteDance', 'region': 'cn'}]
    TMETA = {'categories': [
        {'key': 'reason', 'name': '数学推理', 'short': '数学推理', 'en': 'Math Reasoning',
         'tasks': [{'key': 't1', 'source': 'formal-proof', 'short': '形式化证明', 'name_en': 'Formal Proofs'},
                   {'key': 't2', 'source': 'math-olympiad', 'short': '数学竞赛', 'name_en': 'Math Olympiad'}]},
        {'key': 'algo', 'name': '性能优化', 'short': '性能优化', 'en': 'Optimization', 'tasks': []}]}
    ZEROS = {'reasons': {'t2': {'m1': {'kind': 'refusal', 'zh': '模型拒答', 'en': 'refused'}}}}

    def _raw(self, drop=None):
        raw = {'allround_scores': json.dumps(self.SCORES), 'allround_models': json.dumps(self.MODELS),
               'allround_tasks_meta': json.dumps(self.TMETA), 'allround_zeros': json.dumps(self.ZEROS)}
        if drop:
            raw.pop(drop)
        return raw

    def test_parse_fields_zeros_and_logos(self):
        data, status, err = b.parse_allround(self._raw())
        self.assertIsNone(status)
        self.assertIsNone(err)
        self.assertEqual(data['updated'], '2026-12-19')
        self.assertEqual(data['counts'],
                         {'models': 3, 'ranked': 2, 'categories': 2, 'tasks': 2, 'zero_pairs': 1})
        m1 = data['models'][0]
        self.assertEqual((m1['n'], m1['c'], m1['total'], m1['rank']), ('Model One', 'OpenAI', 92.1, 1))
        self.assertEqual(m1['country'], 'us')
        self.assertEqual(m1['logo'], 'assets/logos/openai.svg')
        self.assertEqual((m1['agent'], m1['effort'], m1['tested']), ('Codex', 'xhigh', '2026-11-04'))
        self.assertEqual(m1['cost']['cny'], 24.7)
        self.assertEqual(m1['cost']['plan'], 'OpenAI Pro 200')
        self.assertEqual(m1['tasks'], {'t1': 100.0, 't2': 0})
        self.assertEqual(m1['cats'], {'reason': 100.0, 'algo': 90.0})
        self.assertEqual(m1['zeros'], [{'t': 't2', 'kind': 'refusal', 'zh': '模型拒答'}])
        self.assertEqual(data['models'][1]['logo'], 'assets/logos/z-ai.svg')   # Zhipu -> z-ai
        self.assertIsNone(data['models'][2]['logo'])                          # 无素材回退首字母方块
        self.assertIsNone(data['models'][2]['total'])                         # testing 不计分
        self.assertEqual(data['tasks'][0]['short'], '形式化证明')
        self.assertEqual(data['tasks'][0]['cat'], 'reason')

    def test_missing_source_degrades_to_empty_state(self):
        data, status, err = b.parse_allround(self._raw(drop='allround_zeros'))
        self.assertEqual(status, b.ALLROUND_UNAVAILABLE)
        self.assertTrue(err)
        self.assertEqual(data['models'], [])
        self.assertEqual(data['counts'], {})


class TestAllroundV2181(unittest.TestCase):
    """v2.18.1 十项全能改抓已发布站点数据（gh-pages decathlon/data）：tasks.json 列表结构、
    上游 rank 与 task_info 标注、题目限时与题型；上游未给名次时按总分补名次。"""
    SCORES = {
        'updated': '2026-12-22',
        'order': ['a', 'b', 'c'],
        'scores': {
            'a': {'total': 89.9, 'rank': 2, 'status': 'ranked', 'done': 13,
                  'kinds': {'standard': 92.7, 'design': 87.2},
                  'categories': {'reason': 90.0, 'algo': 80.0},
                  'tasks': {'t1': 100.0, 't2': 0},
                  'task_info': {'t2': {'source': 'manual', 'anomaly': [{'text': 'with fallback'}]}},
                  'cost': {'cny': 35.4, 'api_usd': 239.0, 'tokens': 378602757, 'tps': 126.5,
                           'plan': {'name': 'Claude Ultra'}}},
            'b': {'total': 92.1, 'rank': 1, 'status': 'ranked', 'done': 13,
                  'kinds': {}, 'categories': {}, 'tasks': {}, 'cost': {}},
            'c': {'total': 62.9, 'rank': None, 'status': 'ranked', 'done': 13,
                  'kinds': {}, 'categories': {}, 'tasks': {'t1': 0}, 'cost': {}},
        }}
    MODELS = [{'id': 'a', 'name': 'Claude Opus 5.6', 'vendor': 'Anthropic', 'region': 'us',
               'agent': 'Claude Code', 'effort': 'xhigh', 'tested': '2026-12-22'},
              {'id': 'b', 'name': 'GPT 6.3 Astra', 'vendor': 'OpenAI', 'region': 'us'},
              {'id': 'c', 'name': 'Claude Opus 5.5', 'vendor': 'Anthropic', 'region': 'us'}]
    TASKS = [{'key': 'reason', 'name': '数学推理', 'short': '数学推理', 'kind': 'standard', 'weight': 10,
              'tasks': [{'key': 't1', 'name': '形式化证明', 'short': '形式化证明', 'name_en': 'Formal Proofs',
                         'minutes': 60, 'kind': 'standard', 'no': 1},
                        {'key': 't2', 'name': '数学竞赛', 'short': '数学竞赛', 'minutes': 60,
                         'kind': 'standard', 'no': 2}]},
             {'key': 'algo', 'name': '性能优化', 'short': '性能优化', 'kind': 'standard', 'weight': 10,
              'tasks': []}]
    ZEROS = {'reasons': {'t2': {'a': {'kind': 'wrong', 'zh': '答案错误', 'en': 'wrong'}}}}

    def _raw(self):
        return {'allround_scores': json.dumps(self.SCORES), 'allround_models': json.dumps(self.MODELS),
                'allround_tasks': json.dumps(self.TASKS), 'allround_zeros': json.dumps(self.ZEROS)}

    def test_published_site_structure_notes_and_rank_fallback(self):
        data, status, err = b.parse_allround(self._raw())
        self.assertIsNone(status)
        self.assertIsNone(err)
        self.assertEqual(data['updated'], '2026-12-22')
        self.assertEqual(data['source_branch'], 'gh-pages')
        self.assertEqual(data['counts'],
                         {'models': 3, 'ranked': 3, 'categories': 2, 'tasks': 2, 'zero_pairs': 2})
        a = data['models'][0]
        self.assertEqual((a['n'], a['c'], a['total'], a['rank']), ('Claude Opus 5.6', 'Anthropic', 89.9, 2))
        self.assertEqual(a['notes'], [{'t': 't2', 'source': 'manual', 'anomalies': ['with fallback']}])
        self.assertEqual(a['zeros'], [{'t': 't2', 'kind': 'wrong', 'zh': '答案错误'}])
        self.assertEqual(a['cost']['plan'], 'Claude Ultra')
        self.assertEqual(data['models'][1]['notes'], [])
        # 上游未给名次（c）→ 按总分降序补名次，上游已给的名次口径不变
        self.assertEqual([r['rank'] for r in data['models']], [2, 1, 3])
        self.assertEqual(data['tasks'][0]['min'], 60)
        self.assertEqual(data['tasks'][0]['kind'], 'standard')
        self.assertEqual(data['tasks'][0]['no'], 1)
        self.assertEqual(data['categories'][0]['kind'], 'standard')
        self.assertEqual(data['categories'][0]['weight'], 10)

    def test_legacy_tasks_meta_key_still_parses(self):
        raw = self._raw()
        raw['allround_tasks_meta'] = json.dumps({'categories': json.loads(raw.pop('allround_tasks'))})
        data, status, err = b.parse_allround(raw)
        self.assertIsNone(status)
        self.assertEqual(len(data['tasks']), 2)

    def test_loader_maps_legacy_tasks_meta_file(self):
        import gzip
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            with gzip.open(os.path.join(d, 'allround_tasks_meta.json.gz'), 'wt', encoding='utf-8') as f:
                f.write(json.dumps(self.TASKS))
            out = b.load_allround_raw(d)
        self.assertIn('allround_tasks', out)
        self.assertNotIn('allround_tasks_meta', out)


class TestShippedSnapshot(unittest.TestCase):
    """入库产物自检：latest.json、版本化快照、index.html、离线版必须互相一致，数据引用不能断。"""
    ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    HERE = os.path.dirname(os.path.abspath(__file__))

    @classmethod
    def setUpClass(cls):
        with open(os.path.join(cls.HERE, 'data', 'latest.json'), encoding='utf-8') as f:
            cls.d = json.load(f)
        with open(os.path.join(cls.ROOT, 'index.html'), encoding='utf-8') as f:
            cls.html = f.read()

    def test_latest_equals_versioned_snapshot(self):
        stamp = self.d['meta']['stamp']
        with open(os.path.join(self.HERE, 'data', 'snapshot_%s.json' % stamp), encoding='utf-8') as f:
            self.assertEqual(json.load(f), self.d, 'latest.json 与 snapshot_%s.json 不一致' % stamp)

    def test_counts_match_arrays_and_ids_unique(self):
        c = self.d['meta']['counts']
        self.assertEqual(c['aa_universe'], len(self.d['aa']))
        self.assertEqual(c['aa_unique_models'], len({r['n'] for r in self.d['aa']}))
        self.assertEqual(c['aihot'], len(self.d['aihot']))
        self.assertEqual(c['facts'], len(self.d['facts']))
        self.assertEqual(c['vectara'], len(self.d['vectara']))
        self.assertEqual(c['omniscience'], len(self.d['omniscience']))
        for k in ('image', 'video'):
            self.assertEqual(c['aa_media'][k], len(self.d[k]), k)
        for k in ('aa', 'aihot', 'facts', 'image', 'video'):
            ids = [r['_id'] for r in self.d[k]]
            self.assertEqual(len(ids), len(set(ids)), '%s 有重复 _id' % k)
        ar_ids = [r['_id'] for r in self.d['allround']['models']]
        self.assertEqual(len(ar_ids), len(set(ar_ids)), 'allround 有重复 _id')

    def _walk(self, v, path=''):
        if isinstance(v, float):
            self.assertTrue(math.isfinite(v), '非有限数值：' + path)
        elif isinstance(v, dict):
            for k, x in v.items():
                self._walk(x, path + '/' + str(k))
        elif isinstance(v, list):
            for i, x in enumerate(v):
                self._walk(x, path + '[%d]' % i)

    def test_no_nan_or_infinity_and_scores_in_range(self):
        self._walk(self.d)
        for r in self.d['facts']:
            self.assertTrue(0 <= r['accuracy'] <= 100, r['n'])
        for r in self.d['aa']:
            if r['i'] is not None:
                self.assertTrue(0 <= r['i'] <= 100, r['n'])

    def test_logo_references_exist(self):
        rows = [r for k in ('aa', 'aihot', 'image', 'video') for r in self.d[k]] + list(self.d['allround']['models'])
        missing = sorted({r['logo'] for r in rows
                          if r.get('logo') and not os.path.exists(os.path.join(self.ROOT, r['logo']))})
        self.assertEqual(missing, [], '数据引用了不存在的 logo')

    def test_allround_board_present_and_consistent(self):
        ar = self.d.get('allround')
        self.assertIsInstance(ar, dict, '快照缺少 allround')
        self.assertNotIn('status', ar, '十项全能应为可用态（上游缺失时才是空态）')
        self.assertEqual(len(ar['categories']), 10)
        self.assertEqual(len(ar['tasks']), 13)
        self.assertEqual(ar['counts']['categories'], 10)
        self.assertEqual(ar['counts']['tasks'], 13)
        self.assertEqual(ar['counts']['models'], len(ar['models']))
        ranked = [r for r in ar['models'] if r['status'] == 'ranked' and r['total'] is not None]
        self.assertEqual(ar['counts']['ranked'], len(ranked))
        self.assertGreaterEqual(len(ranked), 20)
        self.assertEqual(ar['counts']['zero_pairs'], sum(len(r.get('zeros') or []) for r in ar['models']))
        by_rank = sorted(ranked, key=lambda r: r['rank'])
        self.assertEqual(by_rank[0]['rank'], 1)
        self.assertEqual(by_rank[-1]['rank'], len(ranked))
        totals = [r['total'] for r in by_rank]
        self.assertEqual(totals, sorted(totals, reverse=True), '排名与总分不一致')
        for r in ar['models']:
            self.assertIsInstance(r.get('notes'), list, r['n'])   # v2.18.1：上游标注字段必须存在
            for v in list((r.get('cats') or {}).values()) + list((r.get('tasks') or {}).values()):
                if v is not None:   # testing 中的模型分项为 null，不补 0
                    self.assertTrue(0 <= v <= 100, r['n'])
            for z in r.get('zeros') or []:
                self.assertIn('t', z)

    def test_index_embeds_latest_data_and_version(self):
        marker = 'window.__DATA__ = '
        k = self.html.find(marker)
        self.assertGreaterEqual(k, 0, 'index.html 里找不到内嵌数据 window.__DATA__')
        embedded, _ = json.JSONDecoder().raw_decode(self.html[k + len(marker):])
        self.assertEqual(embedded, self.d, 'index.html 内嵌数据与 latest.json 不一致，需要重跑 build_site_v2.py')
        self.assertIn('<span class="ver num">%s</span>' % self.d['meta']['version'], self.html)

    def test_offline_build_is_index_with_assets_inlined(self):
        offline = os.path.join(self.ROOT, 'offline', 'model-cutline-offline.html')
        versioned = os.path.join(self.ROOT, 'offline', 'model-cutline-%s-offline.html' % self.d['meta']['version'])
        with open(offline, encoding='utf-8') as f:
            a = f.read()
        with open(versioned, encoding='utf-8') as f:
            self.assertEqual(f.read(), a, '离线版稳定文件名与版本文件名内容不一致')
        # v2.19.0：静态区逐处内联；数据区（18 周历史快照）不再逐处内联，改为 window.__ASSETS__ 映射，
        # 由 app.js 的 assetSrc() 取用——否则同一张 logo 会出现两千多次，离线版涨到 9 MB。
        marker = 'window.__ASSETS__ = '
        k = a.find(marker)
        self.assertGreaterEqual(k, 0, '离线版缺少 window.__ASSETS__ 资源映射')
        mapping, _ = json.JSONDecoder().raw_decode(a[k + len(marker):])
        self.assertTrue(mapping, '资源映射为空')
        for rel, uri in mapping.items():
            self.assertTrue(uri.startswith('data:'), rel + ' 不是 data URI')
        refs = set(re.findall(r'assets/[A-Za-z0-9_\-./]+', a))
        self.assertEqual(refs - set(mapping), set(), '离线版仍有未内联/未映射的本地资源')
        self.assertLess(a.find(marker), a.find('<script type="module">'), '映射必须在模块脚本之前注入')
        self.assertNotIn('src="assets/', a)
        self.assertNotIn('href="assets/', a)


class TestBuildReproducibleAndNoLeaks(unittest.TestCase):
    """在临时副本里从 raw 快照重建数据与页面，产物必须与入库文件逐字节一致；构建过程不得泄漏文件句柄。"""
    ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

    def test_rebuild_matches_committed_outputs_without_resource_warning(self):
        with tempfile.TemporaryDirectory() as tmp:
            work = os.path.join(tmp, 'repo')
            shutil.copytree(self.ROOT, work, ignore=shutil.ignore_patterns('.git', '__pycache__'))
            env = dict(os.environ, PYTHONDONTWRITEBYTECODE='1', PYTHONIOENCODING='utf-8')
            for script in ('build_data_v2.py', 'build_site_v2.py', 'build_offline.py'):
                p = subprocess.run([sys.executable, '-W', 'always::ResourceWarning', script],
                                   cwd=os.path.join(work, 'src'), env=env, capture_output=True, encoding='utf-8', timeout=300)
                self.assertEqual(p.returncode, 0, script + ' 失败：' + p.stderr[-800:])
                self.assertNotIn('ResourceWarning', p.stderr, script + ' 有未关闭的文件：\n' + p.stderr[-800:])
            for rel in ('src/data/latest.json', 'index.html', 'offline/model-cutline-offline.html'):
                with open(os.path.join(work, rel), 'rb') as f1, open(os.path.join(self.ROOT, rel), 'rb') as f2:
                    self.assertEqual(f1.read(), f2.read(), rel + ' 重建结果与入库文件不一致')




class TestAllroundCnOpenFlags(unittest.TestCase):
    """v2.19.1：十项全能行必须带国产/开源标记，否则面板的国产/开源开关点了没反应。"""

    ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

    def test_rows_carry_cn_and_open_flags(self):
        with open(os.path.join(self.ROOT, 'src', 'data', 'latest.json'), encoding='utf-8') as f:
            d = json.load(f)
        rows = d['allround']['models']
        self.assertTrue(rows)
        for r in rows:
            self.assertIn(r.get('cn'), (0, 1), r['n'])
            self.assertIn(r.get('o'), (0, 1), r['n'])
        by = {r['n']: r for r in rows}
        self.assertEqual(by['DeepSeek V4.1 Flash 1214']['cn'], 1, '国产按上游 region=cn')
        self.assertEqual(by['GPT 6.3 Astra']['cn'], 0)
        self.assertEqual(by['Kimi K3.1 Pro']['o'], 1, '站内 override：开放权重')
        self.assertEqual(by['MiniMax M4']['o'], 1, 'v2.20.1：官方承诺开源，计入开源')
        self.assertEqual(by['GLM-5.4']['o'], 1, 'v2.19.2：2026-12-23 已开放权重')
        self.assertEqual(by['Qwen4 Max']['o'], 0, 'Qwen Max 系闭源')
        self.assertEqual(by['GPT 6.3 Astra']['o'], 0)
        self.assertEqual(by['Hy4']['o'], 1, 'AA 侧 Tencent Hy4 页判开放权重，尾词和厂商匹配后应一致')
        cn = sum(r['cn'] for r in rows)
        op = sum(r['o'] for r in rows)
        self.assertTrue(0 < cn < len(rows), cn)
        self.assertTrue(0 < op < len(rows), op)


class TestOpenWeightsFlags(unittest.TestCase):
    """v2.20.1：开源标记＝权重已公开可下载，或官方亲口承诺开源（第三方传闻不算）。"""

    ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

    def _load(self):
        with open(os.path.join(self.ROOT, 'src', 'data', 'latest.json'), encoding='utf-8') as f:
            return json.load(f)

    def _aa(self, d, name):
        rows = [x for x in d['aa'] if x['n'] == name]
        self.assertTrue(rows, name + ' 不在 AA 行里')
        return rows

    def test_minimax_m4_open_by_official_promise(self):
        d = self._load()
        for x in self._aa(d, 'MiniMax-M4'):
            self.assertEqual(x['o'], 1, 'MiniMax M4：官方技术报告自述 open-weight + 官方 README 承诺放权重 → 记开源')
        ar = {r['n']: r for r in d['allround']['models']}
        self.assertEqual(ar['MiniMax M4']['o'], 1, '十项全能行同步')

    def test_glm_5_4_open_since_2026_12_23(self):
        d = self._load()
        for x in self._aa(d, 'GLM-5.4'):
            self.assertEqual(x['o'], 1, '智谱 2026-12-23 已开放 GLM-5.4 权重（HF zai-org/GLM-5.4）')
        ar = {r['n']: r for r in d['allround']['models']}
        self.assertEqual(ar['GLM-5.4']['o'], 1, '十项全能行同步')

    def test_kimi_k3_1_pro_stays_open(self):
        d = self._load()
        for x in self._aa(d, 'Kimi K3.1 Pro'):
            self.assertEqual(x['o'], 1, '月之暗面 2026-11-04 已放 Kimi K3.1 Pro 权重，AA 页标 Open weights')

class TestAllroundSpeedJoin(unittest.TestCase):
    """v2.20.0：十项全能行补「智能分 × 平均速度」子榜要用的两个量。
    tps ＝ 上游 cost.tps 原样带出（UP 主实测平均速度，不改算）；
    i   ＝ 该模型在 AA 的最高智能分（同名配置取最高档，与站内默认「每模型仅最高档」同口径）。
    匹配：全名相同 > AA 侧带厂商前缀时尾词相同且厂商一致 > 全名是唯一一条 AA 名前缀且厂商一致；
    歧义或未命中一律留 None，不补 0、不借用别的模型。"""

    AA = [
        {'_id': 'a0', 'n': 'GPT-6.3 Astra', 'c': 'OpenAI', 'i': 59, 'e': 'xhigh'},
        {'_id': 'a1', 'n': 'GPT-6.3 Astra', 'c': 'OpenAI', 'i': 61, 'e': 'max'},
        {'_id': 'a2', 'n': 'Tencent Hy4', 'c': 'Tencent', 'i': 32, 'e': ''},
        {'_id': 'a3', 'n': 'ERNIE 5.5 Flash Preview', 'c': 'Baidu', 'i': 29, 'e': ''},
        {'_id': 'a4', 'n': 'No Score', 'c': 'OpenAI', 'i': None, 'e': 'max'},
    ]

    def _ar(self):
        return {'models': [
            {'n': 'GPT 6.3 Astra', 'c': 'OpenAI', 'cost': {'tps': 40.9}},
            {'n': 'Hy4', 'c': 'Tencent', 'cost': {'tps': 71.0}},
            {'n': 'ERNIE 5.5 Flash', 'c': 'Baidu', 'cost': {'tps': 131.6}},
            {'n': 'GPT 6.2 Astra', 'c': 'OpenAI', 'cost': {'tps': 24.0}},
            {'n': 'No Speed', 'c': 'OpenAI', 'cost': {}},
            {'n': 'No Score', 'c': 'OpenAI', 'cost': {'tps': 10.0}},
        ]}

    def test_join_rules_and_stats(self):
        ar = self._ar()
        st = b.join_allround_speed(ar, self.AA)
        by = {r['n']: r for r in ar['models']}
        a = by['GPT 6.3 Astra']
        self.assertEqual((a['i'], a['ai_e'], a['ai_id'], a['ai_src'], a['tps']),
                         (61, 'max', 'a1', 'name', 40.9), '同名多档取最高档，并记住该档位与 AA 行 id')
        self.assertEqual((by['Hy4']['i'], by['Hy4']['ai_id'], by['Hy4']['ai_src']),
                         (32, 'a2', 'tail'), 'AA 侧带厂商前缀：尾词相同且厂商一致')
        self.assertEqual((by['ERNIE 5.5 Flash']['i'], by['ERNIE 5.5 Flash']['ai_id'], by['ERNIE 5.5 Flash']['ai_src']),
                         (29, 'a3', 'prefix'), '十项全能名是唯一一条 AA 名前缀且厂商一致')
        self.assertIsNone(by['GPT 6.2 Astra']['i'], 'AA 未收录 → 不补 0')
        self.assertIsNone(by['GPT 6.2 Astra']['ai_id'])
        self.assertEqual(by['GPT 6.2 Astra']['tps'], 24.0, '速度仍如实带出')
        self.assertIsNone(by['No Speed']['tps'], '上游无速度 → 不补 0')
        self.assertIsNone(by['No Score']['i'], 'AA 行没有智能分 → 不算命中')
        self.assertEqual(st['joined'], 3)
        self.assertEqual(st['unmatched'], 3)
        self.assertEqual(st['with_speed'], 5)
        self.assertEqual(st['plottable'], 3)
        self.assertEqual(ar['counts']['speed'], st, '统计写回 counts')

    def test_speed_alias_needs_same_maker_and_uses_highest_score(self):
        aa = [{'_id': 'a0', 'n': 'Gemini Helium', 'c': 'Google', 'i': 50},
              {'_id': 'a1', 'n': 'Gemini Helium', 'c': 'Google', 'i': 55}]
        ar = {'models': [{'n': n, 'c': c} for n, c in [('Gemini 4 Helium', 'Google'),
                            ('Gemini 4 Helium', 'Other'), ('Gemini Helium', 'Other')]]}
        b.join_allround_speed(ar, aa)
        self.assertEqual([r['ai_id'] for r in ar['models']], ['a1', None, None])

    def test_vendor_mismatch_does_not_join(self):
        ar = {'models': [{'n': 'Hy4', 'c': 'Baidu', 'cost': {'tps': 5.0}}]}
        st = b.join_allround_speed(ar, self.AA)
        self.assertIsNone(ar['models'][0]['i'], '厂商不同不得合并')
        self.assertEqual(st['unmatched'], 1)

    def test_ambiguous_prefix_or_tail_stays_unmatched(self):
        aa = [{'_id': 'a0', 'n': 'Foo Bar', 'c': 'X', 'i': 40, 'e': 'max'},
              {'_id': 'a1', 'n': 'Foo Baz', 'c': 'X', 'i': 41, 'e': 'max'},
              {'_id': 'a2', 'n': 'Qux Bar', 'c': 'X', 'i': 42, 'e': 'max'}]
        ar = {'models': [{'n': 'Foo', 'c': 'X', 'cost': {'tps': 10.0}},
                         {'n': 'Bar', 'c': 'X', 'cost': {'tps': 11.0}}]}
        st = b.join_allround_speed(ar, aa)
        self.assertEqual([r['i'] for r in ar['models']], [None, None], '前缀/尾词歧义时不猜')
        self.assertEqual(st['unmatched'], 2)


class TestAllroundSpeedSnapshot(unittest.TestCase):
    """v2.20.0：入库快照里十项全能行必须带 tps / i / ai_*，且命中行的 i 等于 AA 同名最高档。"""

    ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

    def test_rows_carry_speed_and_intelligence(self):
        with open(os.path.join(self.ROOT, 'src', 'data', 'latest.json'), encoding='utf-8') as f:
            d = json.load(f)
        rows = d['allround']['models']
        self.assertTrue(rows)
        for r in rows:
            for k in ('tps', 'i', 'ai_e', 'ai_id', 'ai_n', 'ai_src'):
                self.assertIn(k, r, '%s 缺字段 %s' % (r['n'], k))
            self.assertEqual(r['tps'], (r.get('cost') or {}).get('tps'), r['n'])
        best = {}
        for a in d['aa']:
            if a.get('i') is None:
                continue
            k = b.open_key(a['n'])
            best[k] = max(best.get(k, -1), a['i'])
        for r in rows:
            if r['ai_src'] == 'name':
                self.assertEqual(r['i'], best[b.open_key(r['n'])], r['n'])
            if r['i'] is not None:
                self.assertTrue(0 <= r['i'] <= 100, r['n'])
                self.assertTrue(any(a['_id'] == r['ai_id'] and a['i'] == r['i'] for a in d['aa']), r['n'])
        st = d['allround']['counts']['speed']
        self.assertEqual(st['joined'], sum(1 for r in rows if r['i'] is not None))
        self.assertEqual(st['unmatched'], sum(1 for r in rows if r['i'] is None))
        self.assertEqual(st['with_speed'], sum(1 for r in rows if r['tps'] is not None))
        self.assertEqual(st['plottable'], sum(1 for r in rows if r['i'] is not None and r['tps'] is not None))
        self.assertGreaterEqual(st['plottable'], 15, '可入图的点太少，上游可能改版')



class TestHardening(unittest.TestCase):
    """离线资源路径约束，以及事实性解析对非有限数和布尔值的拒绝。"""

    def test_build_offline_data_uri_blocks_path_traversal(self):
        import build_offline as bo
        self.assertIsNone(bo.data_uri('assets/../../README.md'))
        self.assertIsNone(bo.data_uri('assets/../src/core.js'))
        self.assertIsNone(bo.data_uri('assets/does-not-exist.svg'))
        self.assertIsNotNone(bo.data_uri('assets/logos/openai.svg'))

    def test_script_json_escapes_markup_and_line_separators(self):
        import build_site_v2 as bs
        payload = {'name': '</script><!--<script>alert(1)</script>', 'sep': 'a\u2028b\u2029c'}
        out = bs.script_json(payload)
        self.assertNotIn('</script>', out)
        self.assertNotIn('<!--', out)
        self.assertNotIn('\u2028', out)
        self.assertNotIn('\u2029', out)
        self.assertNotIn('<', out)
        self.assertEqual(json.loads(out), payload)

    def test_factuality_pct_and_omniscience_reject_non_finite_and_bool(self):
        import factuality as f
        self.assertIsNone(f._pct('NaN'))
        self.assertIsNone(f._pct('inf'))
        self.assertIsNone(f._pct('N/A'))
        self.assertEqual(f._pct('12.5%'), 12.5)
        manifest = json.dumps({'models': [
            {'name': 'BadBool', 'omniscience': True, 'omniscienceBreakdown': {'accuracy': 0.5}},
            {'name': 'BadNaN', 'omniscience': float('nan'), 'omniscienceBreakdown': {'accuracy': 0.5}},
            {'name': 'Good', 'omniscience': 12.3, 'omniscienceBreakdown': {'accuracy': 0.6}},
        ]}, allow_nan=True)
        rows = f.parse_omniscience(manifest)
        self.assertEqual([r['n'] for r in rows], ['Good'])


if __name__ == '__main__':
    unittest.main()