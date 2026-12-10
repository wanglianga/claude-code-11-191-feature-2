# 平板数学练习册 · 端到端验收报告

- 生成时间：2026-12-10T19:52:19.682Z
- 被测地址：http://127.0.0.1:8770（`npm run build` 产物 dist/，零依赖静态服务器 scripts/serve-dist.mjs）
- 浏览器：空缓存全新 BrowserContext + Playwright Chromium（/home/node/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome）
- 网络条件：CDP `Network.emulateNetworkConditions`，下行 5 Mbps（625000 B/s）、往返延迟 100ms
- 完整清晰题图基准：公开样本 `lessons/geometry.svg` = **1,084,162 B**；2/3 预算 = **722,774 B**
- 硬断言：**39/39 通过**；总体结论：✅ 全部通过

## 一、三类操作核对总表

| 操作 | 浏览器实际画面 | 草稿归属 | 可写入时间 | 各阶段题图资料 |
| --- | --- | --- | --- | --- |
| ① 只答文字题（直达 ?key=B19） | 乙册第 19 题；无题图查看器；截图 r1-01 | B19 键=所写文本，A19 键不存在 | answer:ready 754ms；**首笔保存 900ms（限 1500）** | 几何请求 0 个、0 B（零下载） |
| ② 目录先文字后几何 | B19 文字题写入 → A19 概览/线①/线②/回看；截图 r2-01…r2-07 | B19 与 A19 草稿分别恢复，提交到核对面板并署名林小甲 | B19 首存 966ms；A19 可写延迟 14ms；**A19 题图可辨 354ms（限 3000）** | 概览 132532B → 线①后累计 565475B（52.2% ≤66.7%）→ 线②新增 398427B；回看线①新增 0B |
| ③ 题图加载中返回同号文字题 | 切换时图状态=loading；返回后画面为 B19 且无图；截图 r3-01…03 | B19=新输入；A19 预置草稿原样；再回 A19 恢复 A19 草稿 | B19 答案框始终未禁用 | 被延迟的概览续体卸载后不写入当前视图（架构取消令牌 + 按题重挂载） |
| ④ 自然竞态复测（无人工延迟） | 同③，截图 r4-* | 全部归属正确 | 答案框全程可写 | 同上 |
| 对照轮：留 B19 连续写三次 | r0-01 三次内容；r0-02 刷新恢复 | 第三次内容持久化，刷新后一致 | 三次保存标记 1219/2871/4513 ms；首存 1219ms | 三次写入后空闲增量 [0,0,0] B（全 0）；零几何请求 |

## 二、几何参考线分层测量（流程②）

公开样本 `geometry.svg` 中两条可辨参考线均为 `#16516c` 实线、`stroke-width=4`：
- 线①「上升 ／」路径 `M32 380 L520 58`，远距查看窗 R1=`[300,0,260,200]`（右上臂）；
- 线②「下降 ＼」路径 `M32 58 L520 380`，远距查看窗 R2=`[0,0,260,200]`（左上臂），与 R1 中心相距约 300 个用户单位。

| 阶段 | 耗时（app 性能时钟） | 新增线路字节 | 累计题图字节 | 占完整清晰图 | 像素朝向核对 |
| --- | --- | --- | --- | --- | --- |
| 进入 A19 → 全图概览可辨 | 354 ms（点击到标记） | 132532 | 132532 | 12.2% | 两条线在概览中均为精确矢量路径 |
| 首次到达线①并清晰 | 902 ms（点击→明细 ready） | 432943 | 565475 | **52.2%**（预算 66.7%） | slope=-0.659 → slash，pass=true，暗像素 6430 |
| 跳到远处线②并清晰 | 764 ms（墙钟 1407ms） | 398427 | 963902 | 88.9% | slope=0.659 → backslash，pass=true |
| 回看线① | 立即（内存缓存命中标记 1 次） | 0 | 不变 | — | 无新请求（请求数增量 0） |

## 三、硬断言清单

