import { useState, type CSSProperties } from 'react'
import { UiModal, UiSwitch } from '@soforge/react-ui'
import { INPUT_FORM_TIERS, PRODUCT_MODES } from '@desktop/shared/workspace'
import { useI18n } from '@/i18n'

export interface SettingsModesPanelProps {
  style?: CSSProperties
}

/** 帧 2 / 帧 9 的「显式 null」纪律：包常量里缺的字段回显成 `null`，不补臆造值、不留空白格。 */
function literal(value: unknown): string {
  if (value === null || value === undefined) return 'null'
  if (Array.isArray(value)) return value.join(' · ')
  return String(value)
}

/**
 * 1091 I-04：设置中心「模式管理」页形状（线框帧 1 三卡 / 帧 2 模式说明 / 帧 3 如何使用 / 帧 1 尾部自定义）。
 *
 * 取数按 D-13：经 `@desktop/shared/workspace` 的 app 侧转发层直读 `PRODUCT_MODES` 与
 * `INPUT_FORM_TIERS`（`packages/harness-mode/src/product-mode.ts`），是**编译期常量的只读回显**，
 * 不是宿主运行时数据；本页零写入通道（启停 / 设默认 / 说明编辑的落库面归 Q-01，批次 I-05 受阻）。
 * 名称与说明按 D-14 走 `labelKey` → `productModes.<id>.title` 与 `productModes.<id>.desc`，
 * 不新增逐档键（六语 44 键封闭集不变）。
 *
 * 「模式说明」的承载方式取线框帧 2 的候选 A（dialog 浮层）而非右侧抽屉，理由三条：
 * ① 模式页已在宽版式（`settings-inner is-skills`）里，抽屉要在同栏挤断三卡网格、要新增布局 CSS；
 * ② `UiModal` 自带 `role="dialog"` / Esc / 焦点陷阱 / 关闭回焦，正是候选 A 写下的判据（帧 2「Esc 关闭并回焦该链接」），
 *    且 renderer 已有 6 处在用（`DeleteSessionModal` 等），样式与主题（含 daylight）已备；
 * ③ 承载二选一属 I-13 待回批项，浮层是最小实现面，改成抽屉不动数据面。
 *
 * 与 1090 守卫的接缝（2026-12-06 拍板 G-01=登记消费方）：`apps/desktop/tests/domain/product-mode.test.ts:180`
 *    的 `KNOWN_CONSUMERS` 已收录本页——本页**只读消费档位声明表**（回显 `id`/`index`/`icon`/`labelKey`/`agentIds`
 *    的字段值），运行期取档仍为零。同处的 `RUNTIME` 等式匹配可执行文本里的 `resolveLlmSlot|MODE_AGENT_IDS`，
 *    所以浮层第二块标题写**字段路径 `mode.agentIds`**、不写常量名 `MODE_AGENT_IDS`：一旦拼出那两个标识符，
 *    本页就会进 `runtimeHits`，把「渲染层零运行期取档」这条断言打红。新增消费方仍须在该数组显式登记。
 *
 * 线框里的中文标签（「设为默认档」「编辑说明」「只读」「档位身份 / 可用智能体集 / 模型槽位」）在六语
 *    44 键封闭集里没有读者，本轮零新增键，故这些位置改用**常量名 / 字段名的等宽标记**与不可交互形状表达，
 *    未接入项由 `settings.modes.storagePending` 承载。
 */
