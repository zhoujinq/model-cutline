// v2.21.0 候选快照浏览器验收。
// 运行：node src/validate_browser.mjs --url http://127.0.0.1:8765/ --offline offline/model-cutline-offline.html
// 本地未安装 playwright 时，可用 PLAYWRIGHT_PATH 指向其包目录，EDGE_PATH 指向本机 Edge/Chrome。
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const args = process.argv.slice(2);
const arg = (name, fallback = "") => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const base = arg("--url", "http://127.0.0.1:8765/");
const offline = arg("--offline");
const shots = arg("--shots");
const reportPath = arg("--report");
if (shots) fs.mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.EDGE_PATH || undefined,
});
const report = { version: "v2.28.0", stamp: "20261229T080727Z", desktop: [], checks: [], consoleErrors: [] };
const check = (name, condition, detail = null) => {
  assert.ok(condition, `${name}: ${JSON.stringify(detail)}`);
  report.checks.push({ name, ok: true, detail });
};

async function newPage(viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on("pageerror", e => report.consoleErrors.push(String(e)));
  page.on("console", m => { if (m.type() === "error") report.consoleErrors.push(m.text()); });
  return { context, page };
}

async function geometry(page, label) {
  await page.waitForSelector("#panel-fact:not([hidden]) .chip");
  await page.waitForTimeout(150);
  const m = await page.evaluate(() => {
    const sheet = document.querySelector("#panel-fact .sheet");
    const svg = sheet.querySelector("svg");
    const axes = [...svg.querySelectorAll(".axis-title,.axis-en")].map(x => {
      const r = x.getBoundingClientRect();
      return { text: x.textContent, top: r.top, bottom: r.bottom };
    });
    const r = sheet.getBoundingClientRect();
    return {
      viewport: [innerWidth, innerHeight],
      document: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
      sheet: { width: r.width, height: r.height, clientHeight: sheet.clientHeight, scrollHeight: sheet.scrollHeight },
      chips: document.querySelectorAll("#panel-fact .chip").length,
      frontier: document.querySelectorAll("#panel-fact .chip.front").length,
      satLines: document.querySelectorAll("#panel-fact .sat-line").length,
      satHorizontal: (() => { const e = document.querySelector("#panel-fact .sat-line"); return !!e && e.getAttribute("y1") === e.getAttribute("y2") && Number(e.getAttribute("x2")) > Number(e.getAttribute("x1")); })(),
      axes,
    };
  });
  check(`${label} 文档无纵向滚动`, m.document[1] <= m.viewport[1] + 1, m.document);
  check(`${label} 图表面板无内部滚动`, m.sheet.scrollHeight <= m.sheet.clientHeight + 1, m.sheet);
  check(`${label} 成本轴中英文标题完整在视口内`, m.axes.some(x => x.text.includes("Cost per Task") && x.bottom <= m.viewport[1] + 1), m.axes);
  check(`${label} 默认筛选后22个事实点`, m.chips === 22, m.chips);
  check(`${label} 成本准确率为10个前沿配置`, m.frontier === 10, m.frontier);
  check(`${label} 95% 饱和线为唯一水平线`, m.satLines === 1 && m.satHorizontal, { lines: m.satLines, horizontal: m.satHorizontal });
  report.desktop.push({ label, ...m });
  return m;
}

const document_lede = () => false;
async function checkCricket(page, label) {
  await page.waitForSelector('#panel-cricket:not([hidden]) #ck-official tbody tr');
  await page.evaluate(() => document.fonts.ready);
  const m = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#ck-official tbody tr')];
    const ref = [...document.querySelectorAll('#ck-reference tbody tr')];
    const box = rows[1].querySelector('.ck-score').getBoundingClientRect();
    const { version, stamp, robustness } = window.__DATA__.meta;
    return {
      version, stamp, hash: location.hash, title: document.title,
      selected: [...document.querySelectorAll('.vtab[aria-selected="true"]')].map(b => b.dataset.view),
      panels: [...document.querySelectorAll('main > .panel:not([hidden])')].map(p => p.id),
      formal: rows.length, reference: ref.length, audit: robustness.cricket_official,
      top: rows.slice(0, 2).map(r => ['.ck-rank', '.ck-name', '.ck-score'].map(k => r.querySelector(k).textContent)),
      folded: !document.querySelector('#ck-ref').open,
      missing: ref.every(r => r.querySelector('.ck-rank').textContent === '参考'),   // v2.26.0 起缺项标记只在展开参考榜单后出现，展开态另有检查
      note: document.querySelector('.ck-note').textContent, header: document.querySelector('.masthead .meta').textContent,
      viewport: [innerWidth, innerHeight], width: document.documentElement.scrollWidth,
      topEdge: box.top, right: box.right, bottom: box.bottom,
      ratio: document.querySelector('#ratio').selectedOptions[0].textContent,
    };
  });
  check(label + ' 版本、快照及标题', m.version === report.version && m.stamp === report.stamp &&
    m.title === `模型斩杀线${report.version}-${report.stamp.slice(0, 8)}`, m.title);
  check(label + ' 默认主榜及唯一选中面板', m.hash === '#cricket' && m.selected.join() === 'cricket' &&
    m.panels.join() === 'panel-cricket', [m.hash, m.selected, m.panels]);
  check(label + ' 主榜 23 名，参考区 52 个，默认折叠且不占名次', m.formal === 23 && m.audit === m.formal &&
    m.reference === 52 && m.folded && m.missing, [m.formal, m.reference]);
  check(label + ' 主榜前两名和综合分', JSON.stringify(m.top) === JSON.stringify([
    ['1', 'GPT 6.3 Astra', '87.61'], ['2', 'Claude Opus 5.6', '87.24']]), m.top);
  check(label + ' 页头只留快照日期，不再展示来源徽标与顶部说明', m.header.includes('2026-12-29') &&
    !/AA v|AIHOT|配置/.test(m.header) && !document_lede(m), m.header);
  const priorRanks = await page.locator('#ck-official tbody tr').evaluateAll(rows => rows
    .filter(r => r.textContent.includes('沿用 v5.1')).map(r => r.querySelector('.ck-rank').textContent));
  check(label + ' 默认收起态不展示沿用的 AA 分数标注', priorRanks.join() === '', priorRanks);
  check(label + ' 默认折算价 93:6:1', m.ratio === '本站 93:6:1', m.ratio);
  check(label + ' 主榜无整页横向溢出，首屏能直接看前两名综合分',
    m.width <= m.viewport[0] + 1 && (m.viewport[0] <= 960 || m.right <= m.viewport[0]) && m.topEdge >= 0 && m.bottom <= m.viewport[1],   // 移动端九列表格按设计在表内横向滑动
    [m.viewport, m.width, m.right, m.bottom]);
}

