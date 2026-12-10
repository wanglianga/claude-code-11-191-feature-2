# 平板数学练习册（React + TypeScript + Vite · 可重建 · 可静态托管）

学生用平板从**目录或题号入口**直接答题的练习册。针对附件旧版样本的三个真实缺陷重做：

1. **题干已可读、答案框却不能操作**——旧版打开任意题都会 `await` 硬编码的 `geometry.svg`（1.08 MB），乙册文字题的答案框也被题图下载阻塞（实测在 5 Mbps/100ms 下约 3.2 s 才解禁）。
2. **同号两题草稿串题**——甲册 A19 与乙册 B19 都是第 19 题；旧版用模块级可变 `key` + 图片续体缺少代际校验，从 A19 切到 B19 后，迟来的 A19 续体会把 A19 草稿填进眼前的 B19 输入框，并把 A19 题图插到 B19 页面（已在附件旧版上确定性复现，证据见 `reports/screenshots/baseline-old-race3-bug.png`）。
3. **几何题图整包早下载、两处细参考线无法按需辨认**——旧版一次性下载完整 1.08 MB SVG。

本交付的对应实现：

- 答案框随题目视图首帧渲染且**永不被题面/题图加载禁用**；草稿每次输入即时写入按题隔离的 `localStorage` 键 `practice-draft:<题号>`（沿用公开样本键约定，A19/B19 天然分键）。
- App 以 `key={questionKey}` 重挂载答题视图，草稿初始值同步从本题键恢复；题面 JSON 与题图层加载全部带取消/卸载守卫，迟到续体不可能再写当前视图。
- 甲册 A19 几何题图按公开样本 `geometry.svg`（SHA-256 `7b597135…c77`，字节级一致）做**构建期分层**：轻量全图概览（抽稀波线 + 两条原样参考线）+ 参考线①/②两个远距区域的全分辨率裁剪层，按需加载、会话内内存去重、回看零重复传输。两条参考线的公开样本线型（`#16516c`、实线、`stroke-width=4`；① 上升 `／` 路径 `M32 380 L520 58`，② 下降 `＼` 路径 `M32 58 L520 380`）在所有层中精确保留。
- 支持交答案与「已交答案核对」面板；可选的本机演示学生账号仅用于提交署名。

**第二轮迭代（feature-2：完整解析入口 + 浏览器后退续答 + 题图改版核对）** 在上述基础上交付：

- 每题作答区有真实的「查看完整解析」入口（`<a id="analysis">` → `?key=<K>&analysis=1`，兼容附件样本 `?case=2&key=A19&analysis=1`），解析是浏览器历史中的独立文档页（`src/components/AnalysisView.tsx`）：A19 使用附件原样解析图 `lessons/analysis.svg`（1,084,163 B，SHA-256 `86b144a5…c77`，含两条参考线与 `analysis · A19` 标题）与五步解析；B19 有按题意绘制的比例分格解析图 `figure/b19-analysis.svg` 与公式步骤。解析页含 `#analysis-figure` / `#analysis-note` / `#back` 契约与跨标签改版通知。
- 浏览器后退（或从书签直达解析后返回）时，答题视图在首帧后**同步**恢复草稿正文（localStorage）、精确光标 `selectionStart/End` 与滚动位置（离开解析前写入 sessionStorage `wb:return-snapshot:<K>`；书写中节流写入 localStorage `wb:view-state:<K>`，`pagehide` 再 flush），实测恢复到可输入 **23–118 ms（≤350 ms 硬指标）**，焦点回到 `#answer`，键盘字符插入在恢复的光标处。
- 同版解析图由 `Cache-Control: public, max-age=86400`（`scripts/serve-dist.mjs` 与 `docker/nginx.conf` 一致）+ 浏览器缓存保证：同题三次往返中仅首次冷传输 1,084,163 B，后续打开 `PerformanceResourceTiming.transferSize=0`、CDP `encodedDataLength=0`（磁盘或内存缓存命中），**不重复完整传输同版解析图**。
- 题图换版核对沿用附件 `case=2` 的存储约定：`practice-revision:<K>`（出题人更正版本号，另一标签页点 `#revise` 或外部写入 +1，经 `storage` 事件 / BroadcastChannel / pageshow / 可见性多通道感知）、`practice-draft-version:<K>`（草稿基准版）、`wb:version-ack:<K>`（学生确认版），另有 `lessons/figure-versions.json` 轻量清单做服务端版本核对（实测往返 17–79 ms，后台进行、不阻塞输入）。返回发现草稿基准 < 当前版本时：旧草稿与光标原样保留、旧题图挂「旧版 vN」缎带、`#version-gate[data-gate-status="stale"]` 明示「当前答案尚未对新版核实」，`#submit` 禁用；学生可点 `#view-new-figure` 查看附件更正版 `lessons/geometry-v2.svg`，点 `#confirm`（确认继续答新版）后才解锁提交并把基准版本推进到当前版。
- 关闭标签后从浏览器最近关闭/Profile 恢复所依赖的同一套持久层验证通过：sessionStorage 精确快照随标签销毁后，应用由 localStorage 视图状态重建光标/滚动（实测 A19 caret=12、scroll=1028 与关闭前一致，27 ms 可输入；B19 caret=9、scroll=300），未改版草稿可编辑并真实提交，已改版 A19 恢复后提交仍被拦住。

