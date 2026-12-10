# 1093「DSH 架构全量对齐」fix-03 独立验收报告

- 日期：2026-12-08
- 目标：仓库 `D:\code\github\soforge-space`，HEAD `09b7f8c` + fix-03 工作树（未 commit/push）
- 构建：`npm run build` EXIT 0；`apps/desktop/out/main/index.js` 2026-12-08 02:05:31（build.log / build.exit）
- 运行：Node v24.21.0，Electron 45.4.1；隔离 `--user-data-dir=D:\...\tmp\1093-accept-fix03\profile`；假 LLM 63432、假身份 8443、假 Comfy 18189
- 隔离与凭据：只使用合成的 `accept-user-1093` / `accept-session-1093`；未打开真实用户档案，未读取真实凭据或会话正文。未提交、未 stage、未迁移数据、未改产品代码。
- 证据目录：本目录；截图索引见 [screenshot-index.md](screenshot-index.md)。

## 结论：通过

| 项 | 结果 | 要点 |
| --- | --- | --- |
| A 独立构建/启动/双视口 | PASS | 1320×860 实机；1024×700 实机 CSS 为 1024×702（窗口最小高度），截图裁剪至 700，另做精确 1024×700 CDP 度量；无横向溢出，末卡可滚到输入区上方 |
| B1.1 A 终态后提交 B | PASS | A `2a5619ca…`、B `77bd7faf…` 均 succeeded；B 先排队后完成；DB/card 一致 |
| B2 真实排队 | PASS | Q-A `e5ce8ee1…` 12s 运行中，Q-B `c00d1d3e…` 排队；A 终态后 B 推进并 succeeded |
| B3 FIFO 边缘 | PASS | FIFO5/FIFO6：q1 先完成、B 后完成，无越队、无永久 queued |
| B4 重启/刷新/孤儿 | PASS | 18 个成功卡重启后仍 succeeded；强杀真实在途运行后重启，DB/card 均 interrupted |
| C 审批批准/拒绝 | PASS | 渲染层三按钮：拒绝后可见终态且工具未执行；仅本次允许后工具放行；audit 有 denied/allowed |
| C 回归 | PASS | 取消、会话切换、计划卡/步骤事件、退出恢复均通过；账号隔离以单测复验 |
| D 四项闸门 | PASS | typecheck、全量测试、check:docs、check:ai、contract-snapshot 全 EXIT 0 |
| E 审批取消/不可用审计闭环 | UNVERIFIED | 未覆盖 “cancelled/unavailable” 收口；按约定不阻断 B1 |

## 关键证据

### A. 构建、启动与视口
- 构建与启动命令/版本见 [build.log](build.log)、[build.exit](build.exit)、[electron-restart.log](electron-restart.log)；实际启动使用显式 `--user-data-dir=...\tmp\1093-accept-fix03\profile`。
- 1320×860：`innerWidth/Height=1320/860`，`scrollWidth/Height=1320/860`，无横向溢出；末卡底部 595.6，输入区顶部 712.7。
- 1024×700：窗口 `setContentSize(1024,698)` 得到 CSS 1024×702（Electron 最小高度）；裁剪截图见审批/计划/孤儿三类状态。CDP `Emulation.setDeviceMetricsOverride(1024,700)` 精确复核 `orphan-interrupted-exact-1024x700.png`：`scrollWidth/Height=1024/700`；末卡底部 437.6，输入区顶部 554.7，无遮挡。

### B1.1 终端后直提 B
- A `2a5619ca-2639-4c09-97a2-015bfdbd83bd` created 18:06:44.829Z，succeeded 18:06:44.844Z。
- B `77bd7faf-876a-4449-a11a-5aa25a1cd18b` 提交 18:07:04.368Z；UI 18:07:05.108Z 显示排队，18:07:05.833Z 已完成；DB succeeded。
- 截图：[A 成功](b1-A-success-1320.png)、[B 成功](b1-B-success-1320.png)、[B 窄视口](b1-B-success-1024.png)。

### B2 真实排队
- Q-A `e5ce8ee1-d471-4bf2-a3e4-7d4ed72b3615` 18:07:23.131Z→18:07:35.154Z（12s）。
- Q-B `c00d1d3e-c739-4d4c-8101-28143e461f9f` 18:07:30.950Z 创建（A 在途时），18:07:47.171Z succeeded；UI 期间“排队中”。截图：[排队](b1-queue-B-queued-1320.png)、[完成](b1-queue-B-success-1320.png)、[窄视口完成](b1-queue-B-success-1024.png)。

### B3 FIFO 边缘（fix-03 目标）
- FIFO5：q1 `5645f732…` 18:11:19.590Z 创建、18:11:31.822Z succeeded；B `552a138b…` 18:11:27.215Z 创建、18:11:39.839Z succeeded。B 在 q1 之后完成。
- FIFO6：q1 `f82ff3b1…` 18:12:04.627Z succeeded；B `52a0f85a…` 18:12:05.665Z 创建、18:12:11.672Z succeeded。B 没有越过 q1。
- 截图为 UI 观察点：[FIFO 边缘 1320](fifo-edge-1320.png)、[1024](fifo-edge-1024.png)。
- 测试手段披露：为把渲染层 `active=A 终态 + queue=[q1]` 的窗口拉长到可操作，在隔离应用主进程用一次性 instrumentation 延迟了 `agents:run-get` 对 q1 的响应（约 10s），未改产品源码；测试后已重启应用。该延迟不改变宿主执行顺序，q1 与 B 的最终状态由 DB 复核。

