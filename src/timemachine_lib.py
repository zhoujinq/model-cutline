"""斩杀镜时光机 · 共享层：存档解码、RSC 对象抽取、解析闸门、厂商国别映射。

抓取层（timemachine_fetch.py）用闸门选档，构建层（timemachine_build.py）用同一套解析，
保证「选档时看到的模型数」与「最终入库的模型数」一致。
"""
import gzip
import json
import math
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
RAW = os.path.join(ROOT, 'src', 'data', 'raw', 'timemachine')
OUT = os.path.join(ROOT, 'timemachine')
NOTES = os.path.join(HERE, 'data', 'timemachine_notes.json')

# 解析闸门（2026-12-24 修订）：
#   早期（8-23~10-25）AA 给几乎所有配置都算了智能分（263~297 行）；
#   后期（11-01 起）页面把配置拆成「有智能分」和「intelligenceIndex:null、只有分项 scores」两拨，
#   有分的那拨只有 86~140 行——这是榜单真实状态，不是解析漏字段（已逐期核实）。
#   所以完整性判据改为「榜单配置总数 population」稳定在 263~309，另给有分配置数与带成本数设下限。
MIN_POP = 250      # 非弃用配置总数（population）下限：识别残缺存档
MIN_ROWS = 60      # 有数值智能分的配置数下限
MIN_COST = 30      # 其中带每任务成本的配置数下限

KEYS = ('name', 'shortName', 'slug', 'intelligenceIndex', 'intelligenceIndexCostPerTask',
        'modelCreatorName', 'release', 'suffix', 'releaseDate', 'price1mInputTokens',
        'contextWindowTokens', 'intelligenceIndexTimePerTask')


def decode(raw):
    """原始响应 -> HTML 文本：gzip / brotli / 明文三种都认。"""
    if raw[:2] == b'\x1f\x8b':
        raw = gzip.decompress(raw)
    else:
        try:
            import brotli
            raw = brotli.decompress(raw)
        except Exception:      # noqa: BLE001
            pass
    return raw.decode('utf-8', errors='replace')


def load_html(ts):
    with gzip.open(os.path.join(RAW, '%s.html.gz' % ts), 'rb') as f:
        return f.read().decode('utf-8', errors='replace')


def val(v):
    """存档里的 '$undefined' / 空串 / 布尔一律当缺失，绝不当 0。"""
    if v is None or isinstance(v, bool):
        return None
    if isinstance(v, str):
        return None if v.strip() in ('', '$undefined', 'undefined', 'null') else v
    if isinstance(v, (int, float)):
        return v if math.isfinite(v) else None
    return None


def rsc_text(html):
    buf = []
    for c in re.findall(r'self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)', html):
        try:
            buf.append(json.loads(c))
        except Exception:      # noqa: BLE001
            pass
    return ''.join(buf)


def scan_objects(text):
    """全文括号配平（字符串/转义感知）：任何 depth 0->1 的 { 到回到 0 的 } 之间的子串都是候选对象。"""
    out = []
    depth = 0
    start = -1
    in_str = False
    esc = False
    for i, ch in enumerate(text):
        if in_str:
            if esc:
                esc = False
            elif ch == '\\':
                esc = True
            elif ch == '"':
                in_str = False
            continue
        if ch == '"':
            in_str = True
        elif ch == '{':
            if depth == 0:
                start = i
            depth += 1
        elif ch == '}':
            depth -= 1
            if depth == 0 and start >= 0:
                out.append(text[start:i + 1])
                start = -1
            elif depth < 0:
                depth = 0
    return out


def regex_objects(text):
    """兜底：从 {"id":" / {"slug":" 起点配平切对象（有些期对象不在 depth 0 起点上）。"""
    out = []
    for m in re.finditer(r'\{"(?:id|slug)":"', text):
        s = m.start()
        depth = 0
        i = s
        in_str = False
        esc = False
        while i < len(text):
            ch = text[i]
            if in_str:
                if esc:
                    esc = False
                elif ch == '\\':
                    esc = True
                elif ch == '"':
                    in_str = False
            else:
                if ch == '"':
                    in_str = True
                elif ch == '{':
                    depth += 1
                elif ch == '}':
                    depth -= 1
                    if depth == 0:
                        out.append(text[s:i + 1])
                        break
            i += 1
    return out


def completeness(o):
    return sum(1 for k in KEYS if o.get(k) not in (None, '', '$undefined'))


def all_models(text):
    """榜单上全部模型配置（含 intelligenceIndex 为 null、只有分项 scores 的）。

    去重键取配置级：id（后期）→ slug（早期）→ name；同名对象多处出现时保留字段最全的一份。
    注意不能拿 release.slug 当键：同一 release 的不同思考档共用它，会把档位折叠掉。
    """
    objs = {}
    for raw in scan_objects(text) + regex_objects(text):
        try:
            o = json.loads(raw)
        except Exception:      # noqa: BLE001
            continue
        if not isinstance(o, dict):
            continue
        if not (o.get('name') or o.get('shortName')):
            continue
        if not (o.get('slug') or o.get('id') or o.get('release')):
            continue
        if 'intelligenceIndex' not in o and 'scores' not in o:
            continue
        key = o.get('id') or o.get('slug') or o.get('name') or o.get('shortName')
        cur = objs.get(key)
        if cur is None or completeness(o) > completeness(cur):
            objs[key] = o
    return objs


def parse_archive(ts):
    """一档存档 -> {'live': 有数值智能分的配置, 'all': 全部非弃用配置, 'population': n, 'gate': {...}}。"""
    everything = all_models(rsc_text(load_html(ts)))
    live_all = [o for o in everything.values() if not o.get('deprecated')]
    scored = [o for o in live_all if val(o.get('intelligenceIndex')) is not None]
    with_cost = sum(1 for o in scored if cost_of(o) is not None)
    gate = {'population': len(live_all), 'rows': len(scored), 'with_cost': with_cost,
            'pass': len(live_all) >= MIN_POP and len(scored) >= MIN_ROWS and with_cost >= MIN_COST}
    return {'live': scored, 'all': live_all, 'population': len(live_all), 'gate': gate}


def cost_of(o):
    c = o.get('intelligenceIndexCostPerTask')
    if isinstance(c, dict):
        cc = c.get('cost')
        if isinstance(cc, dict):
            return val(cc.get('total'))
        return None
    return val(c)


def cost_shape(o):
    c = o.get('intelligenceIndexCostPerTask')
    if isinstance(c, dict):
        return 'nested'
    if val(c) is not None:
        return 'flat'
    return None


def gate_of(parsed):
    """兼容旧调用：parse_archive 的 gate 直接透传。"""
    return parsed['gate']


def aa_country_map(lists):
    """从带 modelCreatorCountry 的档里建「厂商 -> AA 当时标注的国别」映射（仅诊断用，不改站内口径）。"""
    m = {}
    for objs in lists:
        for o in objs:
            name, c = o.get('modelCreatorName'), o.get('modelCreatorCountry')
            if name and c and name not in m:
                m[name] = c
    return m