专项验收脚本 `scripts/verify-analysis-back.mjs`（全新 Chromium 会话，S1 同题往返三次 / S2 另一标签页改版后后退 / S3 书签直达与冷热资源比较 / S4 两道同号题 A19+B19 连续解析后沿历史反向分别恢复 / S5 持久 Profile 关闭重开），产物 `reports/analysis-back-report.md` 与 `reports/analysis-back-metrics.json`；最近一次运行 **77/77 硬断言通过**（见第 5 节）。

---

## 1. 环境与快速开始

运行时：Node.js 22（本容器固定入口 `/opt/node-22/bin/node`、`/opt/node-22/bin/npm`，默认 PATH 已指向）；构建仅需 npm 依赖。验收脚本使用已预装的 Playwright Chromium（`~/.cache/ms-playwright/chromium-1255`）。

```sh
# 1) 安装依赖（npm 已配置 https://registry.npmmirror.com）
npm ci            # 或 npm install

# 2) 本地开发（Vite，http://127.0.0.1:5173）
npm run dev

# 3) 生产构建（prebuild 会先重新生成分层题图；产物在 dist/，base=./ 可放任意静态子路径）
npm run build

# 4) 零依赖静态托管 dist/（http://127.0.0.1:8770，请求日志写入 reports/server-requests.jsonl）
npm run serve
```

### Docker 一键启动（交付要求）

```sh
docker compose up --build
# 打开 http://127.0.0.1:8080 （compose 默认只绑定 127.0.0.1；平板局域网访问可把端口改为 "8080:8080"）
```

镜像为多阶段构建：`node:22-bookworm-slim` 执行 `npm ci && npm run build`，运行期用 `nginx:1.27-alpine` 托管 `dist/`（含 gzip、哈希资源一年 immutable 缓存、HTML no-cache、健康检查）。配置见 `Dockerfile`、`docker/nginx.conf`、`docker-compose.yml`。

> 说明：本验收隔离容器内没有 `docker` CLI 与 `/var/run/docker.sock`，因此 Docker 镜像未在该容器内实际构建；镜像内的构建步骤与本机已实际执行的 `npm ci` / `npm run build` 完全一致，静态产物与浏览器验收均在本机真实运行（见第 5 节）。

---

## 2. 测试账号

本应用是**纯前端静态练习册**，答题与草稿不依赖后端，验收脚本使用**空缓存匿名会话**，无需登录。

页头右上角「本机平板（免登录）」提供可选的演示学生切换（纯前端 mock，仅用于提交记录署名，不影响草稿键与验收）：

| 账号 | 口令 | 姓名 / 设备 |
| --- | --- | --- |
| `student01` | `workbook123` | 林小甲 · 平板 01 |
| `student02` | `workbook123` | 林小乙 · 平板 02 |

也可直接点账号卡片登录；「退出，回到本机平板模式」清除 `wb:student:v1`。

---

## 3. 入口与页面约定