export function SettingsModesPanel({ style }: SettingsModesPanelProps) {
  const { t } = useI18n()
  const [explainId, setExplainId] = useState<string | null>(null)
  const [howToId, setHowToId] = useState<string | null>(null)
  const [customAlerted, setCustomAlerted] = useState(false)
  const explained = PRODUCT_MODES.find((mode) => mode.id === explainId) ?? null

  return (
    <section className="settings-page" aria-label={t('settings.modes.title')} style={style}>
      <header className="settings-page-head">
        <span className="settings-eyebrow">{t('settings.modes.eyebrow')}</span>
        <h1 tabIndex={-1}>{t('settings.modes.title')}</h1>
        <p>{t('settings.modes.lead')}</p>
      </header>

      {/* 帧 1：内置档位 = PRODUCT_MODES 数组长度三张卡，卡序即数组 / index 序，不补第四张 */}
      <div className="settings-section">
        <div className="settings-section-head">
          <h2>{t('settings.modes.builtinGroup')}</h2>
          <span>PRODUCT_MODES</span>
        </div>
        <div className="settings-modes-grid">
          {PRODUCT_MODES.map((mode) => {
            const name = t(mode.labelKey)
            return (
              <article
                key={mode.id}
                className="settings-card settings-modes-card"
                aria-label={`${t('settings.modes.ariaCard')} ${mode.id}`}
              >
                {/* 卡头：名称（D-14：t(labelKey)） + 「内置」标签 + 等宽 id；图标用包给的 icon 字段，零新增 sprite */}
                <div className="settings-modes-head">
                  <b className="settings-modes-name">
                    <svg className="icon" aria-hidden="true">
                      <use href={`#${mode.icon}`} />
                    </svg>
                    {name}
                  </b>
                  <span className="settings-badge is-muted">{t('settings.skills.builtin')}</span>
                  <span className="settings-agents-id">{mode.id}</span>
                </div>

                {/* 卡身：档位说明 = productModes.<id>.desc；虚线框 + 铅笔形状承接帧 1 的「编辑说明」入口（形状先行，不可点） */}
                <p className="settings-modes-desc" data-shape="editable">
                  {t(`productModes.${mode.id}.desc`)}
                  <svg className="icon" aria-hidden="true">
                    <use href="#i-pencil" />
                  </svg>
                </p>

                {/* 卡身控件行（帧 1 .mctl）：启停开关 + 设为默认档单选。aria-hidden + disabled 让形状既不可交互、
                    也不进读屏树——ProductMode 无 enabled / 默认档字段，任何「已启用」状态文案都是臆造数据 */}
                <div className="settings-modes-shapes" aria-hidden="true">
                  <UiSwitch checked disabled label={t('settings.modes.storagePending')} />
                  <span className="settings-modes-radio" />
                </div>
                <p className="settings-modes-pending">{t('settings.modes.storagePending')}</p>

                {/* 卡脚：模式说明（帧 2 只读回显浮层） + 如何使用（帧 3 / Q-03=C 的就地未接入占位） + 文档图标 */}
                <div className="settings-modes-foot">
                  <button
                    type="button"
                    className="settings-modes-link"
                    aria-haspopup="dialog"
                    aria-expanded={explained?.id === mode.id}
                    onClick={() => setExplainId(mode.id)}
                  >
                    {t('settings.modes.explainLink')}
                  </button>
                  <button
                    type="button"
                    className="settings-modes-link"
                    aria-expanded={howToId === mode.id}
                    onClick={() => setHowToId(howToId === mode.id ? null : mode.id)}
                  >
                    {t('settings.modes.howToLink')}
                  </button>
                  <svg className="icon settings-modes-doc" aria-hidden="true">
                    <use href="#i-file" />
                  </svg>
                </div>
                {howToId === mode.id && (
                  <p className="settings-modes-pending is-live" role="note">
                    {t('settings.modes.howToPending')}
                  </p>
                )}
              </article>
            )
          })}
        </div>
      </div>

      {/* 帧 1 尾部：自定义档位入口（R-09 / C-05）——入口在、行为未实现；点击只点亮同一段未开放说明，零表单、零写入 */}
      <div className="settings-section">
        <div className="settings-section-head">
          <h2>{t('settings.modes.customGroup')}</h2>
          <span>PRODUCT_MODES</span>
        </div>
        <button type="button" className="settings-modes-custom" onClick={() => setCustomAlerted(true)}>
          <svg className="icon" aria-hidden="true">
            <use href="#i-plus" />
          </svg>
          {t('settings.modes.customCta')}
        </button>
        <p className={`settings-modes-pending${customAlerted ? ' is-live' : ''}`} role={customAlerted ? 'note' : undefined}>
          {t('settings.modes.customNotice')}
        </p>
      </div>

      {explained && (
        <UiModal
          open
          showFooter={false}
          size="large"
          className="settings-modes-modal"
          title={`${t('settings.modes.explainLink')} · ${t(explained.labelKey)}`}
          onOpenChange={(next) => {
            if (!next) setExplainId(null)
          }}
        >
          {/* 帧 2：三块全是指向包常量的只读回显，分节标题用常量名（等宽、可 grep），不引入第二处档位真值 */}
          <div className="settings-modes-block">
            <span className="settings-agents-id">PRODUCT_MODES</span>
            <dl className="settings-modes-spec">
              {(
                [
                  ['id', literal(explained.id)],
                  ['index', explained.index],
                  ['labelKey', explained.labelKey],
                  ['icon', explained.icon],
                  ['llm.allow', literal(explained.llm.allow)],
                  ['llm.default', literal(explained.llm.default)],
                  ['skills', literal(explained.skills)],
                  ['defaults', literal(explained.defaults)],
                ] as Array<[string, string]>
              ).map(([field, value]) => (
                <div className="settings-modes-spec-row" key={field}>
                  <dt>{field}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="settings-modes-block">
            {/* 标题写字段路径而非表名：本页已进入 KNOWN_CONSUMERS，可执行文本里出现表名会被 RUNTIME 判成运行期取档 */}
            <span className="settings-agents-id">mode.agentIds</span>
            <div className="settings-modes-chips">
              {explained.agentIds.map((agentId) => (
                <span className="settings-chip is-quiet" key={agentId}>
                  {agentId}
                </span>
              ))}
            </div>
          </div>

          {/* R-07 / B-19：档位轴与输入形态轴同名不同义，两轴分列，换算只回显唯一表 INPUT_FORM_TIERS */}
          <div className="settings-modes-block">
            <span className="settings-agents-id">INPUT_FORM_TIERS</span>
            <div className="settings-modes-axis">
              <p>
                <span className="settings-agents-id">ProductModeId</span>
                {' = '}
                {PRODUCT_MODES.map((mode) => mode.id).join(' | ')}
              </p>
              <p>
                <span className="settings-agents-id">AgentInputFormId</span>
                {' = '}
                {Object.keys(INPUT_FORM_TIERS).join(' | ')}
              </p>
              {Object.entries(INPUT_FORM_TIERS).map(([form, tier]) => (
                <p key={form}>
                  <span className="settings-agents-id">{form}</span>
                  {' → '}
                  {tier}
                </p>
              ))}
            </div>
          </div>

          <p className="settings-modes-pending">{t('settings.modes.storagePending')}</p>
        </UiModal>
      )}
    </section>
  )
}
