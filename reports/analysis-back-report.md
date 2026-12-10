# 解析入口与浏览器后退续答 · 专项验收报告（feature-2）

- 生成时间：2026-12-10T19:51:15.841Z
- 被测地址：http://127.0.0.1:8771（`npm run build` 产物 dist/，scripts/serve-dist.mjs 静态托管）
- 浏览器：全新 Chromium 会话 · Playwright Chromium（/home/node/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome）· Node v22.14.0
- 操作真实性：解析入口为真实 `<a href>` 导航；返回使用 `page.goBack()` 真实历史；书签场景用直接 URL 导航；S5 使用持久化 Profile 关闭/重开。
- 硬断言：**77/77 通过**；总体：✅ 全部通过

## 1. 同题往返三次（S1，A19）

| 轮次 | 草稿 | 光标恢复(期望→实际) | 滚动(期望→实际) | 可输入耗时(app) | 恢复来源 | 解析图传输 |
| --- | --- | --- | --- | --- | --- | --- |
| r1 | ✅ | 10→10 ✅ | 1028→1028 ✅ | **23 ms**（墙钟 535） ≤350 ✅ | session-snapshot | transferSize=1084463，cache=false，耗时 13ms（冷） |
| r2 | ✅ | 18→18 ✅ | 1028→1028 ✅ | **36 ms**（墙钟 709） ≤350 ✅ | session-snapshot | transferSize=0，cache=true，耗时 2ms（热） |
| r3 | ✅ | 26→26 ✅ | 1028→1028 ✅ | **34 ms**（墙钟 700） ≤350 ✅ | session-snapshot | transferSize=0，cache=true，耗时 0ms（热） |

- 三次后退均在 350ms 内恢复到可输入（app `performance.now()` 时钟，原点=恢复文档导航起点），焦点回到 `#answer`，光标偏移与离开前快照逐位一致。
- 解析图 `lessons/analysis.svg`（1,084,163 B，附件原样 SHA-256 `86b144a5…c77`）：r1 冷传输完整字节（CDP encodedDataLength≈1,084,358 含响应头）；r2/r3 的 Performance `transferSize=0`，CDP `loadingFinished.encodedDataLength=0`（r2 命中内存缓存 `fromDiskCache=false`、r3 命中磁盘缓存 `fromDiskCache=true`，跨轮次缓存层级由浏览器决定），**往返中没有重复完整传输同版解析图**。服务端对 `.svg` 发送 `Cache-Control: public, max-age=86400`（serve-dist 与 nginx 一致）。

## 2. 另一标签页改版后后退（S2）

- 第二标签页点击 `#revise` 后 `practice-revision:A19=2`；出题人标签自身即进入 stale 锁定；主标签解析页出现跨标签通知（`出题人已在另一标签页更正本题题图（当前版本 v2）。返回答题页后，你的旧草稿将保留供查看， 并需确认已核对新版题图才能继续提交。`）。
- 后退恢复：草稿一致、光标 12→12、滚动 1028→1028；提交禁用=true（gate=stale）；横幅：`出题人已在另一标签页更正《A19》的题图。你刚才的草稿（基于旧版 v1） 已原样保留在下方答案框中供查看；在确认核对新版题图之前，「交答案」保持锁定，不会把旧稿当作新版答案提交。`
- 改版检查等待：本地判定同步（stale/current=2）；服务端 `figure-versions.json` 清单往返 **74 ms**（checkMs / 资源 duration），该检查在后台进行，不阻塞答案框与光标恢复（后退可输入 23 ms）。
- 点「查看新版题图」加载 `geometry-v2.svg` 后提交仍锁定；点 `#confirm` 后 `practice-draft-version/ack=2`、提交解锁；真实提交镜像：`A19 | S1同题往返草稿：甲册A19，点P是两条参考线交点，约(276,219)；①／斜率约-0.66，②＼斜率约+0.66。`。

## 3. 书签直达解析与冷/热比较（S3）

