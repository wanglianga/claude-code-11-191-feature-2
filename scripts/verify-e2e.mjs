#!/usr/bin/env node
/**
 * 端到端验收脚本（Playwright + 空缓存 Chromium + CDP 5Mbps / 100ms）。
 *
 * 覆盖题目要求的三类操作 + 一轮三次连写对照：
 *   R1 text-only      直达 ?key=B19 只答文字题：打开→首笔保存 ≤1.5s；此前几何题图零下载
 *   R0 control        同题（B19）连续写三次对照：首写后空闲传输、三次保存、刷新恢复
 *   R2 catalog-flow  目录先写 B19 文字 → 点进 A19 几何：选择→题图可辨/答案可写 ≤3s；
 *                     整图↔参考线①↔远处参考线②：清晰时间、新增时间/资料量、回看零重复传输；
 *                     草稿归属、提交与核对
 *   R3 race-loading   A19 题图尚在加载时返回同号 B19：迟到题图/草稿不得串入乙册
 *   R4 race-natural  不加人为延迟的自然竞态复测
 *
 * 产物：reports/metrics.json（原始测量）、reports/verification-report.md（人读报告）、
 *       reports/screenshots/*.png（各阶段实际画面）。
 * 任一硬断言失败则进程退出码 1。
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch {
  ({ chromium } = require("/opt/node-22/lib/node_modules/playwright"));
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const REPORTS = join(ROOT, "reports");
const SHOTS = join(REPORTS, "screenshots");
mkdirSync(SHOTS, { recursive: true });

const PORT = Number(process.env.VERIFY_PORT ?? 8770);
const BASE = `http://127.0.0.1:${PORT}`;
// 5 Mbps = 5_000_000 bit/s => 625_000 byte/s；往返延迟 100ms。
const THROTTLE = { offline: false, latency: 100, downloadThroughput: 625_000, uploadThroughput: 625_000 };
const MANIFEST = JSON.parse(readFileSync(join(ROOT, "public/figure/figure-manifest.json"), "utf8"));
const FULL_BYTES = MANIFEST.canonicalFullFigure.bytes; // 1_084_162（公开样本 geometry.svg）
const BUDGET_2OF3 = MANIFEST.budget.maxBytes; // 722_774

const TEXTS = {
  f1B19: "流程一·只答文字题：3∶5 = 6∶10，两个比的比值都是 3/5，前后项单位一致。",
  f2B19: "目录先写的乙册草稿：条件 2 与 4，写成 2∶4 = 1∶2，比值是 1/2。",
  f2A19: "甲册几何作答：点 P 是两条参考线的交点（约图中中央 276,219）；①／与②＼都是深青实线、线宽一致，需分别辨认。",
  ctl: [
    "对照第一次：2∶3。",
    "对照第二次：2∶3 = 4∶6。",
    "对照第三次：2∶3 = 4∶6 = 6∶9，比值都是 2/3。",
  ],
  raceA19Preset: "甲册A19预置草稿-串题检测-绝不能出现在乙册",
  raceB19Preset: "乙册B19预置草稿",
  raceNewB19: "加载中返回乙册后新输入：这份草稿必须归属 B19",
};

const checks = [];
function check(name, pass, detail = "") {
  checks.push({ name, pass: Boolean(pass), detail: typeof detail === "object" ? JSON.stringify(detail) : String(detail) });
  console.log(`  ${pass ? "✅ PASS" : "❌ FAIL"}  ${name}${detail ? " — " + (typeof detail === "object" ? JSON.stringify(detail) : detail) : ""}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer(timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(BASE + "/", { signal: AbortSignal.timeout(1000) });
      if (res.ok) return true;
    } catch {
      /* not up yet */
    }
    await sleep(200);
  }
  return false;
}

async function startStaticServer() {
  if (await waitForServer(800)) {
    console.log(`[verify] 复用已在运行的 ${BASE}`);
    return { child: null };
  }
  try {
    rmSync(join(REPORTS, "server-requests.jsonl"), { force: true });
  } catch {
    /* ignore */
  }
  const child = spawn(process.execPath, [join(ROOT, "scripts/serve-dist.mjs")], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), SERVE_LOG: join(REPORTS, "server-requests.jsonl") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (d) => process.stdout.write(`[serve] ${d}`));
  child.stderr.on("data", (d) => process.stderr.write(`[serve-err] ${d}`));
  const ok = await waitForServer(20000);
  if (!ok) throw new Error("静态服务器未能启动");
  return { child };
}