- 常驻目录按钮（与样本同 id）：`#A7` 甲册第 7 题、`#A19` 甲册第 19 题、`#B19` 乙册第 19 题，按钮上有草稿/已交状态点。
- 首页目录大卡片 `[data-entry="A7|A19|B19"]` 与「册别 + 题号」直达表单（支持 甲7 / 甲19 / 乙19，裸题号 19 需配合册别——两册同号）。
- URL 直达（与附件样本约定一致）：
  - `http://127.0.0.1:8770/?key=B19` —— 直达乙册第 19 题文字题（性能验收入口）
  - `http://127.0.0.1:8770/?key=A19` —— 直达甲册第 19 题几何题
  - `http://127.0.0.1:8770/?key=A7` —— 甲册第 7 题
  - `?key=A19&analysis=1`（或附件同款 `?case=2&key=A19&analysis=1`）—— 直达该题**完整解析**页（书签入口；解析页 `#back` 回到 `?key=<K>` 答题页）
  - `?measure=1` —— 显示右下角实时测量面板（关键时间标记与题图字节），完整数据在 `window.__WB__`
- 关键 DOM 契约：`#heading`（题目标题）、`#prompt`（题干）、`#answer`（文本域，**无 disabled**）、`#submit`（交答案；改版未确认时 `disabled` 且带 `data-submit-locked="version"`）、`#message`（aria-live 状态）、`#diagram[data-figure-viewer]`（几何题图容器）、`[data-line-focus="1|2"]`、`[data-view="full|intersection"]`、`[data-review-panel]`。
- 解析/后退/改版契约（feature-2）：答题区 `a#analysis[data-analysis-entry]`（真实历史入口）、出题工具 `button#revise[data-revise]`；解析页 `[data-analysis-view]`、`img#analysis-figure[data-analysis-figure]`、`p#analysis-note`、`a#back`、`#analysis-revision-notice`；改版面板 `section#version-gate[data-gate-status="current|stale|confirmed"]`（含 `data-old-version/data-new-version`）、`#version-banner`、`#view-new-figure`、`button#confirm`；更正版题图 `[data-figure-viewer="a19-v2"][data-figure-state="ready"] img[data-figure-v2]`；恢复测量 `window.__WB_RETURN__.last = {key, via:"session-snapshot|local-view-state|none", selStart, selEnd, scrollY, inputReadyMs, navigationType}`；版本 API `window.__WB_VER__ = {getRevision, bumpRevision, verdict, manifest}`。
- 存储：草稿 `practice-draft:<KEY>`（纯文本）；提交镜像 `practice-submitted:<KEY> = "<KEY> | <答案>"`；完整提交历史 `wb:submissions:v1`；学生 `wb:student:v1`。feature-2 新增：版本 `practice-revision:<KEY>` / 草稿基准 `practice-draft-version:<KEY>` / 确认 `wb:version-ack:<KEY>`；恢复快照 `sessionStorage` 的 `wb:return-snapshot:<KEY>` 与跨关闭视图状态 `localStorage` 的 `wb:view-state:<KEY>`（含光标与滚动）；解析滚动记忆 `wb:analysis-scroll:<KEY>`；服务端版本清单 `public/lessons/figure-versions.json`。

---

## 4. 几何题图分层与流量预算

构建器 `scripts/build-figure-layers.mjs` 解析公开样本 `public/lessons/geometry.svg`（242 条每条 320 点的淡色波曲线 + 末尾两条参考线路径），确定性生成：

| 层 | 文件 | 实测字节 | 内容 / 何时请求 |
| --- | --- | --- | --- |
| 全图概览 | `public/figure/a19-overview.svg` | 132,532 | 背景 + 每 8 点抽稀的 242 条波线 + 两条精确参考线 + 样本标题；进入 A19 即加载，支撑「题图可辨」 |
| 参考线①明细 | `public/figure/a19-line-1.svg` | 432,943 | 窗口 `[300,0,260,200]`（右上，仅含 ① `／` 上臂）内**全分辨率**波线裁剪 + 线①原样路径；首次点「参考线①」才请求 |
| 参考线②明细 | `public/figure/a19-line-2.svg` | 398,427 | 窗口 `[0,0,260,200]`（左上，仅含 ② `＼` 上臂，与①窗口中心相距约 300 单位）；跳到远处第二条才请求 |
| 完整清晰基准 | `public/lessons/geometry.svg` | 1,084,162 | 公开样本原图（构建输入与预算标尺；应用正常流程不请求它） |

预算核对（构建器与验收脚本双重计算）：

- 首次只到达参考线①时累计题图资料 = 132,532 + 432,943 = **565,475 B = 完整清晰图的 52.2%**， ≤ 2/3 上限 **722,774 B** ✅
- 跳到线②新增 **398,427 B**；回看线①命中应用内 Promise 缓存，**0 新字节、0 新请求**。
- 运行期字节以 CDP `Network.dataReceived` 与浏览器 PerformanceObserver 双重采集；清单见 `public/figure/figure-manifest.json` 与 `src/data/figure-layers.generated.ts`（自动生成，勿手改）。

