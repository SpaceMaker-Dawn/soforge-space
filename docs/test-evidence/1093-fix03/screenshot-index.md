# 1093 fix-03 截图索引

| 文件 | 状态 | 视口 | 说明 |
| --- | --- | --- | --- |
| b1-A-success-1320.png | B1.1 A 终态 | 1320×860 | A `2a5619ca…` 已完成，未重启 |
| b1-B-success-1320.png | B1.1 B 终态 | 1320×860 | B `77bd7faf…` 已完成 |
| b1-B-success-1024.png | B1.1 B 终态 | 1024×700 裁剪 | 窄视口复核 |
| b1-queue-B-queued-1320.png | B1.2 真实排队 | 1320×860 | Q-A 进行中、Q-B 排队中（“已加入队列（第 1 位）”） |
| b1-queue-B-success-1320.png | B1.2 推进完成 | 1320×860 | Q-B 已完成 |
| b1-queue-B-success-1024.png | B1.2 推进完成 | 1024×700 裁剪 | 窄视口复核 |
| fifo-edge-1320.png | B3 FIFO 边缘 | 1320×860 | A/q1 已完成、B 仍排队中，其后 B 才完成 |
| fifo-edge-1024.png | B3 FIFO 边缘 | 1024×700 裁剪 | 窄视口复核 |
| before-restart-1320.png | B1.4 重启前 | 1320×860 | 18 个成功卡片 |
| before-restart-1024.png | B1.4 重启前 | 1024×700 裁剪 | 窄视口复核 |
| restart-success-1320.png | B1.4 重启后 | 1320×860 | 18 个成功卡片保持 |
| restart-success-1024.png | B1.4 重启后 | 1024×700 裁剪 | 窄视口复核 |
| refresh-success-1024.png | B1.4 刷新后 | 1024×700 裁剪 | `location.reload()` 后仍保持 |
| cancel-1320.png | 取消回归 | 1320×860 | 长跑取消后卡片“已取消”，DB 一致 |
| approval-dialog-1320.png | 审批面（拒绝前） | 1320×860 | 渲染层三按钮审批对话框 |
| approval-dialog-1024.png | 审批面（拒绝前） | 1024×700 裁剪 | 窄视口无遮挡 |
| approval-rejected-1320.png | 拒绝终态 | 1320×860 | 可见“已拒绝本次工具调用”，生成失败 |
| approval-rejected-1024.png | 拒绝终态 | 1024×700 裁剪 | 窄视口复核 |
| plan-card-1320.png | 计划卡/待评审 | 1320×860 | “验收计划”与 1/2 步骤完成 |
| plan-card-1024.png | 计划卡/待评审 | 1024×700 裁剪 | 窄视口复核 |
| plan-review-1320.png | 计划评审弹窗 | 1320×860 | 可批准/继续规划 |
| plan-review-1024.png | 计划评审弹窗 | 1024×700 裁剪 | 窄视口无遮挡 |
| plan-approved-1320.png | 计划已批准 | 1320×860 | `plan/mode approved` 的界面落点 |
| orphan-running-1320.png | 孤儿运行中 | 1320×860 | `abd6b178…` 进行中，强杀前 |
| orphan-running-1024.png | 孤儿运行中 | 1024×700 裁剪 | 窄视口复核 |
| orphan-interrupted-1320.png | 重启后 | 1320×860 | 卡片“已中断”，提示“在途已终止…” |
| orphan-interrupted-1024.png | 重启后 | 1024×700 裁剪 | 窄视口复核 |
| orphan-interrupted-exact-1024x700.png | 重启后 | 精确 1024×700（CDP 度量） | 页面 `scrollWidth/scrollHeight=1024/700`，无横向溢出 |
| orphan-interrupted-refresh-1024.png | 重启+刷新后 | 1024×700 裁剪 | 中断状态持久化 |
| session-switch-b1-1320.png | 会话切换 | 1320×860 | 切回 B1 会话后 19 张运行卡完整、无排队卡 |

> 1024×700 实机窗口因 Electron 最小高度为 1024×702（CSS），截图按 1024×700 裁剪；另用 CDP `Emulation.setDeviceMetricsOverride` 对 `orphan-interrupted-exact-1024x700.png` 做了精确 1024×700 复核。1320×860 为实际内容尺寸。