### B4 重启、刷新与孤儿
- 重启前 18 个成功卡片：[1320](before-restart-1320.png)、[1024](before-restart-1024.png)；`app.quit()` 后同一隔离 profile 重启，18 个仍 succeeded：[1320](restart-success-1320.png)、[1024](restart-success-1024.png)；`location.reload()` 后仍成功：[refresh-success-1024.png]。
- 孤儿：`abd6b178-e37e-46b4-8a13-60eaf21adf52` 18:19:41.728Z 创建并 running；02:20:20 用 `taskkill /F /T /PID 11328` 强杀，重启后 DB 18:20:23.163Z 置 interrupted，卡片显示“已中断”并提示“在途已终止…”。见 [运行中](orphan-running-1320.png)、[中断 1320](orphan-interrupted-1320.png)、[中断 1024](orphan-interrupted-1024.png)、[精确 1024×700](orphan-interrupted-exact-1024x700.png)、[刷新后](orphan-interrupted-refresh-1024.png)。

### B2/C 回归
- **审批拒绝/允许**：直调 t2i 触发渲染层审批框（[1320](approval-dialog-1320.png)、[1024](approval-dialog-1024.png)）。点“拒绝”后对话框消失并出现“已拒绝本次工具调用；该工具未执行…”，生成卡失败，audit 18:18:09.076Z `confirmation:"denied"`（[拒绝终态](approval-rejected-1320.png)）。第二次点“仅本次允许”，框关闭，生成进入 Comfy；audit 18:18:24.815Z `confirmation:"allowed"`，因假 Comfy 仅实现 `/system_stats` 而以 404 失败。[审计摘录](audit-approval-tail.jsonl)。
- **取消**：`e4d7d761…` 18:13:38.346Z 创建，18:13:42.736Z 点“取消运行”，18:13:42.741Z cancelled，18:13:44.876Z 卡片“已取消”；[截图](cancel-1320.png)。
- **会话切换**：从计划会话切到 B1 再切回，B1 的 19 张运行卡完整、无排队卡；计划会话仍“已批准”。[B1 会话](session-switch-b1-1320.png)。
- **计划卡/步骤事件**：计划评审框（[1320](plan-review-1320.png)、[1024](plan-review-1024.png)）批准后，计划卡“已批准”；`session_events` 记录 `plan/mode`、`plan/set`、`todo/write`，`agent_steps` 记录第 1 轮 LLM 与 `exit_plan_mode` 两步；见 [计划卡](plan-card-1320.png)、[1024](plan-card-1024.png)、[批准后](plan-approved-1320.png)、[事件与步骤原文](session-events-plan.txt)。
- **账号隔离**：`agents-isolation.test.ts`（4）与 `prefs-persistence.test.ts`（5）在全量测试中通过；本轮未伪造第二个真实账号做活体切换，按“复用 fix-02 已通过 9 项 + 当前单测不退化”判定。摘录见 [isolation-tests.txt](isolation-tests.txt)。
- **退出恢复**：见 B4 重启与孤儿中断。

### D. 闸门（实际命令与退出码）
```text
npm run typecheck                              EXIT 0  (gate-typecheck.log)
npm test                                       EXIT 0  (gate-test.log)
npm run check:docs                             EXIT 0  (gate-check-docs.log)
npm run check:ai                               EXIT 0  (gate-check-ai.log)
node scripts/contract-snapshot.mjs --check     EXIT 0  (gate-contract.log)
```
全量测试实际计数：98/749、9/73、node:test 20+12+16 全通过；`agents-queue.test.ts` 14、`agents-isolation.test.ts` 4、`prefs-persistence.test.ts` 5 均已包含并通过。契约快照 4 个工具，sha256 `4bff648958c6…`；skills.list 11 字段，`5e6eb34f8caa…`。

### 数据库终检
最终解密库 [workspace-final-fix03.db](workspace-final-fix03.db)（来源 [workspace-final-fix03.enc](workspace-final-fix03.enc)，用 Electron `safeStorage` + AES-256-GCM 解密）：
- `agent_runs` 23 行：succeeded 19、cancelled 1、failed 2、interrupted 1；无 running/queued。
- `messages_json` 23 张 agent 卡：状态计数与运行表逐项相同，`mismatches=[]`。
- 目标运行状态/时间见 [runs-targeted.tsv](runs-targeted.tsv)；总检见 [final-check-fix03.json](final-check-fix03.json)。

## 残余与未验证
1. **E：审批 cancelled/unavailable 收口 UNVERIFIED**。本轮验证了 reject 与 allow-once，未覆盖窗口关闭/无应答者路径；按约定不阻断 B1。
2. 1024×700 实机受 Electron 最小高度限制为 1024×702；已用 CDP 精确 1024×700 度量复核关键状态，未发现横向溢出。截图按 700 裁剪。
3. 账号隔离为单测复验（4+5 项），未做第二真实账号活体切换，避免伪造跨账号许可。
4. 未 commit/push、未 stage、未迁移数据；验收未修改产品代码。证据完成后测试应用已通过 `app.quit()` 优雅退出，假 LLM/身份/Comfy 服务已停止；未改动真实用户档案。