---

## 5. 验证方式与实测结论（均为实际执行结果）

一键验收（会先构建，再用**空缓存全新 Chromium Context + CDP 5 Mbps / 100ms** 跑五组场景）：

```sh
npm run acceptance
# 等价于：npm run build && node scripts/verify-e2e.mjs
# 产物：reports/verification-report.md（人读）、reports/metrics.json（原始数据）、
#       reports/screenshots/*.png（各阶段实际画面）、reports/server-requests.jsonl（服务端日志）
```

单独跑验收（需先 `npm run build`；可用 `VERIFY_PORT=8770` 改端口）：`npm run verify`。

feature-2 专项（解析入口 / 后退续答 / 改版核对 / 同号两题历史 / 关闭恢复）：

```sh
npm run verify:analysis     # 需先 npm run build；默认端口 8771，可用 AB_VERIFY_PORT 改
# 两套验收一起：npm run acceptance:all（build + 旧 39 断言 + 新 77 断言）
# 产物：reports/analysis-back-report.md、reports/analysis-back-metrics.json、
#       reports/screenshots/ab-*.png（26 张）、reports/analysis-server-requests.jsonl
```

最近一次专项运行（2026-12-10 最终轮，`node scripts/verify-analysis-back.mjs`，退出码 0）：**77/77 硬断言通过**；原五组验收 `scripts/verify-e2e.mjs` 在同一最终产物上复跑仍为 **39/39 通过**（`reports/verification-report.md`、`reports/metrics.json` 已刷新为最终代码的运行结果）。专项关键实测（本机静态托管、全新空缓存 Chromium Context、真实 `<a>` 导航与 `page.goBack()`；下表为最终轮数据）：

| 验收场景 | 要求 | 实测（最终轮） | 结论 |
| --- | --- | --- | --- |
| S1 同题 A19 往返三次，后退到可输入 | ≤ 350 ms | app 时钟 **23 / 36 / 34 ms**（墙钟 535/709/700）；焦点回 `#answer`；光标 10/18/26 与滚动 1028 逐位恢复；键盘 `Z` 插入在恢复光标处 | ✅ |
| S1 同版解析图重复传输 | 不得重复完整传输 | r1 冷传 `transferSize=1,084,463`（含响应头；CDP encoded 1,084,358）；r2/r3 `transferSize=0`、CDP `encodedDataLength=0`（本轮均磁盘缓存命中） | ✅ |
| S2 另一标签页改版后后退 | 旧稿保留、提交拦住、确认后可交 | `practice-revision:A19=2`；主标签解析页收到 v2 通知；后退草稿/光标 12/滚动 1028 恢复；`#version-gate=stale`、`#submit.disabled`；锁态 DOM click 无提交镜像；清单核对 **74 ms** 后台完成（后退可输入 23 ms）；查看 v2 仍锁；`#confirm` 后版本基准=2、解锁并真实提交（镜像 `A19 | …`，核对面板可见） | ✅ |
| S3 书签直达解析并返回 + 兼容入口 | 直达可用、后退恢复 | 书签 URL 直接打开解析（墙钟 469 ms）且解析图缓存 `transferSize=0`；真实后退可输入 **25 ms**；`?case=2&key=B19&analysis=1` 渲染 B19 解析，`#back` 保留 `case=2` | ✅ |
| S4 A19+B19 两道同号题连续解析后沿历史反向返回 | 两题草稿/光标分别恢复；改版只影响一题 | 历史链 4 条；仅 A19 rev=2、B19 无修订；反向① B19 光标 10/滚动 360 恢复（96 ms）、提交可用并真实提交；反向②回到 A19 解析（图仍在）；反向③ A19 光标 14/滚动 1028 恢复（83 ms）且 stale 拦截，确认后真实提交 | ✅ |
| S5 关闭标签 + Profile 恢复 | 未改版可编辑、已改版仍拦 | 持久 Profile 关主标签后重开 A19：stale 重新武装、旧稿逐字恢复、caret=12、滚动 1028 与关闭前实际位置一致、**29 ms** 可输入、`via=local-view-state`；sessionStorage 快照键为 0（确认需应用重建）；切到 B19：caret=9、滚动 300 恢复、可输入并真实提交 | ✅ |
| 浏览器保留 vs 应用重建 | 记录可恢复资料 | 浏览器/Profile 保留：localStorage 草稿/版本/视图状态、HTTP 缓存、（日常往返的）历史条目；标签关闭后丢失：sessionStorage 精确快照；应用重建：草稿文本首帧同步、光标/滚动由 `wb:view-state` 在 layout effect 恢复、改版判定同步 + 清单复核 | ✅ |

