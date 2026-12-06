import type { CSSProperties } from 'react'
import { UiTable } from '@soforge/react-ui'
import type { UiTableColumn } from '@soforge/react-ui'
import { IMAGE_TOOL_IDS } from '@desktop/shared/workspace'
import { TOOL_WORKFLOW_TEMPLATES } from '@desktop/shared/workflow/workflows'
import { useI18n } from '@/i18n'

export interface SettingsWorkflowsPanelProps {
  style?: CSSProperties
}

/** 一行 = 一个能力工具在绑定表里的现状；值域只有 `WorkflowTemplateId` 与显式 `null`。 */
interface TemplateRow extends Record<string, unknown> {
  toolId: string
  template: string | null
}

/**
 * 1091 I-10：设置中心「工作流模板」页形状（线框帧 9）。
 *
 * 取数按 D-13：经 app 侧既有转发层直读 `TOOL_WORKFLOW_TEMPLATES`（`packages/harness-workflow/src/workflows.ts:103`）
 * 与 `IMAGE_TOOL_IDS`（`packages/harness-tool/src/tool-ids.ts:12`）——**编译期常量**，不是宿主运行时快照。
 * 全页零写入口、零上传控件（D-09 / K-03）：模板是 `import … with { type: 'json' }` 的静态内联，
 * 「把声明变成图」只有 `prepareWorkflow` 一个入口（1087 I-05 不变量），本页不抢。
 * 表体 = 三条绑定模板 + `image.custom` 的显式 `null`（帧 9「3 + 1」）；单元格只回显绑定表的值，
 * 不写模板文件名与模板 id 字面量（1092 规则 8 禁渲染层硬编码模板 id）。
 *
 * 与线框的两处**刻意收窄**（已登记，不改文档口径）：
 * ① 帧 9 画了六列，本页只落两列——「来源文件」要写 `qwen-image-2.1-*.json` 路径（规则 8 禁）、「反查技能 /
 *    默认值摘要 / 状态」三列在六语里没有对应键且数据面属 I-06 的工具详情；列名复用 `settings.tools.colTemplate`
 *    而非 `settings.workflows.colSource`（后者语义是「来源文件」，本页不呈现文件路径）。
 * ② 帧 9 的「取键错误态」是宿主 `resolveWorkflowTemplate` 的 fail closed 分支，渲染层读的是
 *    `Record<ImageToolId, …>` 全键常量（AC-21 四条键齐备），取不到键在编译期即不可能，故不画错误行，
 *    `settings.workflows.keyError` 保持零读者（归 Q-01 / 执行链接入批）。
 */
export function SettingsWorkflowsPanel({ style }: SettingsWorkflowsPanelProps) {
  const { t } = useI18n()

  const rows: TemplateRow[] = Object.values(IMAGE_TOOL_IDS).map((toolId) => ({
    toolId,
    template: TOOL_WORKFLOW_TEMPLATES[toolId],
  }))

  const columns: UiTableColumn<TemplateRow>[] = [
    {
      key: 'toolId',
      title: t('settings.workflows.colBoundTool'),
      render: (_value, row) => <span className="settings-mono">{row.toolId}</span>,
    },
    {
      key: 'template',
      title: t('settings.tools.colTemplate'),
      render: (_value, row) => (
        <span className="settings-mono">{String(row.template)}</span>
      ),
    },
  ]

  return (
    <section className="settings-page" aria-label={t('settings.workflows.title')} style={style}>
      <header className="settings-page-head">
        <span className="settings-eyebrow">{t('settings.workflows.eyebrow')}</span>
        <h1 tabIndex={-1}>{t('settings.workflows.title')}</h1>
        <p>{t('settings.workflows.lead')}</p>
      </header>

      <div className="settings-section">
        <div className="settings-section-head">
          <h2>{t('settings.tools.imageGroup')}</h2>
          <span>TOOL_WORKFLOW_TEMPLATES</span>
        </div>

        {/* 帧 9 的只读表：无 onRowClick / 无排序 / 无选择列——详情与绑定编辑归 I-07 的工具详情页 */}
        <UiTable columns={columns} data={rows} rowKey="toolId" size="small" hover={false} />

        {/* 「无静态模板」解释行（R-15 / B-12）：image.custom 的值是显式 null，不是漏配 */}
        <p className="settings-agents-empty">{t('settings.workflows.noStaticRow')}</p>
      </div>
    </section>
  )
}