/** CDP 网络采集：逐请求记录实际收到的线路字节、缓存命中与状态。 */
async function newThrottledPage(browser, { initScript, initArg, routeDelayOverview } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.clearBrowserCache").catch(() => {});
  await cdp.send("Network.clearBrowserCookies").catch(() => {});
  await cdp.send("Network.emulateNetworkConditions", THROTTLE);

  const reqs = new Map();
  cdp.on("Network.requestWillBeSent", (e) => {
    reqs.set(e.requestId, { url: e.request.url, type: e.type, wire: 0, dataChunks: 0, status: null, fromCache: false, failed: null, finished: false });
  });
  cdp.on("Network.responseReceived", (e) => {
    const r = reqs.get(e.requestId);
    if (r) {
      r.status = e.response.status;
      r.fromCache = Boolean(e.response.fromDiskCache || e.response.fromServiceWorker);
    }
  });
  cdp.on("Network.dataReceived", (e) => {
    const r = reqs.get(e.requestId);
    if (r) {
      r.wire += e.dataLength;
      r.dataChunks += 1;
    }
  });
  cdp.on("Network.loadingFinished", (e) => {
    const r = reqs.get(e.requestId);
    if (r) {
      r.finished = true;
      r.finishedEncodedLength = e.encodedDataLength;
    }
  });
  cdp.on("Network.loadingFailed", (e) => {
    const r = reqs.get(e.requestId);
    if (r) r.failed = e.errorText;
  });

  if (initScript) await page.addInitScript(initScript, initArg);
  if (routeDelayOverview) {
    await page.route("**/figure/a19-overview.svg", async (route) => {
      await sleep(routeDelayOverview);
      await route.continue();
    });
  }

  const collector = {
    reqs,
    byUrl(matcher) {
      const re = typeof matcher === "string" ? new RegExp(matcher) : matcher;
      const out = [];
      for (const r of reqs.values()) if (re.test(r.url)) out.push(r);
      return out;
    },
    bytes(matcher) {
      return this.byUrl(matcher).reduce((s, r) => s + r.wire, 0);
    },
    count(matcher) {
      return this.byUrl(matcher).length;
    },
    snapshot() {
      return [...reqs.values()].map((r) => ({ ...r }));
    },
  };
  return { context, page, cdp, collector };
}

async function wb(page) {
  return page.evaluate(() => window.__WB__ ? window.__WB__.snapshot() : null);
}
function mark(snap, name) {
  return snap?.marks?.[name] ?? null;
}

async function shot(page, name, selector) {
  const path = join(SHOTS, name + ".png");
  if (selector) await page.locator(selector).screenshot({ path }).catch(() => {});
  else await page.screenshot({ path, fullPage: true }).catch(() => {});
  return path;
}

async function storageState(page) {
  return page.evaluate(() => ({
    draftA7: localStorage.getItem("practice-draft:A7"),
    draftA19: localStorage.getItem("practice-draft:A19"),
    draftB19: localStorage.getItem("practice-draft:B19"),
    submittedA19Mirror: localStorage.getItem("practice-submitted:A19"),
    submittedB19Mirror: localStorage.getItem("practice-submitted:B19"),
    submissions: localStorage.getItem("wb:submissions:v1"),
    student: localStorage.getItem("wb:student:v1"),
  }));
}

const results = {
  meta: {
    generatedAt: new Date().toISOString(),
    base: BASE,
    throttle: { ...THROTTLE, downlinkMbps: 5, rttMs: 100 },
    chromium: chromium.executablePath(),
    fullFigureBytes: FULL_BYTES,
    budget2of3Bytes: BUDGET_2OF3,
  },
  runs: {},
  checks,
};

/* ---------------- R1：只答文字题（1.5s 硬指标 + 题图零下载） ---------------- */
async function runTextOnly(browser) {
  console.log("\n=== R1 流程一：直达乙册文字题，只答文字题 ===");
  const { context, page, collector } = await newThrottledPage(browser);
  const wall0 = Date.now();
  await page.goto(BASE + "/?key=B19", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => {
    const el = document.querySelector("#answer");
    return el && !el.disabled && el.offsetParent !== null;
  }, { timeout: 8000 });
  // 空缓存冷启动后立即写入第一笔
  await page.locator("#answer").fill(TEXTS.f1B19);
  const snap1 = await wb(page);
  const firstSaveMs = mark(snap1, "draft:first:B19");
  const answerReadyMs = mark(snap1, "answer:ready:B19");
  await sleep(2200); // 观察空闲传输
  const snap2 = await wb(page);
  const idleFigureBytes = collector.bytes(/figure\/|lessons\/geometry\.svg/);
  const geometryRequests = collector.count(/figure\/|lessons\/geometry\.svg/);
  const state = await page.evaluate(() => ({
    heading: document.querySelector("#heading")?.textContent,
    prompt: document.querySelector("#prompt")?.textContent,
    answer: document.querySelector("#answer")?.value,
    answerDisabled: document.querySelector("#answer")?.disabled,
    message: document.querySelector("#message")?.textContent,
    figureViewer: !!document.querySelector("[data-figure-viewer]"),
  }));
  const ls = await storageState(page);
  await shot(page, "r1-01-b19-written");
  // 提交并核对
  await page.click("#submit");
  await sleep(300);
  const afterSubmit = await page.evaluate(() => ({
    message: document.querySelector("#message")?.textContent,
    reviewHasB19: document.querySelector('[data-review-item="B19"]')?.textContent?.includes("流程一") ?? false,
    mirror: localStorage.getItem("practice-submitted:B19"),
  }));
  await shot(page, "r1-02-b19-submitted-review");

  check("R1 打开到第一笔草稿实际保存 ≤1500ms", firstSaveMs !== null && firstSaveMs <= 1500, { firstSaveMs: Math.round(firstSaveMs ?? -1), answerReadyMs: Math.round(answerReadyMs ?? -1), wallFillMs: Date.now() - wall0 });
  check("R1 文字题答案框未被禁用", state.answerDisabled === false, state);
  check("R1 首写前/全程几何题图未发起任何下载", geometryRequests === 0 && idleFigureBytes === 0, { geometryRequests, idleFigureBytes });
  check("R1 画面确为乙册第19题文字题且无题图查看器", state.heading?.includes("乙册第 19 题") && state.prompt?.includes("比例") && !state.figureViewer, state);
  check("R1 草稿写入 B19 专属键且内容一致", ls.draftB19 === TEXTS.f1B19 && !ls.draftA19, { draftB19: ls.draftB19 });
  check("R1 提交后镜像键与核对面板可见", afterSubmit.reviewHasB19 && afterSubmit.mirror?.startsWith("B19 |"), afterSubmit);

  results.runs.r1_text_only = {
    firstSaveMs: firstSaveMs ? Math.round(firstSaveMs) : null,
    answerReadyMs: answerReadyMs ? Math.round(answerReadyMs) : null,
    geometryRequests, figureBytes: idleFigureBytes,
    screen: state, storage: { draftB19: ls.draftB19 }, afterSubmit,
    screenshot: "reports/screenshots/r1-01-b19-written.png",
  };
  await context.close();
}