> 环境诚实说明：本容器内 Playwright 自带 Chromium 159 的 **headed 模式在 Xvfb 下启动即 SIGTRAP**（二进制直启与 Playwright 均复现，headless 正常），故 S5 用 `launchPersistentContext` 同 Profile 关闭标签后新建标签导航到关闭前最后 URL 验证恢复契约——与 Chromium「最近关闭的标签」恢复依赖同一套 Profile/localStorage/HTTP 缓存层；OS 级 Ctrl+Shift+T 加速器无法在该容器自动化。S1/S3/S4 的浏览器真实历史操作不受影响，全部使用真实 `goBack()`。详见 `reports/analysis-back-report.md` 第 8 节。

最近一次完整运行（2026-12-10，`npm run acceptance`，退出码 0）：**39/39 硬断言通过**。关键实测（app `performance.now()` 时钟，原点=导航开始；节流 625,000 B/s、RTT 100ms）：

| 验收项 | 要求 | 实测 | 结论 |
| --- | --- | --- | --- |
| 流程① 空缓存直达 `?key=B19`，打开→第一笔草稿实际保存 | ≤ 1.5 s | 答案框就绪 686 ms；**首笔保存 764 ms** | ✅ |
| 流程① 首写前/全程几何题图下载 | 不得完整下载未打开的题图 | 图相关请求 **0**、字节 **0**（B19 根本不挂载题图查看器，也无任何预取） | ✅ |
| 流程② 目录先写 B19 再点 A19：选择→答案可写 | 与题图可辨合计 ≤ 3 s | A19 答案可写延迟 **8 ms**（点击到标记）；答案框全程无 disabled | ✅ |
| 流程② 选择 A19→题图可辨 | ≤ 3 s | 概览层 132,532 B 到达并双 rAF 渲染标记 **355 ms** | ✅ |
| 线①首次能看清 | 记录时间/资料 | 点击→明细 ready **839 ms**；像素探针 slope=**−0.659**（理论 −322/488）判定 `slash`，6,430 个参考线色像素；累计 **565,475 B = 52.2%** ≤ 2/3 | ✅ |
| 跳到远处线② | 记录新增时间/资料 | 点击→ready **765 ms**（墙钟 1,356 ms）；新增 **398,427 B**；像素 slope=**+0.659** 判定 `backslash`，6,417 像素 | ✅ |
| 回看线①是否重复传输 | 不应重复 | 字节增量 **0**、请求增量 **0**、内存缓存命中标记 1 次 | ✅ |
| 流程③ A19 图尚在加载（人为延迟概览 1.5 s）时返回同号 B19 | 草稿/画面不串 | 切换时图状态=`loading`；返回后画面为乙册题干且无图；输入文本只写入 `practice-draft:B19`；预置的 A19 草稿原样保留；再回 A19 正确恢复 A19 草稿 | ✅ |
| 流程③ 自然竞态（不加延迟，纯节流）复测 | 同上 | 全部归属正确（r4 组 7 项断言全过） | ✅ |
| 对照轮：始终留 B19 连续写三次 | 记录空闲传输 | 三次保存标记 1,038 / 2,696 / 4,340 ms（相对导航）；每次写后 1.5 s 空闲窗口传输增量均为 **0 B**；刷新后恢复第三次内容；零几何请求 | ✅ |
| 草稿归属 / 已交核对 | 两题独立、可核对 | R2 中 B19、A19 草稿互相独立恢复；登录 `student01` 后两题提交均进入核对面板并带署名「林小甲」；`practice-submitted:*` 镜像正确 | ✅ |

三种操作的「浏览器实际画面 / 草稿归属 / 两次可写入时间 / 各阶段资料」逐项核对表与全部断言明细见 **`reports/verification-report.md`**；每阶段截图在 `reports/screenshots/`，其中关键证据：

