import { useEffect, useMemo, useRef, useState } from 'react'
import { UiButton, UiModal, UiSelect } from '@spaceforge/react-ui'
import type { UiSelectOption, UiSelectValue } from '@spaceforge/react-ui'
import { useI18n } from '@/i18n'
import { showSystemNotification } from '@/services/desktop'
import { comfyViewUrl } from '@/workspace/data/comfyClient'
import { resolvePromptPresets } from '@desktop/shared/workspace'
import { pickInitialAgentId } from '@desktop/shared/agents'
import { loadPromptPresets, usePromptPresets } from '@/services/prompt-presets'
import type { AgentPresetDescriptor, AgentRunRecordSummary, AgentRunSnapshot } from '@desktop/shared/ipc'

interface AgentStepImage {
  index: number
  filename: string
  subfolder?: string
  type?: string
  url: string
  mimeType: string
}
import {
  applyAgentStep,
  bindAgentStepEvents,
  cancelAgentRun,
  confirmAgentRun,
  currentUserId,
  loadAgentCatalog,
  loadAgentHistory,
  loadAgentSettings,
  promoteQueuedRun,
  refreshAgentRun,
  resumeAgentRun,
  setAgentEnabled as _setAgentEnabled,
  startAgentRun,
  useAgentRunState,
} from '@/services/agents'

void _setAgentEnabled

interface AgentRunModalProps {
  open: boolean
  onClose: () => void
  /** 1082：从斜杠面板选中打开时的预选智能体；缺省/不在目录时回落首个 */
  initialAgentId?: string | null
}

type Mode = 'extract' | 'create'

function isTerminal(status: string): boolean {
  return status === 'succeeded' || status === 'partial' || status === 'failed' || status === 'cancelled'
}

/** 等待确认时的文案：取 gate 步骤自带的 confirmText，缺失则回落词条 */
function gateHintOf(snapshot: AgentRunSnapshot): string | null {
  for (const step of snapshot.steps) {
    if (step.kind !== 'gate') continue
    const text = (step.output as { confirmText?: unknown } | undefined)?.confirmText
    if (typeof text === 'string' && text.trim()) return text
  }
  return null
}

function stepImages(snapshot: AgentRunSnapshot): AgentStepImage[] {  const images: AgentStepImage[] = []
  for (const step of snapshot.steps) {
    const list = (step.output as { images?: AgentStepImage[] } | undefined)?.images
    if (Array.isArray(list)) images.push(...list)
  }
  return images
}

