# 示例扩展

这三个目录是扩展契约的可运行样例，不进入安装包。把需要的目录复制到桌面端的扩展目录后，在「设置 → 扩展与插件」中重新扫描并启用。

- `composer-stamp`：输入区工具条按钮 + 设置说明分区（`ui.slot`、`ui.settings`、`notify`）。
- `settings-note`：只读设置分区（`ui.settings`）。
- `compact-shell`：声明全部区域的外壳样例（`ui.shell`、`ui.style`）；启用后在设置中选择 Compact Shell 并重启。首批只替换工作台区域；`titlebar`、`settingsNav`、`settingsContent` 返回空，标题栏与设置页仍由默认应用提供。

扩展目录位置由主进程 `userData/plugins` 决定，可在设置里点「打开目录」定位。示例只导入宿主门面（`api.react`、`api.slot` 等），不导入 React、Electron、桥接对象或裸模块。