- `r1-01-b19-written.png`：流程①文字题画面；
- `r2-02-a19-overview.png` / `r2-03-line1.png` / `r2-04-line2.png` / `r2-05-revisit-line1.png`：整图与两处参考线；
- `r2-07-review-both-submitted.png`：两题已交答案核对；
- `r3_race_loading-02-b19-after-return.png`：加载中返回 B19 后的正确画面（与旧版 `baseline-old-race3-bug.png` 形成对照）；
- `r0-02-control-reload-restore.png`：三次连写后刷新恢复。

### 手工验证建议（与自动化同路径）

```sh
npm run build && npm run serve     # 或 docker compose up --build
# Chromium DevTools：Network 节流选 5 Mbps / RTT 100ms，勾选 Disable cache（或用隐身窗口）
# 1) 打开 /?key=B19，立即输入 —— 状态栏应在 1.5s 内出现“草稿已自动保存 · B19”，Network 无 figure/ 请求
# 2) 点目录“甲册第 19 题” —— 约 0.4s 内概览可辨、答案框可写；点“参考线①/②”观察按需请求与字节
# 3) A19 加载中点“乙册第 19 题”快速切回 —— 输入只进 B19；可在 Application→Local Storage 核对两个键
```

---

## 6. 旧版缺陷复现（附件样本，已实际执行）

附件 `/task-input/fixture.zip` 解包在工作区 `.fixture/`（题目环境附件，不参与本交付构建，已在 `.dockerignore` 排除）。按其 README 运行旧宿主 `python sample_host.py`（8765，对 `geometry.svg` 额外加 220 ms 延迟）与旧 `release/`，在相同节流 + 预置两个草稿下，用 Playwright 确定性复现了串题：最终画面标题/题干是「乙册第 19 题」，答案框却是 `甲册A19迟到草稿-串题铁证`，页面还插入了 A19 几何图（`reports/screenshots/baseline-old-race3-bug.png`，结构化记录 `reports/baseline-old-defect.json`）。本交付的验收脚本 R3/R4 以同样的竞态模式验证新实现不再出现该问题。

---

## 7. 工程结构

```
.
├── Dockerfile / docker-compose.yml / docker/nginx.conf   # 一键容器化静态发布
├── package.json / package-lock.json / tsconfig.json / vite.config.ts / index.html
├── scripts/
│   ├── build-figure-layers.mjs   # 公开样本 SVG → 概览 + 两参考线分层 + 清单/TS 元数据
│   ├── serve-dist.mjs            # 零依赖静态服务器（MIME/缓存头/JSONL 请求日志）
│   ├── verify-e2e.mjs            # Playwright 五组验收 + 报告生成（39 断言）
│   └── verify-analysis-back.mjs  # feature-2 专项：解析/后退/改版/同号两题/关闭恢复（77 断言）
├── public/
│   ├── lessons/{A7,A19,B19}.json # 与附件一致的题库
│   ├── lessons/geometry.svg      # 公开样本完整清晰题图（字节级原样，预算标尺）
│   ├── lessons/analysis.svg      # 附件完整解析图（feature-2，字节级原样）
│   ├── lessons/geometry-v2.svg   # 附件出题人更正版题图（改版核对用）
│   ├── lessons/figure-versions.json # 题图/解析图版本清单（改版检查）
│   └── figure/                  # 生成的分层 SVG + figure-manifest.json + b19-analysis.svg
├── src/
│   ├── main.tsx / App.tsx / styles.css
│   ├── data/lessons.ts                      # 题库元数据、题号解析、演示账号
│   ├── data/analysis.ts                     # 各题完整解析内容 + 解析/答题 URL 构造
│   ├── data/figure-layers.generated.ts      # 分层字节元数据（生成）
│   ├── lib/{metrics,storage,route,useStoreTick}.ts
│   ├── lib/version.ts                       # 题图版本/跨标签改版信号/确认门禁/清单核对
│   ├── lib/return-state.ts                  # 光标/滚动快照、session+local 双层恢复与计时
│   └── components/{Catalog,QuestionView,AnalysisView,FigureViewer,ReviewPanel,StudentMenu,MeasurePanel}.tsx
└── reports/                    # 两套验收报告、metrics、ab-*/r* 截图、旧版对照证据
```

技术栈：React 19.1 + TypeScript 5.9（strict）+ Vite 6.3；无路由/UI 框架等额外运行时依赖，feature-2 后产物 JS 238.6 KB（gzip 77.2 KB）、CSS 18.4 KB（gzip 4.6 KB）。