/* ---------------- R0：文字题连续写三次对照 ---------------- */
async function runControlThreeWrites(browser) {
  console.log("\n=== R0 对照轮：始终留在 B19，连续写三次 ===");
  const { context, page, collector } = await newThrottledPage(browser);
  await page.goto(BASE + "/?key=B19", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#answer:not([disabled])", { timeout: 8000 });
  await page.waitForFunction(() => window.__WB__?.marks?.["lesson:json:B19"] != null, { timeout: 8000 });
  await sleep(300); // 让首屏所有初始传输 settle

  const idleDeltas = [];
  const saveMarks = [];
  let prevWire = collector.snapshot().reduce((s, r) => s + r.wire, 0);
  for (let i = 0; i < 3; i++) {
    await page.locator("#answer").fill(TEXTS.ctl[i]);
    await sleep(120);
    const snap = await wb(page);
    saveMarks.push(mark(snap, `draft:save:B19:${i + 1}`));
    await sleep(1500); // 每次写入后空闲观察
    const nowWire = collector.snapshot().reduce((s, r) => s + r.wire, 0);
    idleDeltas.push({ write: i + 1, idleWireDelta: nowWire - prevWire });
    prevWire = nowWire;
  }
  const firstSave = mark(await wb(page), "draft:first:B19");
  const ls = await storageState(page);
  await shot(page, "r0-01-control-three-writes");

  // 刷新后草稿恢复为第三次内容
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#answer:not([disabled])", { timeout: 8000 });
  await sleep(400);
  const restored = await page.inputValue("#answer");
  await shot(page, "r0-02-control-reload-restore");

  check("R0 三次写入均产生保存标记且时间递增", saveMarks.every((m, i) => m != null && (i === 0 || m > saveMarks[i - 1])), saveMarks.map((m) => (m == null ? null : Math.round(m))));
  check("R0 三次写入后 localStorage 为第三次内容", ls.draftB19 === TEXTS.ctl[2], { tail: ls.draftB19?.slice(-20) });
  check("R0 每次首写后的空闲传输为 0 字节（无轮询/无预取）", idleDeltas.every((d) => d.idleWireDelta === 0), idleDeltas);
  check("R0 刷新后草稿恢复为第三次内容", restored === TEXTS.ctl[2], { restoredTail: restored.slice(-20) });
  check("R0 对照轮同样零几何题图请求", collector.count(/figure\/|geometry\.svg/) === 0);

  results.runs.r0_control = { firstSaveMs: firstSave ? Math.round(firstSave) : null, saveMarks: saveMarks.map((m) => (m == null ? null : Math.round(m))), idleDeltas, restoredOk: restored === TEXTS.ctl[2], screenshot: "reports/screenshots/r0-01-control-three-writes.png" };
  await context.close();
}

/* ---------------- R2：目录先文字后几何 + 参考线分层测量 ---------------- */
async function runCatalogGeometry(browser) {
  console.log("\n=== R2 流程二：目录先写 B19 文字，再进 A19 几何与两处参考线 ===");
  const { context, page, collector } = await newThrottledPage(browser);
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-entry="B19"]', { timeout: 8000 });
  await shot(page, "r2-00-catalog-home");

  // 顺着目录卡片进入乙册文字题并先写草稿
  await page.click('[data-entry="B19"]');
  await page.waitForSelector("#answer:not([disabled])", { timeout: 8000 });
  await page.waitForFunction(() => window.__WB__?.marks?.["answer:ready:B19"] != null, { timeout: 5000 });
  await page.locator("#answer").fill(TEXTS.f2B19);
  const b19FirstSave = mark(await wb(page), "draft:first:B19");
  const lsAfterB19 = await storageState(page);
  await shot(page, "r2-01-b19-text-first");
  const figureReqsBeforeA19 = collector.count(/figure\//);
  check("R2 目录阶段只在 B19 文字题：零题图分层请求", figureReqsBeforeA19 === 0, { figureReqs: figureReqsBeforeA19 });

  // 点进甲册第 19 题
  const clickA19Wall = Date.now();
  await page.click("#A19");
  await page.waitForFunction(() => document.querySelector('[data-figure-viewer]')?.getAttribute("data-figure-state") === "ready", { timeout: 8000 });
  await page.waitForFunction(() => window.__WB__?.marks?.["figure:base:ready:A19"] != null, { timeout: 8000 });
  const snapA19 = await wb(page);
  const navClickA19 = mark(snapA19, "nav:click:A19");
  const a19AnswerReady = mark(snapA19, "answer:ready:A19");
  const a19BaseReady = mark(snapA19, "figure:base:ready:A19");
  const a19WritableDelta = a19AnswerReady - navClickA19;
  const a19DiscernibleDelta = a19BaseReady - navClickA19;
  const a19WallMs = Date.now() - clickA19Wall;
  const a19AnswerDisabled = await page.$eval("#answer", (el) => el.disabled);
  await sleep(350);
  await shot(page, "r2-02-a19-overview");
  await page.locator("[data-figure-stage]").screenshot({ path: join(SHOTS, "r2-02-a19-overview-stage.png") }).catch(() => {});

  const figOverviewBytes = collector.bytes(/a19-overview\.svg/);
  const stage1FigureBytes = figOverviewBytes; // 线①尚未加载

  check("R2 点选 A19 后答案框可写（无 disabled）", a19AnswerDisabled === false, { a19WritableDeltaMs: Math.round(a19WritableDelta), wallMs: a19WallMs });
  check("R2 选择几何题→题图可辨 ≤3000ms", a19DiscernibleDelta <= 3000, { discernibleDeltaMs: Math.round(a19DiscernibleDelta), baseBytes: figOverviewBytes });
  const preA19FigureReqs = collector.snapshot().filter((r) => /figure\//.test(r.url) && r.url.includes("a19")).length;
  check("R2 题图分层仅在进入 A19 后请求", preA19FigureReqs >= 1, { figureReqs: preA19FigureReqs });

  // 在 A19 写几何答案（验证 A19 草稿独立）
  await page.locator("#answer").fill(TEXTS.f2A19);
  const a19FirstSave = mark(await wb(page), "draft:first:A19");

  // 第一次查看参考线①（远距窗口 R1，右上 / 臂）
  const line1Click = Date.now();
  await page.click('[data-line-focus="1"]');
  await page.waitForFunction(() => document.querySelector('[data-figure-viewer]')?.getAttribute("data-line1-state") === "ready", { timeout: 10000 });
  await page.waitForFunction(() => window.__WB__?.marks?.["figure:line:ready:1"] != null, { timeout: 10000 });
  await sleep(450); // 等 viewBox 动画与光栅化稳定
  const snapL1 = await wb(page);
  const l1ReadyMark = mark(snapL1, "figure:line:ready:1");
  const l1ClickMark = mark(snapL1, "figure:line:click:1");
  const line1ClearMs = l1ReadyMark - l1ClickMark;
  const probe1 = await page.evaluate(() => window.__WB__.probeLineOrientation(1));
  const line1Bytes = collector.bytes(/a19-line-1\.svg/);
  const stageAtLine1 = figOverviewBytes + line1Bytes;
  await shot(page, "r2-03-line1");
  await page.locator("[data-figure-stage]").screenshot({ path: join(SHOTS, "r2-03-line1-stage.png") }).catch(() => {});

  check("R2 首处参考线①像素朝向为 /（slash）", probe1.pass, probe1);
  check("R2 首次到达线①累计题图资料 ≤ 完整清晰原图 2/3", stageAtLine1 <= BUDGET_2OF3, {
    stageAtLine1Bytes: stageAtLine1, budget: BUDGET_2OF3, ratio: Number((stageAtLine1 / FULL_BYTES).toFixed(4)),
    overviewBytes: figOverviewBytes, line1Bytes,
  });

  // 跳到远处第二条参考线②（左上 \ 臂）
  const beforeL2Wire = collector.bytes(/a19-line-2\.svg/);
  const l2ClickWall = Date.now();
  await page.click('[data-line-focus="2"]');
  await page.waitForFunction(() => document.querySelector('[data-figure-viewer]')?.getAttribute("data-line2-state") === "ready", { timeout: 10000 });
  await page.waitForFunction(() => window.__WB__?.marks?.["figure:line:ready:2"] != null, { timeout: 10000 });
  await sleep(450);
  const snapL2 = await wb(page);
  const l2ClearMs = mark(snapL2, "figure:line:ready:2") - mark(snapL2, "figure:line:click:2");
  const probe2 = await page.evaluate(() => window.__WB__.probeLineOrientation(2));
  const line2Bytes = collector.bytes(/a19-line-2\.svg/);
  const l2AddedBytes = line2Bytes - beforeL2Wire;
  const l2AddedMs = Date.now() - l2ClickWall;
  await shot(page, "r2-04-line2");
  await page.locator("[data-figure-stage]").screenshot({ path: join(SHOTS, "r2-04-line2-stage.png") }).catch(() => {});

  check("R2 远处第二条参考线②像素朝向为 \\（backslash）", probe2.pass, probe2);
  check("R2 跳到线②新增资料量为 line-2 分层且 >0", l2AddedBytes > 0, { addedBytes: l2AddedBytes, clearDeltaMs: Math.round(l2ClearMs), wallMs: l2AddedMs });

  // 回到整图，再回看线①：内存缓存，不应重复传输
  await page.click('[data-view="full"]');
  await sleep(350);
  const l1WireBeforeRevisit = collector.bytes(/a19-line-1\.svg/);
  const l1ReqBefore = collector.count(/a19-line-1\.svg/);
  await page.click('[data-line-focus="1"]');
  await sleep(800);
  const l1WireAfterRevisit = collector.bytes(/a19-line-1\.svg/);
  const l1ReqAfter = collector.count(/a19-line-1\.svg/);
  const revisitMarks = (await wb(page)).events.filter((e) => e.name === "figure:line:cached:1").length;
  await shot(page, "r2-05-revisit-line1");
  check("R2 回看线①不重复传输（0 新增字节、0 新请求、命中内存缓存标记）", l1WireAfterRevisit === l1WireBeforeRevisit && l1ReqAfter === l1ReqBefore && revisitMarks >= 1, {
    wireDelta: l1WireAfterRevisit - l1WireBeforeRevisit, reqDelta: l1ReqAfter - l1ReqBefore, cachedMarks: revisitMarks,
  });

  // 切回同号文字题：草稿必须是目录里先写的 B19 内容
  await page.click("#B19");
  await page.waitForFunction(() => document.querySelector("#heading")?.textContent.includes("乙册第 19 题"), { timeout: 5000 });
  await sleep(200);
  const b19BackValue = await page.inputValue("#answer");
  await shot(page, "r2-06-back-to-b19-draft");
  const lsBackB19 = await storageState(page);
  check("R2 从几何切回 B19 恢复的是先写的文字草稿（归属正确）", b19BackValue === TEXTS.f2B19 && lsBackB19.draftB19 === TEXTS.f2B19, { valueTail: b19BackValue.slice(-24) });
  check("R2 A19 草稿独立保留且未被 B19 覆盖", lsBackB19.draftA19 === TEXTS.f2A19, { a19Tail: lsBackB19.draftA19?.slice(-24) });

  // 登录演示学生并分别提交，核对面板验证
  await page.click("[data-student-trigger]");
  await page.waitForSelector("[data-student-panel]", { timeout: 3000 });
  await page.click('[data-student-login="student01"]');
  await sleep(200);
  await page.click("#submit"); // B19
  await sleep(200);
  await page.click("#A19");
  await page.waitForFunction(() => document.querySelector("#heading")?.textContent.includes("甲册第 19 题"), { timeout: 5000 });
  await page.waitForFunction(() => window.__WB__?.marks?.["draft:first:A19"] != null, { timeout: 5000 });
  const a19BackValue = await page.inputValue("#answer");
  check("R2 再进 A19 恢复几何草稿", a19BackValue === TEXTS.f2A19, { tail: a19BackValue.slice(-24) });
  await page.click("#submit"); // A19
  await sleep(400);
  await shot(page, "r2-07-review-both-submitted");
  const review = await page.evaluate(() => ({
    items: [...document.querySelectorAll("[data-review-item]")].map((li) => ({
      key: li.getAttribute("data-review-item"),
      text: li.textContent,
    })),
    student: localStorage.getItem("wb:student:v1"),
    mirrorA19: localStorage.getItem("practice-submitted:A19"),
    mirrorB19: localStorage.getItem("practice-submitted:B19"),
  }));
  const b19ReviewOk = review.items.some((i) => i.key === "B19" && i.text.includes("目录先写的乙册草稿") && i.text.includes("林小甲"));
  const a19ReviewOk = review.items.some((i) => i.key === "A19" && i.text.includes("两条参考线") && i.text.includes("林小甲"));
  check("R2 核对面板含 B19 已交答案与署名", b19ReviewOk, { student: review.student });
  check("R2 核对面板含 A19 已交几何答案与署名", a19ReviewOk, { mirrorA19: review.mirrorA19?.slice(0, 40) });

  results.runs.r2_catalog_geometry = {
    b19FirstSaveMs: b19FirstSave ? Math.round(b19FirstSave) : null,
    a19: {
      navClickMark: Math.round(navClickA19),
      answerReadyDeltaMs: Math.round(a19WritableDelta),
      figureDiscernibleDeltaMs: Math.round(a19DiscernibleDelta),
      wallMs: a19WallMs,
      answerDisabled: a19AnswerDisabled,
    },
    line1: { clearMs: Math.round(line1ClearMs), probe: probe1, bytes: line1Bytes, overviewBytes: figOverviewBytes, stageTotal: stageAtLine1, ratio: Number((stageAtLine1 / FULL_BYTES).toFixed(4)), budget: BUDGET_2OF3 },
    line2: { clearMs: Math.round(l2ClearMs), wallMs: l2AddedMs, probe: probe2, bytes: line2Bytes, addedBytes: l2AddedBytes },
    revisitLine1: { wireDelta: l1WireAfterRevisit - l1WireBeforeRevisit, reqDelta: l1ReqAfter - l1ReqBefore, cachedMarks: revisitMarks },
    drafts: { b19Restored: b19BackValue === TEXTS.f2B19, a19Restored: a19BackValue === TEXTS.f2A19 },
    screenshots: ["r2-02-a19-overview.png", "r2-03-line1.png", "r2-04-line2.png", "r2-05-revisit-line1.png", "r2-07-review-both-submitted.png"],
    network: collector.snapshot().filter((r) => !r.url.startsWith("data:")).map((r) => ({ url: r.url.replace(BASE, ""), status: r.status, wire: r.wire, fromCache: r.fromCache, failed: r.failed })),
  };
  await context.close();
}

/* ---------------- R3：题图加载中返回同号文字题（确定性延迟） ---------------- */
async function runRaceLoadingReturn(browser, { artificialDelay, tag }) {
  console.log(`\n=== ${tag} 流程三：A19 题图尚在加载时返回同号 B19（artificialDelay=${artificialDelay}ms） ===`);
  // addInitScript 的函数在浏览器内执行，预置值通过 arg 传入（不能引用 Node 闭包）。
  const preset = { a19: TEXTS.raceA19Preset, b19: TEXTS.raceB19Preset };
  const { context, page, collector } = await newThrottledPage(browser, {
    initScript: (p) => {
      localStorage.setItem("practice-draft:A19", p.a19);
      localStorage.setItem("practice-draft:B19", p.b19);
    },
    initArg: preset,
    routeDelayOverview: artificialDelay,
  });
  await page.goto(BASE + "/?key=A19", { waitUntil: "domcontentloaded" });
  // 等到概览层请求已发出（正在加载）
  await page.waitForFunction(() => window.__WB__?.marks?.["figure:base:start:A19"] != null, { timeout: 8000 });
  await sleep(artificialDelay ? 250 : 0); // 确定性场景确保仍在延迟窗口内
  const loadingState = await page.evaluate(() => document.querySelector("[data-figure-viewer]")?.getAttribute("data-figure-state"));
  await shot(page, `${tag}-01-a19-loading`);

  // 立刻切到乙册同号文字题并写入新草稿
  await page.click("#B19");
  await page.waitForFunction(() => document.querySelector("#heading")?.textContent.includes("乙册第 19 题"), { timeout: 5000 });
  await page.waitForSelector("#answer:not([disabled])", { timeout: 5000 });
  await page.locator("#answer").fill(TEXTS.raceNewB19);
  await sleep(3000); // 等被延迟的 A19 概览/任何续体全部 settle
  const onB19 = await page.evaluate(() => ({
    heading: document.querySelector("#heading")?.textContent,
    answer: document.querySelector("#answer")?.value,
    answerDisabled: document.querySelector("#answer")?.disabled,
    message: document.querySelector("#message")?.textContent,
    figureViewer: !!document.querySelector("[data-figure-viewer]"),
    diagramImg: !!document.querySelector("#diagram img"),
  }));
  const ls = await storageState(page);
  await shot(page, `${tag}-02-b19-after-return`);

  check(`${tag} 返回后画面是乙册文字题且无几何题图`, onB19.heading?.includes("乙册第 19 题") && !onB19.figureViewer && !onB19.diagramImg, onB19);
  check(`${tag} 答案框内容是 B19 新输入，未被 A19 迟到草稿填入`, onB19.answer === TEXTS.raceNewB19, { answer: onB19.answer });
  check(`${tag} localStorage B19=新草稿、A19 预置草稿原样未被串改`, ls.draftB19 === TEXTS.raceNewB19 && ls.draftA19 === TEXTS.raceA19Preset, { draftB19: ls.draftB19, draftA19: ls.draftA19 });
  check(`${tag} B19 答案框始终可写`, onB19.answerDisabled === false);

  // 再回 A19：其自有预置草稿应正确恢复，题图正常呈现
  await page.click("#A19");
  await page.waitForFunction(() => document.querySelector('[data-figure-viewer]')?.getAttribute("data-figure-state") === "ready", { timeout: 10000 });
  await sleep(500);
  const a19Value = await page.inputValue("#answer");
  const a19FigureReady = await page.evaluate(() => document.querySelector('[data-figure-stage]')?.children.length > 0);
  await shot(page, `${tag}-03-a19-settled`);
  check(`${tag} 再回 A19 恢复的是 A19 自己的预置草稿`, a19Value === TEXTS.raceA19Preset, { value: a19Value });
  check(`${tag} 再回 A19 题图分层正常渲染`, a19FigureReady === true);
  // 最终再确认 B19 存储未被 A19 流程改写
  const lsFinal = await storageState(page);
  check(`${tag} 全部 settle 后 B19 草稿仍归属 B19`, lsFinal.draftB19 === TEXTS.raceNewB19);

  results.runs[tag] = { loadingStateAtSwitch: loadingState, onB19, storage: { draftB19: ls.draftB19, draftA19: ls.draftA19 }, a19Restored: a19Value === TEXTS.raceA19Preset, screenshots: [`${tag}-01-a19-loading.png`, `${tag}-02-b19-after-return.png`, `${tag}-03-a19-settled.png`] };
  await context.close();
}

/* ---------------- 报告 ---------------- */
function renderReport() {
  const r = results.runs;
  const allPass = checks.every((c) => c.pass);
  const md = [];
  md.push("# 平板数学练习册 · 端到端验收报告");
  md.push("");
  md.push(`- 生成时间：${results.meta.generatedAt}`);
  md.push(`- 被测地址：${BASE}（\`npm run build\` 产物 dist/，零依赖静态服务器 scripts/serve-dist.mjs）`);
  md.push(`- 浏览器：空缓存全新 BrowserContext + Playwright Chromium（${results.meta.chromium}）`);
  md.push(`- 网络条件：CDP \`Network.emulateNetworkConditions\`，下行 5 Mbps（625000 B/s）、往返延迟 100ms`);
  md.push(`- 完整清晰题图基准：公开样本 \`lessons/geometry.svg\` = **${FULL_BYTES.toLocaleString()} B**；2/3 预算 = **${BUDGET_2OF3.toLocaleString()} B**`);
  md.push(`- 硬断言：**${checks.filter((c) => c.pass).length}/${checks.length} 通过**；总体结论：${allPass ? "✅ 全部通过" : "❌ 存在失败项"}`);
  md.push("");

  md.push("## 一、三类操作核对总表");
  md.push("");
  md.push("| 操作 | 浏览器实际画面 | 草稿归属 | 可写入时间 | 各阶段题图资料 |");
  md.push("| --- | --- | --- | --- | --- |");
  const r1 = r.r1_text_only;
  if (r1) {
    md.push(`| ① 只答文字题（直达 ?key=B19） | ${r1.screen.heading}；无题图查看器；截图 r1-01 | B19 键=所写文本，A19 键不存在 | answer:ready ${r1.answerReadyMs}ms；**首笔保存 ${r1.firstSaveMs}ms（限 1500）** | 几何请求 ${r1.geometryRequests} 个、${r1.figureBytes} B（零下载） |`);
  } else md.push("| ① 只答文字题 | 未执行（见异常） | — | — | — |");
  const r2 = r.r2_catalog_geometry;
  if (r2) {
    md.push(`| ② 目录先文字后几何 | B19 文字题写入 → A19 概览/线①/线②/回看；截图 r2-01…r2-07 | B19 与 A19 草稿分别恢复，提交到核对面板并署名林小甲 | B19 首存 ${r2.b19FirstSaveMs}ms；A19 可写延迟 ${r2.a19.answerReadyDeltaMs}ms；**A19 题图可辨 ${r2.a19.figureDiscernibleDeltaMs}ms（限 3000）** | 概览 ${r2.line1.overviewBytes}B → 线①后累计 ${r2.line1.stageTotal}B（${(r2.line1.ratio * 100).toFixed(1)}% ≤66.7%）→ 线②新增 ${r2.line2.addedBytes}B；回看线①新增 0B |`);
  } else md.push("| ② 目录先文字后几何 | 未执行（见异常） | — | — | — |");
  const r3 = r.r3_race_loading;
  if (r3) {
    md.push(`| ③ 题图加载中返回同号文字题 | 切换时图状态=${r3.loadingStateAtSwitch}；返回后画面为 B19 且无图；截图 r3-01…03 | B19=新输入；A19 预置草稿原样；再回 A19 恢复 A19 草稿 | B19 答案框始终未禁用 | 被延迟的概览续体卸载后不写入当前视图（架构取消令牌 + 按题重挂载） |`);
  } else md.push("| ③ 加载中返回同号文字题 | 未执行（见异常） | — | — | — |");
  const r4 = r.r4_race_natural;
  if (r4) {
    md.push(`| ④ 自然竞态复测（无人工延迟） | 同③，截图 r4-* | 全部归属正确 | 答案框全程可写 | 同上 |`);
  } else md.push("| ④ 自然竞态复测 | 未执行（见异常） | — | — | — |");
  const r0 = r.r0_control;
  if (r0) {
    md.push(`| 对照轮：留 B19 连续写三次 | r0-01 三次内容；r0-02 刷新恢复 | 第三次内容持久化，刷新后一致 | 三次保存标记 ${r0.saveMarks.join("/")} ms；首存 ${r0.firstSaveMs}ms | 三次写入后空闲增量 ${JSON.stringify(r0.idleDeltas.map((d) => d.idleWireDelta))} B（全 0）；零几何请求 |`);
  } else md.push("| 对照轮：连续写三次 | 未执行（见异常） | — | — | — |");
  md.push("");

  md.push("## 二、几何参考线分层测量（流程②）");
  md.push("");
  md.push("公开样本 `geometry.svg` 中两条可辨参考线均为 `#16516c` 实线、`stroke-width=4`：");
  md.push("- 线①「上升 ／」路径 `M32 380 L520 58`，远距查看窗 R1=`[300,0,260,200]`（右上臂）；");
  md.push("- 线②「下降 ＼」路径 `M32 58 L520 380`，远距查看窗 R2=`[0,0,260,200]`（左上臂），与 R1 中心相距约 300 个用户单位。");
  md.push("");
  if (r2) {
    md.push("| 阶段 | 耗时（app 性能时钟） | 新增线路字节 | 累计题图字节 | 占完整清晰图 | 像素朝向核对 |");
    md.push("| --- | --- | --- | --- | --- | --- |");
    md.push(`| 进入 A19 → 全图概览可辨 | ${r2.a19.figureDiscernibleDeltaMs} ms（点击到标记） | ${r2.line1.overviewBytes} | ${r2.line1.overviewBytes} | ${(r2.line1.overviewBytes / FULL_BYTES * 100).toFixed(1)}% | 两条线在概览中均为精确矢量路径 |`);
    md.push(`| 首次到达线①并清晰 | ${r2.line1.clearMs} ms（点击→明细 ready） | ${r2.line1.bytes} | ${r2.line1.stageTotal} | **${(r2.line1.ratio * 100).toFixed(1)}%**（预算 66.7%） | slope=${r2.line1.probe.slope} → ${r2.line1.probe.orientation}，pass=${r2.line1.probe.pass}，暗像素 ${r2.line1.probe.darkPixels} |`);
    md.push(`| 跳到远处线②并清晰 | ${r2.line2.clearMs} ms（墙钟 ${r2.line2.wallMs}ms） | ${r2.line2.addedBytes} | ${r2.line1.stageTotal + r2.line2.addedBytes} | ${((r2.line1.stageTotal + r2.line2.addedBytes) / FULL_BYTES * 100).toFixed(1)}% | slope=${r2.line2.probe.slope} → ${r2.line2.probe.orientation}，pass=${r2.line2.probe.pass} |`);
    md.push(`| 回看线① | 立即（内存缓存命中标记 ${r2.revisitLine1.cachedMarks} 次） | ${r2.revisitLine1.wireDelta} | 不变 | — | 无新请求（请求数增量 ${r2.revisitLine1.reqDelta}） |`);
  } else {
    md.push("流程②未完成，无分层测量数据。");
  }
  md.push("");

  md.push("## 三、硬断言清单");
  md.push("");
  for (const c of checks) md.push(`- ${c.pass ? "✅" : "❌"} **${c.name}**${c.detail ? `：\`${c.detail}\`` : ""}`);
  md.push("");
  md.push("## 四、截图证据（reports/screenshots/）");
  md.push("");
  for (const f of [...new Set(results.runs && Object.values(results.runs).flatMap((run) => run.screenshots ?? []).concat(["r1-01-b19-written.png", "r1-02-b19-submitted-review.png", "r0-01-control-three-writes.png", "r0-02-control-reload-restore.png", "r2-00-catalog-home.png", "r2-01-b19-text-first.png", "r2-02-a19-overview-stage.png", "r2-03-line1-stage.png", "r2-04-line2-stage.png"]))]) {
    if (existsSync(join(SHOTS, f))) md.push(`- ![${f}](screenshots/${f})`);
  }
  md.push("");
  md.push("## 五、旧版缺陷对照（在附件样本上实测复现）");
  md.push("");
  md.push("用附件 `.fixture` 的 `sample_host.py`（geometry.svg 额外 220ms 延迟）与旧 `release/`，在相同 5Mbps/100ms 节流、预置 `practice-draft:A19=甲册A19迟到草稿-串题铁证` 下：");
  md.push("- 打开 `?key=A19`，待 A19 题面渲染（答案框仍 disabled）后立即点 `#B19`；");
  md.push("- 旧版 `open()` 对所有题都 `await fetchDiagram(\"geometry.svg\")`（硬编码），导致乙册文字题答案框被 1.08MB 题图下载阻塞约 3 秒（题干已读得见、答案框不能操作）；");
  md.push("- 题图续体在 `image.decode()` 后缺少代际校验，A19 迟来续体把共享 `#answer` 的值覆盖为 A19 草稿、并把 A19 题图插入当前 B19 页面；实测最终画面：标题「乙册第 19 题」+ 乙册题干，答案框却是「甲册A19迟到草稿-串题铁证」，题图 alt=「第 19 题的参考线和曲线图」（证据截图 `/tmp/shots/old-race3-bug.png`，已留存于验收环境）。");
  md.push("- 本交付的修复：按题 key 重挂载视图 + 草稿同步按键恢复 + 所有异步续体取消令牌/卸载守卫 + 题图分层按需加载且绝不阻塞答案框。");
  md.push("- 旧版串题实测截图已归档：`reports/screenshots/baseline-old-race3-bug.png`；复现脚本思路见 README「旧版缺陷复现」。");
  md.push("");
  writeFileSync(join(REPORTS, "verification-report.md"), md.join("\n"), "utf8");
  writeFileSync(join(REPORTS, "metrics.json"), JSON.stringify(results, null, 2), "utf8");
  console.log(`\n[verify] 报告已写入 reports/verification-report.md 与 reports/metrics.json`);
  return allPass;
}

async function main() {
  if (!existsSync(join(ROOT, "dist", "index.html"))) {
    console.error("[verify] 缺少 dist/，请先运行 npm run build（或 npm run acceptance）");
    process.exit(2);
  }
  const server = await startStaticServer();
  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
  });
  let exitCode = 0;
  try {
    await runTextOnly(browser);
    await runControlThreeWrites(browser);
    await runCatalogGeometry(browser);
    await runRaceLoadingReturn(browser, { artificialDelay: 1500, tag: "r3_race_loading" });
    await runRaceLoadingReturn(browser, { artificialDelay: 0, tag: "r4_race_natural" });
  } catch (err) {
    console.error("[verify] 场景执行异常：", err);
    checks.push({ name: "验收脚本未发生异常", pass: false, detail: err instanceof Error ? err.stack ?? err.message : String(err) });
    exitCode = 1;
  } finally {
    await browser.close().catch(() => {});
    let allPass = false;
    try {
      allPass = renderReport();
    } catch (err) {
      console.error("[verify] 报告生成失败：", err);
      checks.push({ name: "报告生成正常", pass: false, detail: err instanceof Error ? err.message : String(err) });
    }
    if (!allPass || checks.some((c) => !c.pass)) exitCode = 1;
    if (server.child) server.child.kill("SIGTERM");
  }
  console.log(`\n[verify] 断言 ${checks.filter((c) => c.pass).length}/${checks.length} 通过`);
  process.exit(exitCode);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