- 书签式直接导航 `?key=A19&analysis=1` 打开解析（墙钟 469 ms），解析图资源：{"url":"/lessons/analysis.svg","transferSize":0,"encodedBodySize":1084163,"durationMs":2,"fromCache":true}。
- 真实后退返回：可输入 25 ms（墙钟 682），via=session-snapshot。

| 打开方式 | transferSize(B) | 资源耗时(ms) | 缓存命中 |
| --- | --- | --- | --- |
| 冷开解析（S1-r1，空缓存） | 1084463 | 13 | false |
| 返回再开 #1（S1-r2/r3、S3 书签） | 0 | 2 | true |
| 返回再开 #2（S1-r2/r3、S3 书签） | 0 | 0 | true |
| 返回再开 #3（S1-r2/r3、S3 书签） | 0 | 2 | true |

- 附件兼容入口 `?case=2&key=B19&analysis=1`：渲染「乙册第 19 题 · 完整解析」，note=解析图已打开 · B19，#back=/?case=2&key=B19。

## 4. 两道同号题连续解析 + 历史反向返回（S4）

- 历史链：A19 答题 → A19 解析 →（顶部目录 pushState）B19 答题 → B19 解析；B19 解析时 history.length=5。
- 改版只发生在 A19：revisions={"A19":"2","B19":null}；B19 解析页按题订阅，无误报。

| 反向返回步骤 | 题 | 草稿 | 光标(期望→实际) | 滚动(期望→实际) | 可输入ms | 提交 |
| --- | --- | --- | --- | --- | --- | --- |
| ① goBack | 后一题 B19 | ✅ | 10→10 | 360→360 | 96 | 可用并真实提交 ✅ |
| ② goBack | 前一题 A19 解析 | — | — | — | — | 解析图仍在（缓存 transferSize=0） |
| ③ goBack | 前一题 A19 答题 | ✅旧稿 | 14→14 | 1028→1028 | 83 | 改版锁定 → 确认后真实提交 ✅ |

## 5. 关闭标签后恢复（S5）：浏览器保留了什么 / 应用重建了什么

- 机制：launchPersistentContext(同 Profile) + 关闭主标签 + 新建标签导航到关闭前最后 URL；headed Ctrl+Shift+T 在本容器不可用（见报告局限）

| 资料类别 | 浏览器/Profile 是否保留 | 恢复来源 | 结论 |
| --- | --- | --- | --- |
| 草稿正文 `practice-draft:A19/B19` | 保留（localStorage，Profile 持久） | 应用首帧同步读取 | 文本逐字恢复 ✅ |
| 改版信号 `practice-revision:A19` / 草稿版本 | 保留 | 启动同步判定 | A19 恢复即 stale、提交仍拦 ✅ |
| 光标/滚动 `wb:view-state:*` | 保留（localStorage 节流快照 + pagehide flush） | 应用 layout effect 重建 selection/scroll | caret 12/9 逐位恢复；滚动按关闭前实际位置重建（A 恢复后 1028、B 300） |
| 同标签精确快照 `wb:return-snapshot:*`（sessionStorage） | **标签关闭后不保留**（恢复页 sessionStorage 键数=0） | 降级用 localStorage 视图状态 | 由应用重建，via=local-view-state |
| 浏览器历史条目 | 新建恢复页 history.length=2（手动重开 URL 路径）；日常后退场景由真实 history 保留 | S1/S4 已用真实 goBack 验证 | 历史操作真实性见 S1/S4 |
| HTTP 缓存中的同版解析图/题图 | 保留在 Profile 缓存 | 浏览器缓存 | 往返零完整传输（S1 已量化） |