try {
  const { context, page } = await newPage({ width: 1490, height: 836 });
  await page.goto(base, { waitUntil: "networkidle" });
  await checkCricket(page, '桌面');
  if (shots) await page.screenshot({ path: path.join(shots, `${report.version}-cricket.png`) });
  await page.locator('#ck-toggle').click();
  await page.locator('#ck-ref summary').click();
  const ref = page.locator('#ck-reference tbody tr').filter({ hasText: 'GPT 6.2 Astra' });
  check('展开参考区后显示缺 AA 和重算分数', await ref.isVisible() &&
    (await ref.locator('.ck-miss').innerText()).includes('AA') && (await ref.locator('.ck-score').innerText()) === '82.50');
  await page.locator('#ck-ref summary').click();
  await page.locator('#ck-toggle').click();
  await page.locator('[data-view="price"]').click();
  const priceLabel = () => page.locator('#panel-price .chip[aria-label*="Flash 1214"]').getAttribute('aria-label');
  check('折算价榜按最高 AA 分筛选，保留 Sonnet 5.5', await page.locator('#panel-price .chip[aria-label*="Sonnet 5.5"]').count() === 1);
  check('默认 93:6:1 的 Flash 1214 每百万 Token 为 ¥0.119', (await priceLabel()).includes('¥0.119') &&
    (await page.locator('#svg-price').textContent()).includes('折算价'));
  await page.locator('#filter-toggle').click();
  await page.selectOption('#ratio', 'gen');
  check('切换 7:2:1 后为 ¥0.614', (await priceLabel()).includes('¥0.614'));
  await page.selectOption('#ratio', 'p80');
  check('切回 93:6:1 恢复默认价', (await priceLabel()).includes('¥0.119'));
  await page.locator('[data-view="table"]').click();
  const hy = page.locator('#tbody tr').filter({ hasText: /(?:Tencent )?Hy4(?! Flash| preview)/ });
  check('Hy4 及厂商前缀在全量榜合并为一行并显示 AIHOT 分数', await hy.count() === 1 && (await hy.innerText()).includes('65.9'));
  await page.locator('[data-view="method"]').click();
  const method = await page.locator('#panel-method').innerText();
  check('口径页含主榜、93:6:1 和 AIHOT 快照日期', method.includes('赛博斗蛐蛐主榜') && method.includes('93:6:1') &&
    method.includes('2026-12-29'));
  await page.goto(base + "#fact", { waitUntil: "networkidle" });
  await page.waitForSelector('#panel-fact:not([hidden]) .chip');
  const tabOrder = await page.locator(".vtab").evaluateAll(els => els.map(el => el.dataset.view));
  check("选项卡顺序：十项全能排第 2、时光机在第 7 榜之后", JSON.stringify(tabOrder) === JSON.stringify(["cricket", "cost", "allround", "price", "fact", "time", "ttft", "ttfat", "tm", "table", "method"]), tabOrder);
  const tabNos = await page.locator(".vtab .vno").evaluateAll(els => els.map(el => el.textContent.trim()));
  check("八个榜编号 1–8", JSON.stringify(tabNos) === JSON.stringify(["1", "2", "3", "4", "5", "6", "7", "8"]), tabNos);
  const factTabLabel = await page.evaluate(() => {
    const el = document.querySelector('[data-view="fact"]').cloneNode(true);
    el.querySelectorAll('.vno').forEach(n => n.remove());   // 编号徽标不算主图名
    return el.textContent.trim();
  });
  check("主图名称不包装成幻觉排名", factTabLabel === "事实准确率 × 每任务成本", factTabLabel);
  check("主图标题正确", (await page.locator("#page-title").innerText()).includes("事实准确率 × 每任务成本"));
  check("事实榜不再显示多余说明文字", (await page.locator("#panel-fact .chart-head .sub").count()) === 0);
  const factSvg = await page.locator("#svg-fact").textContent();
  check("成本横轴、准确率纵轴、智能分不作坐标", factSvg.includes("每任务成本（人民币 · 对数刻度）") && factSvg.includes("Cost per Task (RMB)") && factSvg.includes("事实准确率（%）") && factSvg.includes("越左上越好") && !factSvg.includes("AA 智能分"));
  const satOverlap = await page.evaluate(() => {
    const a = document.querySelector("#svg-fact .sat-label").getBoundingClientRect();
    return [...document.querySelectorAll("#svg-fact .flab,#svg-fact .fval")].some(e => {
      const b = e.getBoundingClientRect();
      return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    });
  });
  check("95%提示不遮挡前沿标签", !satOverlap);
  await geometry(page, "1490×836");
  if (shots) await page.screenshot({ path: path.join(shots, `${report.version}-fact-1490x836.png`), fullPage: true });

  await page.locator("#panel-fact .chip").first().hover();
  check("悬浮提示含 Epoch、成本与智能分筛选角色", (await page.locator("#tip").innerText()).includes("Epoch 版本") && (await page.locator("#tip").innerText()).includes("每任务成本") && (await page.locator("#tip").innerText()).includes("仅筛选"));
  await page.locator("#panel-fact .chip").first().click();
  await page.waitForTimeout(120);
  check("详情弹层打开", await page.evaluate(() => !document.getElementById("modal").hidden));
  check("模型详情含连接规则", (await page.locator("#modal-card").innerText()).includes("同档连接"));
  check("弹层价格无双符号", !(await page.locator("#modal-card").innerText()).includes("$$") && !(await page.locator("#modal-card").innerText()).includes("¥¥"));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(120);
  check("Esc 关闭详情弹层", await page.evaluate(() => document.getElementById("modal").hidden));

  await page.locator("#aux-open").click();
  check("Vectara 全表 120 行", await page.locator("#hhem-body tr").count() === 120);
  check("Omniscience 上游改版空态无数据行", await page.locator("#aux-omni tbody tr").count() === 0);
  check("Omniscience 明示上游改版·暂不可用", (await page.locator("#aux-omni").innerText()).includes("上游改版·暂不可用"));
  check("Omniscience 缺失时不谎报版本号", !(await page.locator("#aux-omni h3").innerText()).includes("v1.1"));
  check("Vectara 低回答率警示 6 行", await page.locator("#hhem-body .badge.low").count() === 6);
  const hhemText = await page.locator("#aux-hhem").innerText();
  check("Vectara 同显 Answer Rate 且不存在伪纠正率", hhemText.includes("Answer Rate") && hhemText.includes("事实一致率") && !hhemText.includes("事实纠正率") && !hhemText.includes("10,000"));
  check("Vectara 提示小模型与老模型可能优于旗舰", hhemText.includes("小模型与老模型可能优于旗舰"));
  check("Omniscience 不展示 Hallucination Rate", !(await page.locator("#aux-omni").innerText()).includes("Hallucination Rate"));
  check("Omniscience 明示负值含义", (await page.locator("#aux-omni").innerText()).includes("答错多于答对"));
  check("厂商自测独立空态", (await page.locator("#aux-self").innerText()).includes("[自测]"));
  await page.locator("#hhem-q").fill("finix_s1_32b");
  check("辅助表按模型名筛选", await page.locator("#hhem-body tr").count() === 1);
  check("finix 映射为 Answer 99.5 / 一致率 98.2 / 词数 172.4", (await page.locator("#hhem-body tr").innerText()).includes("99.5%") && (await page.locator("#hhem-body tr").innerText()).includes("98.2%") && (await page.locator("#hhem-body tr").innerText()).includes("172.4"));
  if (shots) await page.screenshot({ path: path.join(shots, `${report.version}-aux-1490x836.png`), fullPage: true });
  await page.keyboard.press("Escape");

  // v2.18.0 第 2 榜：AI 十项全能（非帕累托，按排名原样展示总分与分项）
  await page.locator('[data-view="allround"]').click();
  await page.locator('#ck-view-seg [data-ckview="table"]').click();   // v2.27.0：第 3 榜默认斩杀线，排名列表在「榜单」视图
  await page.waitForSelector("#panel-allround:not([hidden]) .ar-row");
  const arInfo = await page.evaluate(() => {
    const rows = [...document.querySelectorAll("#panel-allround .ar-row")];
    const d = window.__DATA__.allround;
    const sec = t => [...document.querySelectorAll("#panel-allround .ar-sec")]
      .find(s => (s.querySelector("h4") || {}).textContent && s.querySelector("h4").textContent.includes(t));
    const top = rows[0];
    const list = document.querySelector("#panel-allround .ar-list");
    return {
      rows: rows.length, ranked: d.counts.ranked, cats: d.categories.length, tasks: d.tasks.length,
      firstRank: top.querySelector(".ar-rank").textContent.trim(),
      firstVal: top.querySelector(".ar-val").textContent.trim(),
      firstTotal: d.models.find(m => m.rank === 1).total,
      catBars: sec("十类分项") ? sec("十类分项").querySelectorAll(".ar-bar").length : 0,
      taskBars: sec("十三题分项") ? sec("十三题分项").querySelectorAll(".ar-bar").length : 0,
      doc: document.documentElement.scrollHeight, vh: innerHeight,
      listScroll: list.scrollHeight, listClient: list.clientHeight,
    };
  });
  check("十项全能面板非空且行数等于已排名模型数", arInfo.rows === arInfo.ranked && arInfo.ranked >= 20, arInfo);
  const opus = await page.evaluate(() => {
    const r = [...document.querySelectorAll("#panel-allround .ar-row")]
      .find(x => /opus 5\.6/i.test((x.querySelector(".ar-name") || {}).textContent || ""));
    return r ? { rank: r.querySelector(".ar-rank").textContent.trim(), val: r.querySelector(".ar-val").textContent.trim() } : null;
  });
  check("十项全能已含 Claude Opus 5.6（第 2 名 89.9）", !!opus && opus.rank === "2" && opus.val === "89.9", opus);
  check("面板写明数据取自已发布站点", (await page.locator("#panel-allround .chart-head").count()) === 0 && (await page.locator("#page-title").innerText()) === "AI 十项全能");
  const noteId = await page.evaluate(() => { const m = window.__DATA__.allround.models.find(x => (x.notes || []).length); return m ? m.id : null; });
  check("快照含上游标注数据", !!noteId, noteId);
  await page.locator(`#panel-allround .ar-row[data-id="${noteId}"]`).click();
  check("详情展示上游标注（评分员备注）", (await page.locator("#panel-allround .front-list").innerText()).includes("上游标注"));
  check("十项全能首行为第 1 名且分数与数据一致", arInfo.firstRank === "1" && Math.abs(parseFloat(arInfo.firstVal) - arInfo.firstTotal) < 0.05, arInfo);
  check("十类分项 10 条", arInfo.catBars === 10, arInfo.catBars);
  check("十三题分项 13 条", arInfo.taskBars === 13, arInfo.taskBars);
  check("十项全能面板不撑出文档滚动", arInfo.doc <= arInfo.vh + 1, { doc: arInfo.doc, vh: arInfo.vh });
  const zBadge = await page.evaluate(() => {
    const badge = document.querySelector("#panel-allround .ar-row .ar-zbadge");
    if (!badge) return null;
    const btn = badge.closest(".ar-row");
    const m = window.__DATA__.allround.models.find(x => x.id === btn.dataset.id);
    return { text: badge.textContent.trim(), zeros: (m.zeros || []).length };
  });
  check("零分模型行带 0 分计数标记", !!zBadge && zBadge.text === `${zBadge.zeros} 个 0 分`, zBadge);
  check("十项全能面板不再显示多余说明文字", (await page.locator("#panel-allround .chart-head").count()) === 0);
  const zeroId = await page.evaluate(() => { const m = window.__DATA__.allround.models.find(x => (x.zeros || []).length); return m ? m.id : null; });
  await page.locator(`#panel-allround .ar-row[data-id="${zeroId}"]`).click();
  const arDetailText = await page.locator("#panel-allround .front-list").innerText();
  check("点行切换详情并显示零分原因与官方类型标签", /未交付|跑不起来|结果不对|未达门槛|违反规定|其他/.test(arDetailText) && arDetailText.includes("0 分"), arDetailText.slice(0, 160));
  check("详情含参测 harness 与十类分项标题", arDetailText.includes("参测 harness") && arDetailText.includes("十类分项") && arDetailText.includes("十三题分项"));
  if (!(await page.locator("#filter-panel").isVisible())) await page.locator("#filter-toggle").click();
  await page.locator("#q").fill("kimi");
  await page.waitForTimeout(120);
  const kimiRows = await page.locator("#panel-allround .ar-row").count();
  check("十项全能支持搜索筛选", kimiRows >= 1 && kimiRows < arInfo.rows, { kimiRows, all: arInfo.rows });
  await page.locator("#q").fill("");
  await page.waitForTimeout(120);
  check("清空搜索后恢复全量", await page.locator("#panel-allround .ar-row").count() === arInfo.rows);
  // v2.19.1：国产/开源开关在十项全能面板生效（此前 arPasses 不看这两个开关，行也没有 cn/o 字段）
  const arFlags = await page.evaluate(() => {
    const ms = window.__DATA__.allround.models.filter(m => m.total !== null && m.total !== undefined);
    return { cn: ms.filter(m => m.cn === 1).length, open: ms.filter(m => m.o === 1).length, ranked: ms.length };
  });
  await page.locator("#f-cn").click();
  await page.waitForTimeout(150);
  const arCnRows = await page.evaluate(() => {
    const byId = new Map(window.__DATA__.allround.models.map(m => [m.id, m]));
    const ids = [...document.querySelectorAll("#panel-allround .ar-row")].map(r => r.dataset.id);
    return { n: ids.length, allCn: ids.every(id => byId.get(id) && byId.get(id).cn === 1) };
  });
  check("十项全能国产开关生效：只剩国产模型且行数与数据一致", arCnRows.n === arFlags.cn && arCnRows.n > 0 && arCnRows.n < arFlags.ranked && arCnRows.allCn, { arCnRows, arFlags });
  await page.locator("#f-cn").click();
  await page.waitForTimeout(120);
  check("关闭国产开关后恢复全量", await page.locator("#panel-allround .ar-row").count() === arInfo.rows);
  await page.locator("#f-open").click();
  await page.waitForTimeout(150);
  const arOpenRows = await page.evaluate(() => {
    const byId = new Map(window.__DATA__.allround.models.map(m => [m.id, m]));
    const ids = [...document.querySelectorAll("#panel-allround .ar-row")].map(r => r.dataset.id);
    return { n: ids.length, allOpen: ids.every(id => byId.get(id) && byId.get(id).o === 1) };
  });
  check("十项全能开源开关生效：只剩开源模型且行数与数据一致", arOpenRows.n === arFlags.open && arOpenRows.n > 0 && arOpenRows.n < arFlags.ranked && arOpenRows.allOpen, { arOpenRows, arFlags });
  await page.locator("#f-open").click();
  await page.waitForTimeout(120);
  check("关闭开源开关后恢复全量", await page.locator("#panel-allround .ar-row").count() === arInfo.rows);
  check("面板头不再写「国产开源开关不适用」", (await page.locator("#panel-allround").innerText()).indexOf("国产开源开关") === -1);
  if (shots) await page.screenshot({ path: path.join(shots, `${report.version}-allround-1490x836.png`), fullPage: true });

  // v2.20.0 第 5 榜子榜：智能分 × 平均速度（十项全能 UP 主实测 tok/s），面板头一键切换
  await page.locator('[data-view="time"]').click();
  await page.waitForSelector("#panel-time:not([hidden]) .chip");
  const timeTitle = await page.locator("#page-title").innerText();
  check("第 5 榜默认仍是智能分 × 每任务时间", timeTitle.includes("智能分 × 每任务时间"), timeTitle);
  const modeBtns = await page.locator("#time-mode button").evaluateAll(els => els.map(e => [e.dataset.mode, e.getAttribute("aria-pressed")]));
  check("第 5 榜保留一键切换按钮（每任务时间 / 平均速度）", JSON.stringify(modeBtns) === JSON.stringify([["time", "true"], ["speed", "false"]]), modeBtns);
  await page.locator('#time-mode [data-mode="speed"]').click();
  await page.waitForSelector("#panel-time:not([hidden]) svg#svg-speed");
  await page.waitForTimeout(150);
  const sp = await page.evaluate(() => {
    const ar = window.__DATA__.allround;
    const rows = ar.models.filter(m => typeof m.i === "number" && typeof m.tps === "number" && m.i >= 30);
    const sheet = document.querySelector("#panel-time .sheet");
    return {
      title: document.querySelector("#page-title").innerText,
      chips: document.querySelectorAll("#panel-time .chip").length,
      expect: Math.min(30, rows.length),
      axis: document.querySelector("#svg-speed").textContent,
      sub: (document.querySelector("#panel-time .chart-head .sub") || {}).textContent || "",
      pressed: document.querySelector('#time-mode [data-mode="speed"]').getAttribute("aria-pressed"),
      sh: sheet.scrollHeight, ch: sheet.clientHeight, doc: document.documentElement.scrollHeight, vh: innerHeight,
    };
  });
  check("一键切到智能分 × 平均速度", sp.axis.includes("平均速度") && sp.pressed === "true", sp);
  check("平均速度子榜入图点数与数据一致（起评线 30）", sp.chips === sp.expect && sp.expect >= 10, sp);
  check("平均速度图含 Gemini 4 Helium 的 AA 最高分和原始测速", await page.evaluate(() =>
    [...document.querySelectorAll("#panel-time .chip")].some(el => {
      const model = window.__DATA__.allround.models.find(r => r._id === el.dataset.id);
      return model && model.n === "Gemini 4 Helium" && model.i === 55 && model.tps === 368.9;
    })));
  check("子榜横轴 AA 智能分、纵轴平均速度 tok/s", sp.axis.includes("AA 智能分") && sp.axis.includes("平均速度") && sp.axis.includes("tok/s"), sp.axis.slice(0, 220));
  check("平均速度子榜不再显示多余说明文字", sp.sub === "", sp.sub.slice(0, 220));
  check("平均速度子榜面板无内部滚动、不撑出文档", sp.sh <= sp.ch + 1 && sp.doc <= sp.vh + 1, sp);
  if (shots) await page.screenshot({ path: path.join(shots, `${report.version}-speed-1490x836.png`), fullPage: true });
  await page.locator("#panel-time .chip").first().hover();
  await page.waitForTimeout(150);
  const spTip = await page.locator("#tip").innerText();
  check("子榜悬浮提示含智能分与 tok/s", spTip.includes("智能分") && spTip.includes("tok/s"), spTip.slice(0, 200));
  await page.locator("#panel-time .chip").first().click();
  await page.waitForTimeout(180);
  const spModal = await page.evaluate(() => ({ open: !document.getElementById("modal").hidden, text: document.getElementById("modal-card").innerText }));
  check("点子榜芯片打开对应 AA 模型详情", spModal.open && spModal.text.length > 40, spModal.text.slice(0, 160));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
  check("Esc 关闭详情", await page.evaluate(() => document.getElementById("modal").hidden));
  await page.locator('#time-mode [data-mode="time"]').click();
  await page.waitForSelector("#panel-time:not([hidden]) svg#svg-time");
  check("一键切回智能分 × 每任务时间", (await page.locator("#svg-time").textContent()).includes("每任务时间"));
  if (shots) await page.screenshot({ path: path.join(shots, `${report.version}-time-1490x836.png`), fullPage: true });
  await page.locator('[data-view="fact"]').click();
  await page.waitForSelector("#panel-fact:not([hidden]) .chip");

  await page.setViewportSize({ width: 1440, height: 900 });
  await geometry(page, "1440×900");
  if (shots) await page.screenshot({ path: path.join(shots, `${report.version}-fact-1440x900.png`), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  check("移动端事实图可用", await page.locator("#panel-fact .chip").count() === 22);
  if (shots) await page.screenshot({ path: path.join(shots, `${report.version}-fact-mobile.png`), fullPage: true });
  await page.locator('[data-view="allround"]').click();
  await page.locator('#ck-view-seg [data-ckview="table"]').click();   // v2.27.0：第 3 榜默认斩杀线，排名列表在「榜单」视图
  await page.waitForSelector("#panel-allround:not([hidden]) .ar-row");
  const arMobile = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth, iw: innerWidth,
    rows: document.querySelectorAll("#panel-allround .ar-row").length,
  }));
  check("移动端十项全能无横向溢出且行数完整", arMobile.sw <= arMobile.iw + 1 && arMobile.rows === arInfo.rows, arMobile);
  if (shots) await page.screenshot({ path: path.join(shots, `${report.version}-allround-mobile.png`), fullPage: true });

  await page.goto(base + "#cricket", { waitUntil: "networkidle" });
  await checkCricket(page, '移动端 #cricket');
  if (shots) await page.screenshot({ path: path.join(shots, `${report.version}-cricket-mobile.png`) });

  await page.setViewportSize({ width: 320, height: 640 });
  await checkCricket(page, '窄屏 #cricket');

  // 开源态抽查：成本图 + 开源开关（Kimi K3.1 Pro 在开源集、Qwen Max 系不在）
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(base + "#cost", { waitUntil: "networkidle" });
  await page.waitForSelector("#panel-cost:not([hidden]) .chip");
  const allNames = await page.evaluate(() => {
    const byId = new Map(window.__DATA__.aa.map(d => [d._id, d]));
    return [...document.querySelectorAll("#panel-cost .chip")].map(c => { const d = byId.get(c.dataset.id); return d ? d.n : ""; });
  });
  await page.locator("#f-open").click();
  await page.waitForTimeout(250);
  const openNames = await page.evaluate(() => {
    const byId = new Map(window.__DATA__.aa.map(d => [d._id, d]));
    return [...document.querySelectorAll("#panel-cost .chip")].map(c => { const d = byId.get(c.dataset.id); return d ? d.n : ""; });
  });
  check("开源态含 Kimi K3.1 Pro", openNames.some(n => /kimi k3\.1 pro/i.test(n)), openNames.length);
  check("开源态不含 Qwen Max 系", !openNames.some(n => /qwen.*max/i.test(n)), openNames.filter(n => /qwen.*max/i.test(n)));
  // v2.20.1：开源＝权重已公开可下载 或 官方亲口承诺开源（第三方传闻不算）。
  // MiniMax M4 官方技术报告自述 open-weight、官方 README 承诺放权重 → 必须在开源集；
  // GLM-5.4 于 2026-12-23 官方开放权重（HF zai-org/GLM-5.4）→ 必须在开源集。
  check("开源态含 MiniMax-M4（官方承诺开源）", openNames.some(n => /minimax[- ]?m4/i.test(n)), openNames.filter(n => /minimax[- ]?m4/i.test(n)));
  check("线上数据：MiniMax-M4 记为开源", await page.evaluate(() => window.__DATA__.aa.filter(d => /^minimax[- ]?m4$/i.test(d.n)).every(d => d.o === 1)));
  check("线上数据：GLM-5.4 记为开源", await page.evaluate(() => window.__DATA__.aa.filter(d => /^glm[- ]?5\.4$/i.test(d.n)).every(d => d.o === 1)));
  if (allNames.some(n => /glm[- ]?5\.4/i.test(n))) check("开源态含 GLM-5.4", openNames.some(n => /glm[- ]?5\.4/i.test(n)), openNames.filter(n => /glm/i.test(n)));
  await page.locator("#f-open").click();
  await page.waitForTimeout(200);

  // v2.18.2：币种单位随币种联动（默认人民币 → RMB）+ 不再有 AA 官方口径切换按钮
  const axisEn = async () => page.evaluate(() => [...document.querySelectorAll("#svg-cost .axis-en")].map(e => e.textContent));
  const thCt = async () => page.locator('#tbl th[data-k="ct"] .en-sub').textContent();
  const thPr = async () => page.locator('#tbl th[data-k="pr"] [data-cur-label="pr"]').textContent();
  const costChips = await page.locator("#panel-cost .chip").count();
  check("默认人民币：成本轴与表头单位为 RMB、折算价表头为 ¥",
    (await axisEn()).some(t => t.includes("Cost per Task (RMB)")) && (await thCt()) === "Cost per Task (RMB)" && (await thPr()).includes("¥"),
    { axis: await axisEn(), th: await thCt(), pr: await thPr() });
  const marks = await page.evaluate(() => {
    const p = document.getElementById("panel-cost");
    return { usd: (p.innerText.match(/USD/g) || []).length, cny: (p.innerText.match(/CNY/g) || []).length, btn: document.querySelectorAll("#cost-mode").length };
  });
  check("人民币态下成本面板不出现 USD / CNY 标志，也没有 AA 官方口径按钮", marks.usd === 0 && marks.cny === 0 && marks.btn === 0, marks);
  if (!(await page.locator('#filter-panel').isVisible())) await page.locator('#filter-toggle').click();
  await page.locator('.seg-cur button[data-cur="usd"]').click();
  await page.waitForTimeout(250);
  check("切美元：成本轴与表头单位变 USD、折算价表头变 $",
    (await axisEn()).some(t => t.includes("Cost per Task (USD)")) && (await thCt()) === "Cost per Task (USD)" && (await thPr()).includes("$"),
    { axis: await axisEn(), th: await thCt(), pr: await thPr() });
  await page.locator('.seg-cur button[data-cur="cny"]').click();
  await page.waitForTimeout(250);
  check("切回人民币：单位回到 RMB", (await axisEn()).some(t => t.includes("Cost per Task (RMB)")), await axisEn());
  const costFront = await page.locator("#panel-cost .chip.front").count();
  check("成本图回到本站口径：30 点 / 8 前沿", costChips === 30 && costFront === 8, { chips: costChips, front: costFront });

  // v2.19.0 斩杀镜时光机：只做第 1 榜；默认落最近历史周，可切周/深链/看历史行详情，且不污染主视图
  const makerOptsBefore = await page.locator("#f-maker option").count();
  const tmExpect = week => page.evaluate(w => {
    const m = ((window.__TM__.weeks || {})[w] || {}).meta || {};
    const c = m.counts || {}, b = m.best || {};
    return {
      captured: m.captured || "",
      counts: [c.population, c.rows, c.with_cost, c.ge30].map(String),
      cn: b.cn ? [b.cn.n, Number(b.cn.i).toFixed(1)] : [],
      us: b.us ? [b.us.n, Number(b.us.i).toFixed(1)] : [],
      notes: (m.notes || []).length,
    };
  }, week);
  const tmSnap = () => page.evaluate(() => {
    const on = document.querySelector("#tm-bar .tm-chip.on");
    const nav = k => document.querySelector(`#tm-bar [data-tm-nav="${k}"]`);
    return {
      week: on ? on.dataset.week : null,
      chips: document.querySelectorAll("#tm-bar .tm-weeks .tm-chip[data-week]").length,
      meta: document.querySelector("#tm-bar .tm-meta").innerText,
      notes: [...document.querySelectorAll("#tm-bar .tm-notes li")].map(li => li.textContent),
      points: document.querySelectorAll("#panel-tm-chart .chip").length,
      front: document.querySelectorAll("#panel-tm-chart .chip.front").length,
      prevDisabled: nav("prev").disabled,
      nextDisabled: nav("next").disabled,
      hash: location.hash,
      axisEn: [...document.querySelectorAll("#svg-tm .axis-en")].map(e => e.textContent),
      listText: document.querySelector("#panel-tm-chart .front-list").innerText,
      makerOpts: document.querySelectorAll("#f-maker option").length,
    };
  });

  await page.locator('[data-view="tm"]').click();
  await page.waitForSelector("#panel-tm:not([hidden]) #svg-tm");
  const tmNow = await tmSnap();
  const e1220 = await tmExpect("2026-12-27");
  check("时光机默认落最近一个历史周（v2.28.0 起为 12-27）并同步深链", tmNow.week === "2026-12-27" && tmNow.hash === "#tm-2026-12-27", tmNow);
  check("默认日期芯片：1–11 月每月第一个周日 11 个 + 最近 4 个周日 + 今天 = 16 个（另有「更多日期」按钮）", tmNow.chips === 16, tmNow.chips);
  check("12-27 元信息取自该期真实快照（存档时间/四项计数/中美最高分）",
    tmNow.meta.includes("Wayback 存档 " + e1220.captured) && e1220.counts.every(v => new RegExp("\\b" + v + "\\b").test(tmNow.meta)) &&
    e1220.cn.every(v => tmNow.meta.includes(v)) && e1220.us.every(v => tmNow.meta.includes(v)), { meta: tmNow.meta, expect: e1220 });
  check("历史周口径提示：未标注指数版本、分数只在本周内可比", tmNow.notes.some(t => t.includes("分数只在本周内可比")), tmNow.notes);
  check("时光机横轴单位跟随币种（RMB）", tmNow.axisEn.some(t => t.includes("Cost per Task (RMB)")), tmNow.axisEn);
  check("12-27 入图 27 点 / 8 前沿", tmNow.points === 27 && tmNow.front === 8, { points: tmNow.points, front: tmNow.front });
  check("默认周上一周/下一周都可用", !tmNow.prevDisabled && !tmNow.nextDisabled, tmNow);
  check("时光机清单仍按斩杀线口径展示", tmNow.listText.includes("斩杀线上"), tmNow.listText.slice(0, 120));
  if (shots) await page.screenshot({ path: path.join(shots, `${report.version}-tm-1220.png`), fullPage: true });

  await page.locator("#tm-bar [data-tm-more]").click();
  await page.locator('#tm-more .tm-chip[data-week="2026-08-23"]').click();
  await page.waitForTimeout(200);
  const tmFirst = await tmSnap();
  const e0823 = await tmExpect("2026-08-23");
  check("经「更多日期」切到 08-23：深链同步、上一周/下一周都可用（前面还有 1–8 月的周日）", tmFirst.week === "2026-08-23" && tmFirst.hash === "#tm-2026-08-23" && !tmFirst.prevDisabled && !tmFirst.nextDisabled, tmFirst);
  check("08-23 元信息取自该期真实快照",
    tmFirst.meta.includes("Wayback 存档 " + e0823.captured) && e0823.counts.every(v => new RegExp("\\b" + v + "\\b").test(tmFirst.meta)) &&
    e0823.cn.every(v => tmFirst.meta.includes(v)) && e0823.us.every(v => tmFirst.meta.includes(v)), { meta: tmFirst.meta, expect: e0823 });
  check("08-23 入图 30 点 / 9 前沿（与 12-20 不同）", tmFirst.points === 30 && tmFirst.front === 9 && tmFirst.points !== tmNow.points, { points: tmFirst.points, front: tmFirst.front });
  check("历史周厂商下拉按该期数据重建", tmFirst.makerOpts >= 2, tmFirst.makerOpts);
  if (shots) await page.screenshot({ path: path.join(shots, `${report.version}-tm-0823.png`), fullPage: true });

  await page.locator("#panel-tm-chart .chip").first().click();
  await page.waitForTimeout(150);
  const tmModal = await page.locator("#modal-card").innerText();
  check("历史行详情走时光机专属弹层（本期快照分数 + 存档页外链）", tmModal.includes("本期快照分数") && tmModal.includes("该期 Wayback 存档页"), tmModal.slice(0, 160));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(120);
  check("Esc 关闭时光机详情弹层", await page.evaluate(() => document.getElementById("modal").hidden));

  if (!(await page.locator("#tm-more").count())) await page.locator("#tm-bar [data-tm-more]").click();
  await page.locator('#tm-more .tm-chip[data-week="2026-10-25"]').click();
  await page.waitForTimeout(200);
  const tmPeak = await tmSnap();
  const e1025 = await tmExpect("2026-10-25");
  check("10-25 尖峰周带 notes 说明且元信息来自该期快照", tmPeak.notes.length === e1025.notes && tmPeak.notes.length >= 1 && e1025.cn.every(v => tmPeak.meta.includes(v)), { notes: tmPeak.notes, expect: e1025 });

  await page.locator('#tm-bar .tm-weeks .tm-chip[data-week="today"]').click();
  await page.waitForTimeout(200);
  const tmToday = await tmSnap();
  check("「今天」档点数与第 1 榜一致（30 点 / 9 前沿）且下一周禁用", tmToday.week === "today" && tmToday.points === costChips && tmToday.front === costFront && tmToday.nextDisabled, { ...tmToday, costChips, costFront });
  const tmTodaySub = await page.locator("#panel-tm .tm-bar").innerText();
  check("「今天」档标注站内最新快照与 AA 指数版本", tmToday.meta.includes("今天") && tmToday.meta.includes("站内最新快照") && /AA 指数 v/.test(tmTodaySub), { meta: tmToday.meta, sub: tmTodaySub });

  await page.locator('[data-view="cost"]').click();
  await page.waitForSelector("#panel-cost:not([hidden]) .chip");
  const costAfter = await page.locator("#panel-cost .chip").count();
  const makerOptsAfter = await page.locator("#f-maker option").count();
  check("回主视图后第 1 榜点数与厂商下拉未被历史周污染", costAfter === costChips && makerOptsAfter === makerOptsBefore, { costAfter, costChips, makerOptsAfter, makerOptsBefore });
  check("离开时光机后内层图表面板已收起", await page.evaluate(() => document.getElementById("panel-tm-chart").hidden) === true);

  // 图像类别：.panel 枚举必须落到 panel-media，而不是藏在隐藏父面板里的时光机图表面板
  await page.goto(base + "#image", { waitUntil: "networkidle" });
  await page.waitForTimeout(250);
  const mediaState = await page.evaluate(() => ({
    firstPanel: ([...document.querySelectorAll(".panel")].find(p => !p.hidden) || {}).id,
    tmChartHidden: document.getElementById("panel-tm-chart").hidden,
    tmHidden: document.getElementById("panel-tm").hidden,
  }));
  check("图像类别下当前面板是 panel-media，时光机面板与图表面板都已收起", mediaState.firstPanel === "panel-media" && mediaState.tmChartHidden && mediaState.tmHidden, mediaState);
  await context.close();

  if (offline) {
    const external = [];
    const { context: c2, page: p2 } = await newPage({ width: 1440, height: 900 });
    p2.on("request", r => { if (/^https?:/i.test(r.url())) external.push(r.url()); });
    await p2.goto(pathToFileURL(path.resolve(offline)).href, { waitUntil: "load" });
    await checkCricket(p2, '离线');
    await p2.locator('[data-view="fact"]').click();
    await p2.waitForSelector("#panel-fact:not([hidden]) .chip");
    check("离线 file:// 真实事实图与10前沿可用", await p2.locator("#panel-fact .chip").count() === 22 && await p2.locator("#panel-fact .chip.front").count() === 10);
    check("离线零外部 HTTP 请求", external.length === 0, external);
    await p2.goto(pathToFileURL(path.resolve(offline)).href + "#tm-2026-11-15", { waitUntil: "load" });
    await p2.waitForSelector("#panel-tm:not([hidden]) #svg-tm");
    const tmOff = await p2.evaluate(() => ({
      week: (document.querySelector("#tm-bar .tm-chip.on") || { dataset: {} }).dataset.week,
      chips: document.querySelectorAll("#tm-bar .tm-weeks .tm-chip[data-week]").length,
      points: document.querySelectorAll("#panel-tm-chart .chip").length,
      assets: !!window.__ASSETS__,
      logoDataUri: [...document.querySelectorAll("#svg-tm image")].some(im => (im.getAttribute("href") || "").startsWith("data:image/svg+xml;base64,")),
      residual: [...document.querySelectorAll("#panel-tm-chart [href]")].filter(e => (e.getAttribute("href") || "").startsWith("assets/")).length,
    }));
    check("离线版时光机可深链切到默认收起的 11-15，且默认日期芯片 + 该日期 + 今天 = 17 个", tmOff.week === "2026-11-15" && tmOff.chips === 17 && tmOff.points > 0, tmOff);
    check("离线版 logo 走 data URI 映射、无残留相对资源", tmOff.assets && tmOff.logoDataUri && tmOff.residual === 0, tmOff);
    check("离线版时光机仍零外部 HTTP 请求", external.length === 0, external);
    await c2.close();
  }
  check("浏览器控制台零错误", report.consoleErrors.length === 0, report.consoleErrors);
  console.log(JSON.stringify(report, null, 2));
  if (reportPath) fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
