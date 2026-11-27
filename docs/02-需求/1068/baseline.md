# 1068 实施基线（I-01 / I-02 / I-03 内核）

- 首次采集：2026-11-28 01:10–01:20 GMT+8（Node 22.23.4）
- 复采：2026-11-28 01:27–01:40 GMT+8（Node 24.21.0）
- 采集环境：Windows；Node v24.21.0（`C:\Program Files\nodejs\node.exe`）用于验收；默认 PATH 中的 Node v22.23.4 不满足要求；npm 10.9.9；Electron 45.4.1；React 19
- 代码状态：工作区未提交（`docs/02-需求/1068`、`ARC-07`、`ARC-08`、`AGENTS.md`、`packages/harness-*`、`scripts/*` 为新增或修改）
- 用途：作为后续批次的对比基线；不证明任何功能已验收

## 1. 命令与结果（Node 24.21.0）

| 命令 | 退出码 | 结果 | 备注 |
| --- | --- | --- | --- |
| `node scripts/check-node.mjs` | 0 | 24.21.0 满足 `>=24.16.0` | Node 22 下同一脚本退出 1 并给出可读原因 |
| `npm run typecheck` | 0 | desktop、react-ui、harness-core、harness-protocol 全部通过 | 含 Cordis 类型 |
| `npm run build` | 0 | desktop 主进程 + 渲染层、react-ui 构建通过 | 主进程产物 419 KB，Cordis 已内联 |
| `npm test --workspaces --if-present` | 0 | desktop 174/174、react-ui 67/67、harness-core 4/4 | 含基础设施插件与内核宿主测试 |
| `node scripts/check-package-boundaries.mjs` | 0 | 无 electron 引用、无深路径引用 | I-02 脚本 |
| `node scripts/contract-snapshot.mjs --check` | 0 | 4 个工具，sha256 `d031e51e6129…` | 快照见 `baseline/mcp-tools.snapshot.json` |

## 2. 运行时版本结论

【事实】在默认 PATH 的 Node v22.23.4 下，`apps/desktop/tests/main/workspace-db-sync.test.ts` 有 7 项失败：`TypeError: this.db.serialize is not a function`（`apps/desktop/src/main/workspace-db.ts:497`）。同一命令在 Node v24.21.0 下 169/169 通过。采集方式为两次 `npm test`。

【事实】`node:sqlite` 的 `serialize`/`deserialize` 在 v22.23.4 上为 `undefined`，在 v24.21.0 上为 `function`。采集方式为 `node -e` 与 `scripts/check-node.mjs`。

【约定】因此测试失败是运行时版本不匹配，不是代码缺陷。仓库已把 `engines.node` 设为 `>=24.16.0`，并在根 `npm test` 前执行 `check-node`，避免再次出现难读的 TypeError。

【约定】本机默认 PATH 仍指向 Node 22（WorkBuddy 自带）。运行验收命令时需显式使用 Node 24，例如在 PowerShell 中 `$env:PATH = "C:\Program Files\nodejs;" + $env:PATH`。

## 3. I-03 内核证据

| 项 | 证据 |
| --- | --- |
| Cordis 版本 | `cordis@4.0.0-rc.14`，锁定精确版本（Q-06） |
| 内核装配 | `createHarnessKernel()`：Profile → Bundle → 插件装配、issue 收集、逆序卸载 |
| 生命周期 | 测试断言 `ctx.effect` 清理执行、监听器随卸载撤销、注册数量回基线 |
| 隔离 | 测试断言 `ctx.isolate('demo-store')` 读取为 `undefined`，父上下文仍可读 |
| 依赖驱动 | 测试断言 `inject` 缺服务时 Fiber 保持 `PENDING`，提供后转 `ACTIVE` |
| 打包 | `apps/desktop/out/main/index.js` 内联 Cordis（无 `require("cordis")`、无 `require("@spaceforge/harness-core")`） |
| 基础设施插件 | `createInfrastructurePlugins()` 把 `store`、`auth`、`audit`、`confirm` 暴露为服务；测试断言四个 Fiber 均为 ACTIVE、服务可读、卸载后服务撤销、底层数据库不被关闭 |
| 应用接线 | `SOFORGE_HARNESS_RUNTIME=cordis` 时启动内核宿主并保持存活；默认 `legacy` 不创建宿主 |
| 宿主生命周期 | `harness-kernel-host.ts` 的 `start/stop/status`：启动后四插件 ACTIVE，停止后服务撤销、可重复停止、可重启，缺插件时整体 `failed`（测试 3/3） |
| 退出顺序 | `before-quit`：关闭 MCP → 取消运行 → 卸载内核 → 停止引擎；`quit` 兜底幂等 `stop()` |

## 4. 未采集项

- Electron 窗口内实点启动（含 `cordis` 开关）：本次只验证了 Node 侧探针与主进程打包，未启动窗口。
- 主进程启动耗时：E-08 的阈值留到 I-03 完成装配后测。
- MCP 运行时调用样本：需启动应用并读取 `harness.json`；本次只有源码级契约快照（AC-02）。
- 浏览器实点：本次没有 UI 改动，未执行。

## 5. 基线文件

| 文件 | 内容 |
| --- | --- |
| `baseline/mcp-tools.snapshot.json` | `toolDefinitions()` 的四工具名称、描述与 inputSchema，含 sha256 |
| `baseline.md` | 本文件 |

【约定】基线是对比起点，不是验收结论。AC-01 在 Node 24 下通过；Electron 实点与运行时样本仍未采集，相关 AC 保持未执行。

## 6. AC-05/AC-06 冒烟实点（2026-11-28 01:48–01:50）

| 项 | 值 |
| --- | --- |
| 启动方式 | `npm run smoke:desktop -- --mode legacy` / `--mode cordis`；启动器在临时 `APPDATA`/`LOCALAPPDATA` 下运行，清空 `ELECTRON_RUN_AS_NODE`（当前 shell 默认为 1） |
| 注入方式 | `apps/desktop/smoke-main.cjs` 记录 `console` 输出与 app 生命周期事件并定时 `app.quit()`；主进程本身不含冒烟开关 |
| legacy 结果 | exit 0；顺序：`mode=legacy` → `smoke quit` → `closing mcp` → `disposing runs` → `disposing kernel` → `disposing engine` → `done` |
| cordis 结果 | exit 0；`cordis kernel running {"state":"running","plugins":4,"active":4,"services":{"store":true,"auth":true,"audit":true,"confirm":true},"issues":[]}`；退出顺序同上 |
| 残留 | 两次运行结束后无 electron 进程 |
| 界面 | 两模式均记录 `window did-finish-load`（约 240–260ms）；无 `did-fail-load`、无 `render-process-gone`、无 `console.error` |

【事实】首次实点发现一个真实缺陷：清理流程完成后进程不退出。原因是 `app.quit()` 触发窗口 close，被「关闭到托盘」拦截。修复为 `tray.beginQuit()` 在 `before-quit` 清理前放行窗口 close；修复后两模式均 exit 0。采集方式为两次冒烟日志与退出码。

【约定】本次未执行登录与设置页交互（临时用户目录无账号），AC-05 的界面部分仍待人工补；AC-06 的「重启显示中断」仍依赖运行持久化。