恢复页 localStorage 明细：
  - `wb:analysis-scroll:A19`：1 B（1 字符）
  - `practice-draft:B19`：93 B（40 字符）
  - `practice-draft-version:B19`：1 B（1 字符）
  - `wb:analysis-scroll:B19`：3 B（3 字符）
  - `practice-draft:A19`：99 B（46 字符）
  - `practice-revision:A19`：1 B（1 字符）
  - `wb:draft-meta:B19`：52 B（52 字符）
  - `wb:view-state:A19`：120 B（120 字符）
  - `wb:view-state:B19`：117 B（117 字符）
  - `practice-draft-version:A19`：1 B（1 字符）
  - `wb:draft-meta:A19`：52 B（52 字符）

- A19 恢复：gate=stale，submitDisabled=true，caret=[12,12]，scrollY=1028，新鲜文档恢复可输入 29 ms（via=local-view-state）。
- B19 在恢复页内经顶部目录进入（同文档 pushState 重挂载）：草稿一致=true，caret=[9,9]，scrollY=300（持久化 300），gate=current，提交可用并已真实提交。

## 6. 硬断言清单

- ✅ **S1-r1 后退后草稿文本一致**：`{"len":59}`
- ✅ **S1-r1 光标恢复到离开位置（10-10）**：`{"expected":[10,10],"actual":[10,10]}`
- ✅ **S1-r1 阅读滚动位置恢复（期望≈1028）**：`{"expectedScrollY":1028,"actualScrollY":1028}`
- ✅ **S1-r1 后退恢复到可输入 ≤350ms（app 时钟）**：`{"inputReadyMs":23,"wallMs":535,"navType":"back_forward","via":"session-snapshot"}`
- ✅ **S1-r1 恢复来源为同标签 session 精确快照**：`{"via":"session-snapshot"}`
- ✅ **S1-r1 未改题时提交按钮保持可用、无改版锁定**：`{"value":"S1同题往返草稿：甲册A19，点P是两条参考线交点，约(276,219)；①／斜率约-0.66，②＼斜率约+0.66。","selStart":10,"selEnd":10,"scrollY":1028,"active":"answer","submitDisabled":false,"gate":"current","historyLength":3}`
- ✅ **S1-r1 恢复后可立即键盘输入（焦点在答案框，Z 插入在恢复光标处）**：`{"caret":10,"beforeLen":59,"afterLen":60,"active":"answer"}`
- ✅ **S1-r1 首次冷开解析图完整传输约 1,084,163 B**：`{"transferSize":1084463,"cdpWire":1084163,"fromCache":false,"status":200}`
- ✅ **S1-r2 后退后草稿文本一致**：`{"len":59}`
- ✅ **S1-r2 光标恢复到离开位置（18-18）**：`{"expected":[18,18],"actual":[18,18]}`
- ✅ **S1-r2 阅读滚动位置恢复（期望≈1028）**：`{"expectedScrollY":1028,"actualScrollY":1028}`
- ✅ **S1-r2 后退恢复到可输入 ≤350ms（app 时钟）**：`{"inputReadyMs":36,"wallMs":709,"navType":"back_forward","via":"session-snapshot"}`
- ✅ **S1-r2 恢复来源为同标签 session 精确快照**：`{"via":"session-snapshot"}`
- ✅ **S1-r2 未改题时提交按钮保持可用、无改版锁定**：`{"value":"S1同题往返草稿：甲册A19，点P是两条参考线交点，约(276,219)；①／斜率约-0.66，②＼斜率约+0.66。","selStart":18,"selEnd":18,"scrollY":1028,"active":"answer","submitDisabled":false,"gate":"current","historyLength":3}`
- ✅ **S1-r2 恢复后可立即键盘输入（焦点在答案框，Z 插入在恢复光标处）**：`{"caret":18,"beforeLen":59,"afterLen":60,"active":"answer"}`
- ✅ **S1-r2 第 2 次开解析图不重复完整传输（Performance transferSize=0）**：`{"url":"/lessons/analysis.svg","transferSize":0,"encodedBodySize":1084163,"durationMs":2,"fromCache":true}`
- ✅ **S1-r2 第 2 次解析图 CDP 零完整编码字节（磁盘/内存缓存命中）**：`{"fromCache":true,"cdpWireChunks":1084163,"encoded":0,"status":200}`
- ✅ **S1-r3 后退后草稿文本一致**：`{"len":59}`
- ✅ **S1-r3 光标恢复到离开位置（26-26）**：`{"expected":[26,26],"actual":[26,26]}`
- ✅ **S1-r3 阅读滚动位置恢复（期望≈1028）**：`{"expectedScrollY":1028,"actualScrollY":1028}`
- ✅ **S1-r3 后退恢复到可输入 ≤350ms（app 时钟）**：`{"inputReadyMs":34,"wallMs":700,"navType":"back_forward","via":"session-snapshot"}`
- ✅ **S1-r3 恢复来源为同标签 session 精确快照**：`{"via":"session-snapshot"}`
- ✅ **S1-r3 未改题时提交按钮保持可用、无改版锁定**：`{"value":"S1同题往返草稿：甲册A19，点P是两条参考线交点，约(276,219)；①／斜率约-0.66，②＼斜率约+0.66。","selStart":26,"selEnd":26,"scrollY":1028,"active":"answer","submitDisabled":false,"gate":"current","historyLength":3}`
- ✅ **S1-r3 恢复后可立即键盘输入（焦点在答案框，Z 插入在恢复光标处）**：`{"caret":26,"beforeLen":59,"afterLen":60,"active":"answer"}`
- ✅ **S1-r3 第 3 次开解析图不重复完整传输（Performance transferSize=0）**：`{"url":"/lessons/analysis.svg","transferSize":0,"encodedBodySize":1084163,"durationMs":0,"fromCache":true}`
- ✅ **S1-r3 第 3 次解析图 CDP 零完整编码字节（磁盘/内存缓存命中）**：`{"fromCache":true,"cdpWireChunks":1084163,"encoded":0,"status":200}`
- ✅ **S2 另一标签页点 #revise 后 practice-revision:A19=2**：`{"authorRev":"2"}`
- ✅ **S2 出题人标签页自身也进入改版锁定（跨标签版本通道生效）**：`{"authorGate":"stale","authorSubmitLocked":true}`
- ✅ **S2 学生查看解析期间收到另一标签页改版通知（v2）**：`{"noticeText":"出题人已在另一标签页更正本题题图（当前版本 v2）。返回答题页后，你的旧草稿将保留供查看， 并需确认已核对新版题图才能继续提交。"}`
- ✅ **S2 改版后后退仍恢复旧草稿文本（保留供查看）**：`{"tail":"斜率约-0.66，②＼斜率约+0.66。"}`
- ✅ **S2 改版后后退恢复旧光标**：`{"expected":[12,12],"actual":[12,12]}`
- ✅ **S2 改版后后退恢复阅读位置**：`{"expected":1028,"actual":1028}`
- ✅ **S2 明确提示答案未对新版核实（标题含 v1→v2 与未核实，横幅说明锁定）**：`{"status":"stale","oldV":"1","newV":"2","title":"⚠️ 题图已换版（v1 → v2），当前答案尚未对新版核实","banner":"出题人已在另一标签页更正《A19》的题图。你刚才的草稿（基于旧版 v1） 已原样保留在下方答案框中供查看；在确认核对新版题图之前，「交答案」保持锁定，不会把旧稿当作新版答案提交。","ribbon":"旧版题图 v1 · 草稿基于此版，新版待核对","check":"版本核对：本机修订 v2 · 服务端清单 v1 · 清单往返 74 ms · 判定来源 combined","viewNewExists":true,"confirmExists":true}`
- ✅ **S2 旧版题图挂出旧版标记（未静默恢复旧画面）**：`{"ribbon":"旧版题图 v1 · 草稿基于此版，新版待核对"}`
- ✅ **S2 提交按钮错误恢复为可用的缺陷已修复：提交禁用且带锁定标记**：`{"value":"S1同题往返草稿：甲册A19，点P是两条参考线交点，约(276,219)；①／斜率约-0.66，②＼斜率约+0.66。","selStart":12,"selEnd":12,"scrollY":1028,"active":"answer","submitDisabled":true,"gate":"stale","historyLength":3}`
- ✅ **S2 锁定态下尝试提交不会写入提交镜像**：`{"mirrorBefore":null,"mirrorAfterLocked":null}`
- ✅ **S2 改版判定先由本地修订同步给出（不等待网络）**：`{"key":"A19","phase":"local","stale":true,"current":2}`
- ✅ **S2 服务端版本清单核对完成且结果一致**：`{"events":[{"key":"A19","phase":"local","stale":true,"current":2},{"key":"A19","phase":"manifest","stale":true,"current":2,"checkMs":74,"source":"combined"}],"manifest":[{"transferSize":1649,"durationMs":15}]}`
- ✅ **S2 「查看新版题图」加载 geometry-v2.svg**：`{"src":"lessons/geometry-v2.svg","complete":true,"naturalW":560,"submitDisabled":true,"gate":"stale"}`
- ✅ **S2 仅查看新版而未确认时提交仍锁定**：`{"src":"lessons/geometry-v2.svg","complete":true,"naturalW":560,"submitDisabled":true,"gate":"stale"}`
- ✅ **S2 点 #confirm 后状态 confirmed、提交解锁、版本基准推进到 2**：`{"submitDisabled":false,"draftVer":"2","ack":"2","v2Viewer":true}`
- ✅ **S2 确认后完成真实提交且进入核对面板**：`{"mirror":"A19 | S1同题往返草稿：甲册A19，点P是两条参考线交点，约(276,219)；①／斜率约-0.66，②＼斜率约+0.66。","reviewItem":true,"submitMark":2571.7999999998137}`
- ✅ **S3 书签式直达解析 URL 直接渲染完整解析（无前置应用内导航）**：`{"url":"http://127.0.0.1:8771/?key=A19&analysis=1","note":"解析图已打开 · A19"}`
- ✅ **S3 解析页 #back 指向答题 URL**：`{"backHref":"/?key=A19"}`
- ✅ **S3 书签再开解析图仍为缓存命中（transferSize=0）**：`[{"url":"/lessons/analysis.svg","transferSize":0,"encodedBodySize":1084163,"durationMs":2,"fromCache":true}]`
- ✅ **S3 书签解析后真实后退回到 A19 答题页且草稿在**：`{"gate":"confirmed","submitDisabled":false}`
- ✅ **S3 书签返回恢复可输入 ≤350ms**：`{"inputReadyMs":25,"wallMs":682,"via":"session-snapshot"}`
- ✅ **S3 返回后答案框持有焦点**：`{"active":"answer","sel":[7,7]}`
- ✅ **兼容入口 ?case=2&key=B19&analysis=1 渲染 B19 完整解析与解析图**：`{"heading":"乙册第 19 题 · 完整解析","note":"解析图已打开 · B19","back":"/?case=2&key=B19","fig":"figure/b19-analysis.svg"}`
- ✅ **兼容入口 #back 保留 case=2 并回到 B19 答题**：`/?case=2&key=B19`
- ✅ **报告数据：冷开解析传输 >1MB 而所有再开为 0 传输**：`{"cold":{"transferSize":1084463,"durationMs":13,"fromCache":false},"warm":[{"transferSize":0,"durationMs":2,"fromCache":true},{"transferSize":0,"durationMs":0,"fromCache":true},{"transferSize":0,"durationMs":2,"fromCache":true}]}`
- ✅ **S4 仅 A19 被改版（rev A=2，B 无修订=缺省1）**：`{"revA":"2","revB":null}`
- ✅ **S4 B19 解析页不误报 A19 改版通知（按题隔离订阅）**：`{"bNotice":false}`
- ✅ **S4 反向返回①：后一题 B19 草稿恢复**：`{"tail":"相乘3×10=5×6，单位一致。"}`
- ✅ **S4 反向返回①：B19 光标分别恢复**：`{"expected":[10,10],"actual":[10,10]}`
- ✅ **S4 反向返回①：B19 阅读位置恢复**：`{"expected":360,"actual":360}`
- ✅ **S4 反向返回①：未改版 B19 提交可用、无锁定**：`{"value":"S4后一题乙册B19草稿：3∶5=6∶10，比值都是3/5，交叉相乘3×10=5×6，单位一致。","selStart":10,"selEnd":10,"scrollY":360,"active":"answer","submitDisabled":false,"gate":"current","historyLength":5}`
- ✅ **S4-B19 恢复后可立即键盘输入（焦点在答案框，Z 插入在恢复光标处）**：`{"caret":10,"beforeLen":48,"afterLen":49,"active":"answer"}`
- ✅ **S4 B19 恢复后可继续输入（光标插入正确）**：`{}`
- ✅ **S4 未改版 B19 恢复后完成真实提交**：`{}`
- ✅ **S4 反向返回②：回到 A19 完整解析且解析图仍在（缓存/历史恢复）**：`{"note":"解析图已打开 · A19","res":{"url":"/lessons/analysis.svg","transferSize":0,"encodedBodySize":1084163,"durationMs":0,"fromCache":true}}`
- ✅ **S4 反向返回③：前一题 A19 旧草稿恢复供查看**：`{"tail":"9)，走向相反、斜率互为相反数。"}`
- ✅ **S4 反向返回③：A19 光标分别恢复**：`{"expected":[14,14],"actual":[14,14]}`
- ✅ **S4 反向返回③：A19 阅读位置恢复**：`{"expected":1028,"actual":1028}`
- ✅ **S4 反向返回③：被改版 A19 提交仍被拦住**：`{"value":"S4前一题甲册A19草稿：两条参考线交于P≈(276,219)，走向相反、斜率互为相反数。","selStart":14,"selEnd":14,"scrollY":1028,"active":"answer","submitDisabled":true,"gate":"stale","historyLength":5}`
- ✅ **S4 A19 经确认后完成真实提交（两题各自闭环）**：`{}`
- ✅ **S5 关闭后 Profile 中 A19 修订仍在（rev=2），恢复页重新进入改版锁定**：`{"rev":{"chars":1,"utf8Bytes":1},"gate":"stale"}`
- ✅ **S5 已改版 A19 旧草稿从 localStorage 重建且文本一致**：`{"tail":"276,219)，等待核对v2。"}`
- ✅ **S5 A19 光标由 localStorage 视图状态重建（离开时光标=12）**：`{"via":"local-view-state","sel":[12,12],"storedSel":[12,12],"returnMs":29}`
- ✅ **S5 A19 滚动位置与关闭前实际阅读位置一致（应用由视图状态重建）**：`{"restoredLiveScrollY":1028,"restoreResultScrollY":1028,"preCloseLiveScrollY":1028,"storedViewScrollY":0}`
- ✅ **S5 恢复后答案框持有焦点、可立即输入 ≤350ms**：`{"active":"answer","inputReadyMs":29}`
- ✅ **S5 标签关闭后 sessionStorage 快照不保留（需应用从 localStorage 重建）**：`{"sessionKeys":[]}`
- ✅ **S5 未改版 B19 草稿从 Profile 恢复且可编辑**：`{"value":"S5关闭恢复轮·乙册B19草稿：比例2∶4=1∶2，比值1/2，前后项单位一致。","sel":[9,9],"scrollY":300,"submitDisabled":false,"gate":"current","retVia":"local-view-state","retMs":924,"active":"answer","storedView":{"key":"B19","selStart":9,"selEnd":9,"scrollX":0,"scrollY":300,"at":1796932307490,"draftChars":40,"figureRevision":1}}`
- ✅ **S5 B19 光标/滚动由 localStorage 视图状态重建（离开光标=9，滚动与持久化一致）**：`{"sel":[9,9],"scrollY":300,"storedScrollY":300,"via":"local-view-state"}`
- ✅ **S5-B19 恢复后可立即键盘输入（焦点在答案框，Z 插入在恢复光标处）**：`{"caret":9,"beforeLen":40,"afterLen":41,"active":"answer"}`
- ✅ **S5 恢复的 B19 可继续键盘输入（光标插入正确）**：`{}`
- ✅ **S5 未改版 B19 恢复后真实提交成功**：`{}`

