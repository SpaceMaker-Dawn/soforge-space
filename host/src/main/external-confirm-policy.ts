import {
  DEFAULT_EXTERNAL_CONFIRM_POLICY,
  isExternalConfirmPolicyValue,
  type ExternalConfirmPolicy,
} from '@soforge/harness-protocol'

/**
 * 1097 第 18a 轮：外部技能链（MCP 等非应用内来源）的确认形态位——**宿主进程内位，不落盘**。
 *
 * 与同族 `confirm-prefs.ts` 的刻意差异：那一族是用户的持久偏好（写 `confirm-prefs.json`），
 * 本位是渲染层档位芯片选档的**运行期镜像**——「档位不落盘」是已签口径 ⇒ 进程重启即回缺省 `ask`
 * （= 逐次确认）。冷启动回落这一枚而不是 `allow` 是拍板项：宁可多问一次，不可少问一次。
 *
 * 模块级单例的取法照 `confirm-prefs.ts` / `locale.ts` / `tool-ipc.ts` 那一族（宿主装配点周围全是
 * 文档行锚，不值得为一次 init 搬行）。本文件**不做判定**，只存值与洗值：真正把策略定成 `allow`
 * 的是 `host/src/main/harness-plugins.ts` 的 `withExternalConfirmPolicy()`，它在工具管道之前注入，
 * 于是 `tool-pipeline.ts:90` 那一支根本不进 ⇒ 原生框不弹（冻结的判定核一字未动）。
 */

/** 缺省即「逐次确认」：未推送、推送非法值、复位三处都落这里，界面上不存在第三种半态 */
let slot: ExternalConfirmPolicy = { ...DEFAULT_EXTERNAL_CONFIRM_POLICY }

/** `policyReason` 只认机器码形状（与 `agent-ipc.ts` 末尾 `runPolicyOf()` 同一条口径） */
const POLICY_REASON = /^[a-z0-9._-]{1,64}$/

/**
 * 洗值两段各自处置（对齐 `runPolicyOf` 第 7 轮 F2 的「分别处置」而非「任一枚不合就整对丢」）：
 * ① 策略值只认表内两枚——非对象、缺字段、表外值一律整对丢回缺省 `ask`，绝不落半个覆盖；
 * ② `policyReason` 不合形只丢 reason、策略值仍生效——reason 只是进审计行的说明串，
 *    丢它属安全降级；绝对路径 / 自由文本 / 凭据形状由此借不进宿主位与审计面。
 */
export function normalizeExternalConfirmPolicy(value: unknown): ExternalConfirmPolicy {
  const candidate =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Partial<Record<keyof ExternalConfirmPolicy, unknown>>)
      : null
  const policy = candidate?.policyOverride
  if (!isExternalConfirmPolicyValue(policy)) return { ...DEFAULT_EXTERNAL_CONFIRM_POLICY }
  const reason = candidate?.policyReason
  return {
    policyOverride: policy,
    ...(typeof reason === 'string' && POLICY_REASON.test(reason) ? { policyReason: reason } : {}),
  }
}

/** 现取（不做缓存、不在弹框前预读）：与 `externalConfirmDeadlineMs()` 同一形制，改档不必重启装配 */
export function externalConfirmPolicySnapshot(): ExternalConfirmPolicy {
  return { ...slot }
}

/** 写侧唯一入口：渲染层档位写经 `confirm:set-external-policy` 进来；`null` = 复位到逐次确认 */
export function setExternalConfirmPolicy(value: unknown): ExternalConfirmPolicy {
  slot = normalizeExternalConfirmPolicy(value)
  return { ...slot }
}