- ✅ **R1 打开到第一笔草稿实际保存 ≤1500ms**：`{"firstSaveMs":900,"answerReadyMs":754,"wallFillMs":3827}`
- ✅ **R1 文字题答案框未被禁用**：`{"heading":"乙册第 19 题","prompt":"写出一个与给定条件相符的比例，并解释理由。","answer":"流程一·只答文字题：3∶5 = 6∶10，两个比的比值都是 3/5，前后项单位一致。","answerDisabled":false,"message":"草稿已自动保存 · B19 · 19:52:21","figureViewer":false}`
- ✅ **R1 首写前/全程几何题图未发起任何下载**：`{"geometryRequests":0,"idleFigureBytes":0}`
- ✅ **R1 画面确为乙册第19题文字题且无题图查看器**：`{"heading":"乙册第 19 题","prompt":"写出一个与给定条件相符的比例，并解释理由。","answer":"流程一·只答文字题：3∶5 = 6∶10，两个比的比值都是 3/5，前后项单位一致。","answerDisabled":false,"message":"草稿已自动保存 · B19 · 19:52:21","figureViewer":false}`
- ✅ **R1 草稿写入 B19 专属键且内容一致**：`{"draftB19":"流程一·只答文字题：3∶5 = 6∶10，两个比的比值都是 3/5，前后项单位一致。"}`
- ✅ **R1 提交后镜像键与核对面板可见**：`{"message":"已交答案 · B19（署名：本机学生）· 可在下方“已交答案核对”中查看","reviewHasB19":true,"mirror":"B19 | 流程一·只答文字题：3∶5 = 6∶10，两个比的比值都是 3/5，前后项单位一致。"}`
- ✅ **R0 三次写入均产生保存标记且时间递增**：`[1219,2871,4513]`
- ✅ **R0 三次写入后 localStorage 为第三次内容**：`{"tail":" 4∶6 = 6∶9，比值都是 2/3。"}`
- ✅ **R0 每次首写后的空闲传输为 0 字节（无轮询/无预取）**：`[{"write":1,"idleWireDelta":0},{"write":2,"idleWireDelta":0},{"write":3,"idleWireDelta":0}]`
- ✅ **R0 刷新后草稿恢复为第三次内容**：`{"restoredTail":" 4∶6 = 6∶9，比值都是 2/3。"}`
- ✅ **R0 对照轮同样零几何题图请求**
- ✅ **R2 目录阶段只在 B19 文字题：零题图分层请求**：`{"figureReqs":0}`
- ✅ **R2 点选 A19 后答案框可写（无 disabled）**：`{"a19WritableDeltaMs":14,"wallMs":403}`
- ✅ **R2 选择几何题→题图可辨 ≤3000ms**：`{"discernibleDeltaMs":354,"baseBytes":132532}`
- ✅ **R2 题图分层仅在进入 A19 后请求**：`{"figureReqs":1}`
- ✅ **R2 首处参考线①像素朝向为 /（slash）**：`{"ok":true,"darkPixels":6430,"slope":-0.659,"orientation":"slash","expected":"slash","pass":true}`
- ✅ **R2 首次到达线①累计题图资料 ≤ 完整清晰原图 2/3**：`{"stageAtLine1Bytes":565475,"budget":722774,"ratio":0.5216,"overviewBytes":132532,"line1Bytes":432943}`
- ✅ **R2 远处第二条参考线②像素朝向为 \（backslash）**：`{"ok":true,"darkPixels":6417,"slope":0.659,"orientation":"backslash","expected":"backslash","pass":true}`
- ✅ **R2 跳到线②新增资料量为 line-2 分层且 >0**：`{"addedBytes":398427,"clearDeltaMs":764,"wallMs":1407}`
- ✅ **R2 回看线①不重复传输（0 新增字节、0 新请求、命中内存缓存标记）**：`{"wireDelta":0,"reqDelta":0,"cachedMarks":1}`
- ✅ **R2 从几何切回 B19 恢复的是先写的文字草稿（归属正确）**：`{"valueTail":" 4，写成 2∶4 = 1∶2，比值是 1/2。"}`
- ✅ **R2 A19 草稿独立保留且未被 B19 覆盖**：`{"a19Tail":"；①／与②＼都是深青实线、线宽一致，需分别辨认。"}`
- ✅ **R2 再进 A19 恢复几何草稿**：`{"tail":"；①／与②＼都是深青实线、线宽一致，需分别辨认。"}`
- ✅ **R2 核对面板含 B19 已交答案与署名**：`{"student":"{\"id\":\"student01\",\"name\":\"林小甲\",\"device\":\"平板 01\"}"}`
- ✅ **R2 核对面板含 A19 已交几何答案与署名**：`{"mirrorA19":"A19 | 甲册几何作答：点 P 是两条参考线的交点（约图中中央 276,219"}`
- ✅ **r3_race_loading 返回后画面是乙册文字题且无几何题图**：`{"heading":"乙册第 19 题","answer":"加载中返回乙册后新输入：这份草稿必须归属 B19","answerDisabled":false,"message":"草稿已自动保存 · B19 · 19:52:43","figureViewer":false,"diagramImg":false}`
- ✅ **r3_race_loading 答案框内容是 B19 新输入，未被 A19 迟到草稿填入**：`{"answer":"加载中返回乙册后新输入：这份草稿必须归属 B19"}`
- ✅ **r3_race_loading localStorage B19=新草稿、A19 预置草稿原样未被串改**：`{"draftB19":"加载中返回乙册后新输入：这份草稿必须归属 B19","draftA19":"甲册A19预置草稿-串题检测-绝不能出现在乙册"}`
- ✅ **r3_race_loading B19 答案框始终可写**
- ✅ **r3_race_loading 再回 A19 恢复的是 A19 自己的预置草稿**：`{"value":"甲册A19预置草稿-串题检测-绝不能出现在乙册"}`
- ✅ **r3_race_loading 再回 A19 题图分层正常渲染**
- ✅ **r3_race_loading 全部 settle 后 B19 草稿仍归属 B19**
- ✅ **r4_race_natural 返回后画面是乙册文字题且无几何题图**：`{"heading":"乙册第 19 题","answer":"加载中返回乙册后新输入：这份草稿必须归属 B19","answerDisabled":false,"message":"草稿已自动保存 · B19 · 19:52:49","figureViewer":false,"diagramImg":false}`
- ✅ **r4_race_natural 答案框内容是 B19 新输入，未被 A19 迟到草稿填入**：`{"answer":"加载中返回乙册后新输入：这份草稿必须归属 B19"}`
- ✅ **r4_race_natural localStorage B19=新草稿、A19 预置草稿原样未被串改**：`{"draftB19":"加载中返回乙册后新输入：这份草稿必须归属 B19","draftA19":"甲册A19预置草稿-串题检测-绝不能出现在乙册"}`
- ✅ **r4_race_natural B19 答案框始终可写**
- ✅ **r4_race_natural 再回 A19 恢复的是 A19 自己的预置草稿**：`{"value":"甲册A19预置草稿-串题检测-绝不能出现在乙册"}`
- ✅ **r4_race_natural 再回 A19 题图分层正常渲染**
- ✅ **r4_race_natural 全部 settle 后 B19 草稿仍归属 B19**

