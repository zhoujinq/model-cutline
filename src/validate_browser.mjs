// v2.17.0 真实数据浏览器验收。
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
const report = { version: "v2.17.0", desktop: [], checks: [], consoleErrors: [] };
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
  check(`${label} 默认筛选后20个事实点`, m.chips === 20, m.chips);
  check(`${label} 成本准确率为10个前沿配置`, m.frontier === 10, m.frontier);
  check(`${label} 95% 饱和线为唯一水平线`, m.satLines === 1 && m.satHorizontal, { lines: m.satLines, horizontal: m.satHorizontal });
  report.desktop.push({ label, ...m });
  return m;
}

try {
  const { context, page } = await newPage({ width: 1490, height: 836 });
  await page.goto(base + "#fact", { waitUntil: "networkidle" });
  check("版本与快照为本周真实数据", await page.evaluate(() => window.__DATA__.meta.version === "v2.17.0" && window.__DATA__.meta.stamp === "20261222T085031Z"));
  check("网页标题按版本+快照日期命名", (await page.title()) === "模型斩杀线v2.17.0-20261222", await page.title());
  const tabOrder = await page.locator(".vtab").evaluateAll(els => els.map(el => el.dataset.view));
  check("事实准确率位于时间之后并排第四", JSON.stringify(tabOrder) === JSON.stringify(["cost", "price", "time", "fact", "ttft", "ttfat", "table", "method"]), tabOrder);
  check("主图名称不包装成幻觉排名", await page.locator('[data-view="fact"]').innerText() === "事实准确率 × 每任务成本");
  check("主图标题正确", (await page.locator("#panel-fact h2").innerText()).includes("事实准确率 × 每任务成本"));
  check("接近 95% 明示区分度下降", (await page.locator("#panel-fact .chart-head .sub").innerText()).includes("区分度下降"));
  const factSvg = await page.locator("#svg-fact").textContent();
  check("成本横轴、准确率纵轴、智能分不作坐标", factSvg.includes("每任务成本（人民币 · 对数刻度）") && factSvg.includes("Cost per Task (USD)") && factSvg.includes("事实准确率（%）") && factSvg.includes("越左上越好") && !factSvg.includes("AA 智能分"));
  const satOverlap = await page.evaluate(() => {
    const a = document.querySelector("#svg-fact .sat-label").getBoundingClientRect();
    return [...document.querySelectorAll("#svg-fact .flab,#svg-fact .fval")].some(e => {
      const b = e.getBoundingClientRect();
      return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    });
  });
  check("95%提示不遮挡前沿标签", !satOverlap);
  await geometry(page, "1490×836");
  if (shots) await page.screenshot({ path: path.join(shots, "v2.17.0-fact-1490x836.png"), fullPage: true });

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
  if (shots) await page.screenshot({ path: path.join(shots, "v2.17.0-aux-1490x836.png"), fullPage: true });
  await page.keyboard.press("Escape");

  await page.setViewportSize({ width: 1440, height: 900 });
  await geometry(page, "1440×900");
  if (shots) await page.screenshot({ path: path.join(shots, "v2.17.0-fact-1440x900.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  check("移动端事实图可用", await page.locator("#panel-fact .chip").count() === 20);
  if (shots) await page.screenshot({ path: path.join(shots, "v2.17.0-fact-mobile.png"), fullPage: true });

  // 开源态抽查：成本图 + 开源开关（Kimi K3.1 Pro 在开源集、Qwen Max 系不在）
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(base + "#cost", { waitUntil: "networkidle" });
  await page.waitForSelector("#panel-cost:not([hidden]) .chip");
  await page.locator("#f-open").click();
  await page.waitForTimeout(250);
  const openNames = await page.evaluate(() => {
    const byId = new Map(window.__DATA__.aa.map(d => [d._id, d]));
    return [...document.querySelectorAll("#panel-cost .chip")].map(c => { const d = byId.get(c.dataset.id); return d ? d.n : ""; });
  });
  check("开源态含 Kimi K3.1 Pro", openNames.some(n => /kimi k3\.1 pro/i.test(n)), openNames.length);
  check("开源态不含 Qwen Max 系", !openNames.some(n => /qwen.*max/i.test(n)), openNames.filter(n => /qwen.*max/i.test(n)));
  await page.locator("#f-open").click();
  await context.close();

  if (offline) {
    const external = [];
    const { context: c2, page: p2 } = await newPage({ width: 1440, height: 900 });
    p2.on("request", r => { if (/^https?:/i.test(r.url())) external.push(r.url()); });
    await p2.goto(pathToFileURL(path.resolve(offline)).href + "#fact", { waitUntil: "load" });
    await p2.waitForSelector("#panel-fact:not([hidden]) .chip");
    check("离线 file:// 真实事实图与10前沿可用", await p2.locator("#panel-fact .chip").count() === 20 && await p2.locator("#panel-fact .chip.front").count() === 10);
    check("离线零外部 HTTP 请求", external.length === 0, external);
    await c2.close();
  }
  check("浏览器控制台零错误", report.consoleErrors.length === 0, report.consoleErrors);
  console.log(JSON.stringify(report, null, 2));
  if (reportPath) fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
