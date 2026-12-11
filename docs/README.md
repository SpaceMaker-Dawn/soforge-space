# SoForge Harness 文档索引

> 文档集于 2026-12-11 重构：只保留**描述当前状态**的文档。
> 历史过程材料（1069–1097 需求五件套、逐轮 `变更说明-*.md`、`ARCHITECTURE-REVIEW-*` 三轮评审、
> `docs/test-evidence/` 取证台账与截图、`docs/test-report.md` 测试台账）已清理出仓，
> 需要原文时按提交回溯：`git log --oneline --stat -- docs/`。
> 文档与代码冲突时以代码为准；本文各行的计数与状态均按当前 checkout 复算。

## 1. 阅读顺序

1. [../README.md](../README.md) —— 项目入口：架构总览、多形态接入路径、工程命令。
2. [../AGENTS.md](../AGENTS.md) —— 在仓工作的判断顺序、红线与验收口径。
3. [REQUIREMENTS.md](REQUIREMENTS.md) —— **当前完整项目需求**：终极需求、分层归属、`REQ-*` 清单、`GAP-*` 缺口、`OPEN-*` 待拍板、验收基线。
4. [ARCHITECTURE.md](ARCHITECTURE.md) —— 现行架构：分层、Cordis 插件清单与服务、宿主投影、客户端核心、数据与引擎、门禁。
5. [CONTRACTS.md](CONTRACTS.md) —— 契约事实源：MCP 四工具、错误分类、方法与事件、IPC 投影、隔离与安全。
6. 按任务再加：[DESIGN.md](DESIGN.md)（UI 规范）、[AI-CONSTRAINTS.md](AI-CONSTRAINTS.md)（约束文档规范）、[DESIGN-AGENTS-SKILLS.md](DESIGN-AGENTS-SKILLS.md)（智能体与技能职责）。

## 2. 文档面

| 文档 | 内容 | 谁消费 |
| --- | --- | --- |
| [REQUIREMENTS.md](REQUIREMENTS.md) | 终极需求（智能体驾驭 ComfyUI 的 Harness）、五层链路真值、13 域需求清单、红线判据映射、8 条缺口与 4 项待拍板、验收基线 | 所有人；新需求开工前必读 |
| [ARCHITECTURE.md](ARCHITECTURE.md) | 内核 / 能力包 / 宿主 / 客户端的分层现状与装配事实 | 改代码前先定位层次归属 |
| [CONTRACTS.md](CONTRACTS.md) | 协议与契约：MCP 四工具形状、`skills.list` 字段集、授权档位生效边界、错误闭集 | 改方法、字段或错误分类前对齐 |
| [DESIGN.md](DESIGN.md) | UI 设计规范要点：三主题、语义令牌、组件宿主、视口验收基线 | 界面改动 |
| [AI-CONSTRAINTS.md](AI-CONSTRAINTS.md) | `AGENT.md` / `SKILL.md` 的位置、frontmatter、固定章节、写作规则与门禁 | 新增或修改智能体、技能 |
| [DESIGN-AGENTS-SKILLS.md](DESIGN-AGENTS-SKILLS.md) | 八个内置智能体与技能职责划分、横切关注点归属、新增能力判定规则 | 决定「这个能力放哪一层」 |
| [../packages/harness-domain/RESOLUTION.md](../packages/harness-domain/RESOLUTION.md) | 分辨率阶梯：按短边定级、横竖屏尺寸、设备映射；**已定义未接线**（experimental） | 出图尺寸相关改动 |
| [design-preview/1094-会话输入区交互重构-设计预览.html](design-preview/1094-会话输入区交互重构-设计预览.html) | 会话输入区重构的可打开灰阶线框（无对应五件套，仅作交互参照） | 界面批对照 |
| [design-preview/1097-授权控制交互-设计预览.html](design-preview/1097-授权控制交互-设计预览.html) | 授权档位芯片 / 菜单 / 设置区块的线框（档位语义现值见 `REQUIREMENTS.md` REQ-P） | 界面批对照 |

## 3. 工程门禁

```bash
npm run typecheck                 # 各 workspace tsc
npm run build                     # 各 workspace 构建（桌面含 electron-vite）
npm test --workspaces --if-present
npm run check:docs                # 四段串联，见下
node scripts/smoke-desktop.mjs    # 桌面启动/装配/退出冒烟（先 build 桌面包）
```

`npm run check:docs` 的四段与各段射程：

| 段 | 脚本 | 复算内容 | 扫描面 |
| --- | --- | --- | --- |
| 1 | `scripts/check-five-piece.mjs` | 五件套形式：恰好 5 份、命名、H1、文档头、章节序、五路互链、编号闭环、断链、历史规划引用溯源 | `docs/02-需求/**`（2026-12-11 起允许暂时无需求目录）+ `docs/README.md` 与 `docs/REQUIREMENTS.md` 的链接 |
| 2 | `scripts/check-doc-refs.mjs` | 文档引用与代码是否对齐：区间内确现符号名、书写路径存在、不得只写 basename、弱断言占比 ≤45% | `docs/REQUIREMENTS.md` + `docs/02-需求/**` |
| 3 | `scripts/check-package-boundaries.mjs` | 包边界与渲染层硬编码 | `packages/*`、`ui/*`、`core/`、`host/` |
| 4 | `scripts/check-agent-keywords.mjs` | 智能体分派词表：键集、独占归属、溯源下限、夹具零误派 | 渲染层源码 + `packages/harness-agent` |

仍不入闸的现存面（已知局限，不是遗漏）：`docs/ARCHITECTURE.md`、`docs/CONTRACTS.md`、`docs/DESIGN-AGENTS-SKILLS.md`、`docs/AI-CONSTRAINTS.md` 与 `AGENTS.md` 里的行锚——它们的锚密度高且多为历史取证快照，纳入即需整批转符号锚。

## 4. 文档纪律

1. **不写轮次台账**：批次过程、逐轮判定、命令输出与截图不进 `docs/`；结论落 `REQUIREMENTS.md`，过程留在提交信息里。
2. **引用给符号不给行号**：新写入的源码引用一律「路径 + 符号名」（`harness-agent-host.ts` 的 `policyOverride`），带行号的写法会被第 2 段判失败或降级为弱断言。
3. **计数即断言**：文档里的包数、插件数、预设数、表数、通道数在改动同批必须复算并就地更新。
4. **不引用不存在的文档**：`docs/90-支撑/`、`docs/01-流程`、`docs/03-功能`、`docs/04-架构全景/ARC-*`、`STD-*` 均不在本 checkout；确需溯源写成纯文字 + 复算命令（如 `git log --oneline -- docs/`）。
5. **新需求走五件套**：见 `.agents/skills/new-requirement-five-piece/SKILL.md`；收口后按第 1 条清理，不在仓内堆积。