## 四、截图证据（reports/screenshots/）

- ![r2-02-a19-overview.png](screenshots/r2-02-a19-overview.png)
- ![r2-03-line1.png](screenshots/r2-03-line1.png)
- ![r2-04-line2.png](screenshots/r2-04-line2.png)
- ![r2-05-revisit-line1.png](screenshots/r2-05-revisit-line1.png)
- ![r2-07-review-both-submitted.png](screenshots/r2-07-review-both-submitted.png)
- ![r3_race_loading-01-a19-loading.png](screenshots/r3_race_loading-01-a19-loading.png)
- ![r3_race_loading-02-b19-after-return.png](screenshots/r3_race_loading-02-b19-after-return.png)
- ![r3_race_loading-03-a19-settled.png](screenshots/r3_race_loading-03-a19-settled.png)
- ![r4_race_natural-01-a19-loading.png](screenshots/r4_race_natural-01-a19-loading.png)
- ![r4_race_natural-02-b19-after-return.png](screenshots/r4_race_natural-02-b19-after-return.png)
- ![r4_race_natural-03-a19-settled.png](screenshots/r4_race_natural-03-a19-settled.png)
- ![r1-01-b19-written.png](screenshots/r1-01-b19-written.png)
- ![r1-02-b19-submitted-review.png](screenshots/r1-02-b19-submitted-review.png)
- ![r0-01-control-three-writes.png](screenshots/r0-01-control-three-writes.png)
- ![r0-02-control-reload-restore.png](screenshots/r0-02-control-reload-restore.png)
- ![r2-00-catalog-home.png](screenshots/r2-00-catalog-home.png)
- ![r2-01-b19-text-first.png](screenshots/r2-01-b19-text-first.png)
- ![r2-02-a19-overview-stage.png](screenshots/r2-02-a19-overview-stage.png)
- ![r2-03-line1-stage.png](screenshots/r2-03-line1-stage.png)
- ![r2-04-line2-stage.png](screenshots/r2-04-line2-stage.png)

## 五、旧版缺陷对照（在附件样本上实测复现）

用附件 `.fixture` 的 `sample_host.py`（geometry.svg 额外 220ms 延迟）与旧 `release/`，在相同 5Mbps/100ms 节流、预置 `practice-draft:A19=甲册A19迟到草稿-串题铁证` 下：
- 打开 `?key=A19`，待 A19 题面渲染（答案框仍 disabled）后立即点 `#B19`；
- 旧版 `open()` 对所有题都 `await fetchDiagram("geometry.svg")`（硬编码），导致乙册文字题答案框被 1.08MB 题图下载阻塞约 3 秒（题干已读得见、答案框不能操作）；
- 题图续体在 `image.decode()` 后缺少代际校验，A19 迟来续体把共享 `#answer` 的值覆盖为 A19 草稿、并把 A19 题图插入当前 B19 页面；实测最终画面：标题「乙册第 19 题」+ 乙册题干，答案框却是「甲册A19迟到草稿-串题铁证」，题图 alt=「第 19 题的参考线和曲线图」（证据截图 `/tmp/shots/old-race3-bug.png`，已留存于验收环境）。
- 本交付的修复：按题 key 重挂载视图 + 草稿同步按键恢复 + 所有异步续体取消令牌/卸载守卫 + 题图分层按需加载且绝不阻塞答案框。
- 旧版串题实测截图已归档：`reports/screenshots/baseline-old-race3-bug.png`；复现脚本思路见 README「旧版缺陷复现」。