## 7. 截图证据（reports/screenshots/）

- ![ab-s1-r1-analysis.png](screenshots/ab-s1-r1-analysis.png)
- ![ab-s1-r1-back.png](screenshots/ab-s1-r1-back.png)
- ![ab-s1-r2-back.png](screenshots/ab-s1-r2-back.png)
- ![ab-s1-r3-back.png](screenshots/ab-s1-r3-back.png)
- ![ab-s2-01-author-tab-revise.png](screenshots/ab-s2-01-author-tab-revise.png)
- ![ab-s2-02-analysis-revision-notice.png](screenshots/ab-s2-02-analysis-revision-notice.png)
- ![ab-s2-03-stale-gate-after-back.png](screenshots/ab-s2-03-stale-gate-after-back.png)
- ![ab-s2-04-view-new-v2.png](screenshots/ab-s2-04-view-new-v2.png)
- ![ab-s2-05-confirmed-unlocked.png](screenshots/ab-s2-05-confirmed-unlocked.png)
- ![ab-s2-06-submitted-after-confirm.png](screenshots/ab-s2-06-submitted-after-confirm.png)
- ![ab-s3-01-bookmark-analysis.png](screenshots/ab-s3-01-bookmark-analysis.png)
- ![ab-s3-02-bookmark-back-answer.png](screenshots/ab-s3-02-bookmark-back-answer.png)
- ![ab-s3-03-compat-case2-b19.png](screenshots/ab-s3-03-compat-case2-b19.png)
- ![ab-s4-01-a19-analysis.png](screenshots/ab-s4-01-a19-analysis.png)
- ![ab-s4-02-b19-analysis.png](screenshots/ab-s4-02-b19-analysis.png)
- ![ab-s4-03-back-b19.png](screenshots/ab-s4-03-back-b19.png)
- ![ab-s4-04-back-a19-analysis.png](screenshots/ab-s4-04-back-a19-analysis.png)
- ![ab-s4-05-back-a19-stale.png](screenshots/ab-s4-05-back-a19-stale.png)
- ![ab-s5-01-a19-stale-before-close.png](screenshots/ab-s5-01-a19-stale-before-close.png)
- ![ab-s5-02-restored-a19-stale.png](screenshots/ab-s5-02-restored-a19-stale.png)
- ![ab-s5-03-restored-b19-editable.png](screenshots/ab-s5-03-restored-b19-editable.png)

## 8. 环境局限与诚实说明

- 本验收容器内 Playwright 自带 Chromium 159（chromium-1255 目录）以 **headed 模式在 Xvfb 下启动即 SIGTRAP**（直接运行 chrome 二进制与 Playwright 启动均复现，headless 正常；内核 core pattern 为 WSL `/wsl-capture-crash`）。因此 S5 未使用 OS 级 Ctrl+Shift+T 加速器，而采用 `launchPersistentContext` 同 Profile 关闭标签后新建标签导航到关闭前最后 URL 的恢复路径；这与 Chromium「最近关闭的标签」恢复所依赖的 Profile 磁盘存储、localStorage、HTTP 缓存完全同层，应用的恢复与拦截契约均被真实执行。日常往返（S1/S3/S4）全部使用真实 `<a>` 导航与 `page.goBack()` 历史操作。
- 验收未施加 5Mbps/100ms 节流：本专项的 350ms 指标针对恢复逻辑（同步存储恢复 + 首帧文本框），在本机静态托管下测量；几何分层的节流预算由 `scripts/verify-e2e.mjs`（39/39）覆盖。