/** 1070/1078：会话内智能体运行弹窗（多智能体：选择器按 agents.list 目录，历史按所选智能体重载）。 */
export function AgentRunModal({ open, onClose, initialAgentId }: AgentRunModalProps) {
  const { t } = useI18n()
  const runState = useAgentRunState()
  const promptPresets = usePromptPresets()
  const [agents, setAgents] = useState<AgentPresetDescriptor[]>([])
  const [agentId, setAgentId] = useState('')
  const [mode, setMode] = useState<Mode>('extract')
  const [chapterText, setChapterText] = useState('')
  const [instruction, setInstruction] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [viewingHistory, setViewingHistory] = useState<AgentRunRecordSummary | null>(null)
  /** 2026-12-02：本次提交进入队列时的提示（含位次） */
  const [queueNotice, setQueueNotice] = useState('')
  const pollRef = useRef<number | null>(null)
  const noticedAttentionRunRef = useRef('')
  const agentIdRef = useRef('')
  const historyRequestRef = useRef(0)

  const active = runState.active
  const queuedRuns = runState.queue

  useEffect(() => {
    const off = bindAgentStepEvents((agentRunId, step) => applyAgentStep(agentRunId, step))
    return off
  }, [])

  // awaiting-confirmation 是 Agent 等待用户授权的显式状态；只提示一次，避免轮询重复。
  useEffect(() => {
    if (!active || active.status !== 'awaiting-confirmation') {
      noticedAttentionRunRef.current = ''
      return
    }
    if (noticedAttentionRunRef.current === active.agentRunId) return
    noticedAttentionRunRef.current = active.agentRunId
    void showSystemNotification({
      category: 'permission-request',
      title: t('settings.general.permissionRequest'),
      body: t('settings.general.permissionRequestDesc'),
    }).catch(() => undefined)
  }, [active?.agentRunId, active?.status])

  // 打开弹窗：先加载智能体目录与启停设置，再按预选（或首个）智能体载入历史。
  useEffect(() => {
    if (!open) return
    let cancelled = false
    setError('')
    setViewingHistory(null)
    loadPromptPresets(currentUserId())
    void (async () => {
      try {
        const list = await loadAgentCatalog()
        if (cancelled) return
        setAgents(list)
        const selectedAgentId = pickInitialAgentId(list, initialAgentId)
        agentIdRef.current = selectedAgentId
        setAgentId(selectedAgentId)
        const userId = currentUserId()
        await loadAgentSettings(userId)
        if (cancelled) return
        await reloadAgentHistory(selectedAgentId, (cause) => {
          if (!cancelled) setError(cause instanceof Error ? cause.message : '智能体历史加载失败')
        })
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : '智能体目录加载失败')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [open, initialAgentId])

  // 历史按所选智能体重载；快速切换时晚到的旧响应以最后一次选择为准再收敛一次，避免串历史。
  async function reloadAgentHistory(nextAgentId: string, onError: (cause: unknown) => void): Promise<void> {
    const request = ++historyRequestRef.current
    try {
      await loadAgentHistory(currentUserId(), nextAgentId || undefined)
    } catch (cause) {
      if (request === historyRequestRef.current) onError(cause)
      return
    }
    if (request === historyRequestRef.current || agentIdRef.current === nextAgentId) return
    historyRequestRef.current += 1
    try {
      await loadAgentHistory(currentUserId(), agentIdRef.current || undefined)
    } catch {
      /* 收敛失败保留现有历史，下一次选择会重新加载 */
    }
  }

  async function selectAgent(next: UiSelectValue): Promise<void> {
    if (typeof next !== 'string' || !next || next === agentId) return
    agentIdRef.current = next
    setAgentId(next)
    setError('')
    setViewingHistory(null)
    await reloadAgentHistory(next, (cause) => {
      setError(cause instanceof Error ? cause.message : '智能体历史加载失败')
    })
  }

  // 运行中轮询快照兜底（步骤事件丢失时仍能收敛终态）
  useEffect(() => {
    if (!active || isTerminal(active.status)) return
    pollRef.current = window.setInterval(() => {
      void refreshAgentRun(active.agentRunId).then((snapshot) => {
        if (isTerminal(snapshot.status)) {
          if (pollRef.current) window.clearInterval(pollRef.current)
          // 按当前所选智能体重载历史；运行期选择器禁用，正常情况与 snapshot.presetId 一致。
          void loadAgentHistory(currentUserId(), agentIdRef.current || snapshot.presetId).then(() => {
            // 队列推进：当前运行结束后把第一个排队运行接上来
            void promoteQueuedRun()
          })
        }
      }).catch(() => undefined)
    }, 1200)
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current)
    }
  }, [active])

  const agent = useMemo(() => agents.find((item) => item.presetId === agentId) ?? null, [agents, agentId])
  const agentOptions = useMemo<UiSelectOption[]>(
    () =>
      agents.map((item) => ({
        label: item.name,
        description: item.description,
        value: item.presetId,
        disabled: !item.available,
      })),
    [agents],
  )
  const running = active != null && !isTerminal(active.status)
  const resolvedPromptPresets = useMemo(
    () => resolvePromptPresets(`${instruction}\n${chapterText}`, promptPresets),
    [chapterText, instruction, promptPresets],
  )
  const structured = (viewingHistory?.outputs ?? active?.outputs ?? null) as
    | { structured?: Record<string, unknown>; images?: unknown[] }
    | null
  const resultImages = viewingHistory
    ? ((viewingHistory.outputs?.images as AgentStepImage[] | undefined) ?? [])
    : active
      ? stepImages(active)
      : []

  async function submit() {
    setError('')
    if (!agent) {
      setError(t('agents.error.noAgent'))
      return
    }
    if (!currentUserId()) {
      setError(t('agents.error.loginRequired'))
      return
    }
    if (mode === 'extract' && !chapterText.trim()) {
      setError(agent.inputHints?.extractEmptyError ?? t('agents.error.needChapter'))
      return
    }
    if (mode === 'create' && !instruction.trim() && !chapterText.trim()) {
      setError(t('agents.error.needInstruction'))
      return
    }
    setSubmitting(true)
    setViewingHistory(null)
    try {
      const presetInput = resolvedPromptPresets.prompt
        ? {
            promptPresetText: resolvedPromptPresets.prompt,
            ...(resolvedPromptPresets.negativePrompt
              ? { promptPresetNegative: resolvedPromptPresets.negativePrompt }
              : {}),
            promptPresetIds: resolvedPromptPresets.presetIds,
          }
        : {}
      const snapshot = await startAgentRun(agent.presetId, {
        mode,
        ...(mode === 'extract' ? { chapterText } : { instruction: instruction || chapterText, ...(chapterText ? { chapterText } : {}) }),
        ...presetInput,
      })
      setQueueNotice(
        snapshot.status === 'queued' && snapshot.queuePosition
          ? t('agents.queue.enqueued', { position: snapshot.queuePosition })
          : '',
      )
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '运行发起失败')
    } finally {
      setSubmitting(false)
    }
  }

  async function cancel() {
    if (!active) return
    try {
      await cancelAgentRun(active.agentRunId)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '取消失败')
    }
  }

  /** 人工确认门：approve 继续出图，reject 终止运行 */
  async function decide(decision: 'approve' | 'reject') {
    if (!active) return
    try {
      setError('')
      await confirmAgentRun(active.agentRunId, decision)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '确认失败')
    }
  }

  /** 失败/中断后续跑：已完成步骤复用，从第一个未成功步骤继续 */
  async function resume() {
    if (!active) return
    try {
      setError('')
      await resumeAgentRun(active.agentRunId)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '续跑失败')
    }
  }

  return (
    <UiModal
      open={open}
      onOpenChange={(next) => {
        if (!next && !running) onClose()
      }}
      title={t('agents.modal.title')}
      description={agent?.description ?? t('agents.modal.descFallback')}
      size="large"
      footer={
        <>
          {active?.status === 'awaiting-confirmation' ? (
            <>
              <UiButton variant="secondary" size="small" onClick={() => void decide('reject')}>
                {t('agents.action.reject')}
              </UiButton>
              <UiButton size="small" onClick={() => void decide('approve')}>
                {t('agents.action.confirm')}
              </UiButton>
            </>
          ) : running ? (
            <UiButton variant="secondary" size="small" onClick={() => void cancel()}>
              {t('agents.action.cancel')}
            </UiButton>
          ) : (
            <>
              {active && (active.status === 'failed' || active.status === 'interrupted') && (
                <UiButton variant="secondary" size="small" disabled={submitting} onClick={() => void resume()}>
                  {t('agents.action.resume')}
                </UiButton>
              )}
              <UiButton variant="secondary" size="small" onClick={onClose}>
                {t('agents.action.close')}
              </UiButton>
            </>
          )}
          <UiButton size="small" disabled={submitting || !agent} loading={submitting} onClick={() => void submit()}>
            {running ? t('agents.action.enqueue') : t('agents.action.run')}
          </UiButton>
        </>
      }
    >
      <div className="agent-run">
        <div className="agent-run-form">
          <div className="agent-run-agent-select">
            <span>{t('agents.modal.agentLabel')}</span>
            <UiSelect
              options={agentOptions}
              value={agentId || null}
              disabled={agentOptions.length === 0 || running}
              onValueChange={(value) => void selectAgent(value)}
            />
          </div>
          <div className="agent-run-modes" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'extract'}
              className={`agent-run-mode${mode === 'extract' ? ' is-active' : ''}`}
              onClick={() => setMode('extract')}
            >
              {agent?.inputHints?.extractLabel ?? t('agents.mode.extract')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'create'}
              className={`agent-run-mode${mode === 'create' ? ' is-active' : ''}`}
              onClick={() => setMode('create')}
            >
              {agent?.inputHints?.createLabel ?? t('agents.mode.create')}
            </button>
          </div>
          <textarea
            className="agent-run-input"
            rows={6}
            value={chapterText}
            placeholder={agent?.inputHints?.extractPlaceholder ?? t('agents.input.chapterPlaceholder')}
            onChange={(event) => setChapterText(event.target.value)}
          />
          {mode === 'create' && (
            <input
              className="agent-run-input"
              value={instruction}
              placeholder={agent?.inputHints?.instructionPlaceholder ?? t('agents.input.instructionPlaceholder')}
              onChange={(event) => setInstruction(event.target.value)}
            />
          )}
          {resolvedPromptPresets.matched.length > 0 && (
            <div className="agent-run-presets" aria-live="polite">
              <span>{t('agents.input.presetHint')}</span>
              <div>
                {resolvedPromptPresets.matched.map((preset) => (
                  <em key={preset.id}>{preset.name}</em>
                ))}
              </div>
            </div>
          )}
          {queueNotice && (
            <p className="agent-run-queue-notice" role="status">
              {queueNotice}
            </p>
          )}
          {error && (
            <p className="agent-run-error" role="alert">
              {error}
            </p>
          )}
        </div>

        {active && (
          <div className="agent-run-progress">
            <div className="agent-run-progress-head">
              <span>{t('agents.progress.title')}</span>
              {active.status === 'queued' && active.queuePosition ? (
                <em className="agent-run-queue-position">
                  {t('agents.queue.position', { position: active.queuePosition })}
                </em>
              ) : null}
              {queuedRuns.length > 0 ? (
                <em className="agent-run-queue-position">{t('agents.queue.pending', { count: queuedRuns.length })}</em>
              ) : null}
              <b className={`agent-run-status is-${active.status}`}>{t(`agents.status.${active.status}`)}</b>
            </div>
            {active.status === 'awaiting-confirmation' && (
              <p className="agent-run-gate" role="status">
                {gateHintOf(active) ?? t('agents.gate.hint')}
              </p>
            )}
            <ol className="agent-run-steps">
              {active.steps.map((step) => (
                <li key={step.stepId} className={`agent-run-step is-${step.status}`}>
                  <span className="agent-run-step-kind">{t(`agents.kind.${step.kind}`)}</span>
                  <span className="agent-run-step-title">{step.title}</span>
                  <span className="agent-run-step-state">{t(`agents.status.${step.status}`)}</span>
                  {typeof step.durationMs === 'number' && step.durationMs > 0 && (
                    <span className="agent-run-step-duration">{(step.durationMs / 1000).toFixed(1)}s</span>
                  )}
                  {step.error && <small className="agent-run-step-error">{step.error.message}</small>}
                </li>
              ))}
            </ol>
            {active.error && !running && (
              <p className="agent-run-error" role="alert">
                {active.error.message}
              </p>
            )}
          </div>
        )}

        {resultImages.length > 0 && (
          <div className="agent-run-images">
            {resultImages.map((image) => (
              <img
                key={`${image.filename}-${image.index}`}
                src={comfyViewUrl({ filename: image.filename, subfolder: image.subfolder, type: image.type })}
                alt={t('agents.result.imageAlt')}
              />
            ))}
          </div>
        )}

        {structured?.structured && (
          <div className="agent-run-character">
            <h3>{t('agents.result.structuredTitle')}</h3>
            <dl>
              {Object.entries(structured.structured).map(([key, value]) => {
                const fieldKey = `agents.fields.${key}`
                const label = t(fieldKey)
                return (
                  <div key={key} className="agent-run-character-row">
                    <dt>{label === fieldKey ? key : label}</dt>
                    <dd>{typeof value === 'string' ? value : JSON.stringify(value)}</dd>
                  </div>
                )
              })}
            </dl>
          </div>
        )}

        {runState.history.length > 0 && !running && (
          <div className="agent-run-history">
            <h3>{t('agents.history.title')}</h3>
            <ul>
              {runState.history.slice(0, 8).map((record) => (
                <li key={record.agentRunId}>
                  <button
                    type="button"
                    className={`agent-run-history-item${viewingHistory?.agentRunId === record.agentRunId ? ' is-active' : ''}`}
                    onClick={() => setViewingHistory(viewingHistory?.agentRunId === record.agentRunId ? null : record)}
                  >
                    <span>{new Date(record.updatedAt).toLocaleString()}</span>
                    <b className={`agent-run-status is-${record.status}`}>{t(`agents.status.${record.status}`)}</b>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </UiModal>
  )
}
