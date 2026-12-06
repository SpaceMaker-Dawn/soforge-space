import type { CSSProperties } from 'react'
import { useI18n } from '@/i18n'

export interface SettingsToolsPanelProps {
  style?: CSSProperties
}

/**
 * 1091 I-03：设置中心「工具管理」分区——本批只落可路由的空壳（容器 + 页头 + 两组分组骨架）。
 * 列表条目与详情两板块归 I-06 / I-07：数据源只有 IMAGE_TOOL_IDS、宿主 comfy.* 词表与 TOOL_WORKFLOW_TEMPLATES，全部只读。
 *
 * 1091 I-04 / OBS-1：两组各挂一枚等宽**来源标记**（与模式页 / 模板页 `.settings-section-head span` 同读法），
 * 让「标题下暂无条目」指向确定的编译期词表而不是遗漏。`comfy.*` 只写词表名、不写五条 id——
 * 宿主侧 `tool-comfy-image` 注册的原语在渲染层不可枚举（1091 Q-06），此处任何具体清单都是臆造。
 * 中立占位句需要一枚新词条，与本轮「六语零新增键」硬约束冲突，已登记不自加。
 */
export function SettingsToolsPanel({ style }: SettingsToolsPanelProps) {
  const { t } = useI18n()

  return (
    <section className="settings-page" aria-label={t('settings.tools.title')} style={style}>
      <header className="settings-page-head">
        <span className="settings-eyebrow">{t('settings.tools.eyebrow')}</span>
        <h1 tabIndex={-1}>{t('settings.tools.title')}</h1>
        <p>{t('settings.tools.lead')}</p>
      </header>

      {/* I-06 填充：能力工具组（IMAGE_TOOL_IDS 四条）列表 + 列头 colId / colName / colStatus */}
      <div className="settings-section">
        <div className="settings-section-head">
          <h2>{t('settings.tools.imageGroup')}</h2>
          <span>IMAGE_TOOL_IDS</span>
        </div>
      </div>

      {/* I-06 填充：宿主原语组（comfy.* 五条）列表；两套词表分列，不合并成单表 */}
      <div className="settings-section">
        <div className="settings-section-head">
          <h2>{t('settings.tools.primitiveGroup')}</h2>
          <span>comfy.*</span>
        </div>
      </div>
    </section>
  )
}
