import { UiSelect, type UiSelectOption } from '@spaceforge/react-ui'
import { ARCHIVE_SAMPLERS, ARCHIVE_SCHEDULERS } from '@desktop/shared/workspace'
import { useI18n } from '@/i18n'
import type { SkillStageDraft } from './skillStageDraft'

const samplerOptions: UiSelectOption[] = ARCHIVE_SAMPLERS.map((item) => ({ label: item, value: item }))
const schedulerOptions: UiSelectOption[] = ARCHIVE_SCHEDULERS.map((item) => ({ label: item, value: item }))

export interface SkillStageControlsProps {
  /** 已翻译的阶段名或技能名，用于拼 aria-label */
  label: string
  draft: SkillStageDraft
  hint: string
  widthPlaceholder?: string
  heightPlaceholder?: string
  onFieldChange: (field: keyof SkillStageDraft, value: string) => void
}

/**
 * 一段生成参数的三行控件：输出尺寸、采样方式、采样参数。
 *
 * 角色档案的每个阶段与单段内置技能共用同一份控件，避免三处各写一套；
 * 草稿对象由调用方持有（面板负责持久化），这里只做编辑。
 */
export function SkillStageControls({
  label,
  draft,
  hint,
  widthPlaceholder,
  heightPlaceholder,
  onFieldChange,
}: SkillStageControlsProps) {
  const { t } = useI18n()

  return (
    <>
      <div className="skills-stage-sampling">
        <label className="skills-stage-field">
          <span>WIDTH</span>
          <span className="ui-control ui-control--sm skills-stage-control">
            <input
              value={draft.width}
              className="ui-control__input"
              type="text"
              inputMode="numeric"
              placeholder={widthPlaceholder}
              aria-label={t('settings.skills.widthAria', { stage: label })}
              onChange={(event) => onFieldChange('width', event.target.value)}
            />
          </span>
        </label>
        <label className="skills-stage-field">
          <span>HEIGHT</span>
          <span className="ui-control ui-control--sm skills-stage-control">
            <input
              value={draft.height}
              className="ui-control__input"
              type="text"
              inputMode="numeric"
              placeholder={heightPlaceholder}
              aria-label={t('settings.skills.heightAria', { stage: label })}
              onChange={(event) => onFieldChange('height', event.target.value)}
            />
          </span>
        </label>
        <small className="skills-stage-hint">{hint}</small>
      </div>

      <div className="skills-stage-sampling">
        <span className="skills-stage-field">
          <span>SAMPLER</span>
          <UiSelect
            className="skills-stage-select"
            size="small"
            options={samplerOptions}
            value={draft.sampler}
            onChange={(value) => {
              if (typeof value === 'string') onFieldChange('sampler', value)
            }}
          />
        </span>
        <span className="skills-stage-field">
          <span>SCHEDULER</span>
          <UiSelect
            className="skills-stage-select"
            size="small"
            options={schedulerOptions}
            value={draft.scheduler}
            onChange={(value) => {
              if (typeof value === 'string') onFieldChange('scheduler', value)
            }}
          />
        </span>
        <label className="skills-stage-field">
          <span>DENOISE</span>
          <span className="ui-control ui-control--sm skills-stage-control">
            <input
              value={draft.denoise}
              className="ui-control__input"
              type="text"
              inputMode="decimal"
              aria-label={t('settings.skills.denoiseAria', { stage: label })}
              onChange={(event) => onFieldChange('denoise', event.target.value)}
            />
          </span>
        </label>
      </div>

      <div className="skills-stage-sampling">
        <label className="skills-stage-field">
          <span>STEPS</span>
          <span className="ui-control ui-control--sm skills-stage-control">
            <input
              value={draft.steps}
              className="ui-control__input"
              type="text"
              inputMode="numeric"
              aria-label={t('settings.skills.stepsAria', { stage: label })}
              onChange={(event) => onFieldChange('steps', event.target.value)}
            />
          </span>
        </label>
        <label className="skills-stage-field">
          <span>CFG</span>
          <span className="ui-control ui-control--sm skills-stage-control">
            <input
              value={draft.cfg}
              className="ui-control__input"
              type="text"
              inputMode="decimal"
              aria-label={t('settings.skills.cfgAria', { stage: label })}
              onChange={(event) => onFieldChange('cfg', event.target.value)}
            />
          </span>
        </label>
        <label className="skills-stage-field">
          <span>SEED</span>
          <span className="ui-control ui-control--sm skills-stage-control">
            <input
              value={draft.seed}
              className="ui-control__input"
              type="text"
              inputMode="numeric"
              placeholder={t('settings.skills.seedAuto')}
              aria-label={t('settings.skills.seedAria', { stage: label })}
              onChange={(event) => onFieldChange('seed', event.target.value)}
            />
          </span>
        </label>
      </div>
    </>
  )
}