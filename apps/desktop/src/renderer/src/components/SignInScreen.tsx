import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { UiModal } from '@spaceforge/react-ui'
import type { LoginResult } from '@core/api/auth'
import type { QrcodeStatusResult } from '@core/api/qrcode'
import { useI18n } from '@/i18n'
import { qrSvgPath } from '@/hooks/qrcode'
import { useQrcodeLogin } from '@/hooks/useQrcodeLogin'
import {
  enrollmentComplete,
  enrollmentSetup,
  login,
  loginMfa,
  signIn,
} from '@/services/auth'
import { showToast } from '@/services/toast'
import { copyPlainText } from '@/workspace/utils'

type LoginMode = 'qrcode' | 'email'
type Step = 'password' | 'mfa' | 'enroll' | 'recovery'

type LegalDocId = 'user' | 'service'

interface LegalSection {
  heading: string
  paragraphs?: string[]
  items?: string[]
}

interface LegalDocument {
  id: LegalDocId
  title: string
  updatedAt: string
  summary: string
  sections: LegalSection[]
}

interface SignInScreenProps {
  notice?: string
  version: string
  onSignedIn: () => void
  /** 1069：登录后置后登录页可从工作台进入，提供关闭返回 */
  onClose?: () => void
}

function qrLoginResult(status: QrcodeStatusResult, fallbackUser: string): LoginResult {
  return {
    token: status.token ?? '',
    refreshToken: status.refreshToken ?? '',
    expiresIn: status.tokenExpiresIn || 7200,
    userId: status.user?.id ?? '',
    email: status.user?.email ?? '',
    nickname: status.user?.nickname ?? fallbackUser,
    avatarUrl: '',
    role: 'user',
    // 扫码通道已在手机端完成确认，不存在待走的 MFA 分支
    mfaRequired: false,
    mfaEnrollmentRequired: false,
  }
}

export function SignInScreen({ notice, version, onSignedIn, onClose }: SignInScreenProps) {
  const { t, locale } = useI18n()

  const [loginMode, setLoginMode] = useState<LoginMode>('qrcode')
  const [step, setStep] = useState<Step>('password')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [keepLogin, setKeepLogin] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const [code, setCode] = useState('')
  const [challengeToken, setChallengeToken] = useState('')
  const [enrollmentToken, setEnrollmentToken] = useState('')
  const [secret, setSecret] = useState('')
  const [otpauthUri, setOtpauthUri] = useState('')
  const [enrollQr, setEnrollQr] = useState({ path: '', size: 0 })
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([])
  const [pendingResult, setPendingResult] = useState<LoginResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [legalOpen, setLegalOpen] = useState(false)
  const [legalDocId, setLegalDocId] = useState<LegalDocId>('user')

  const emailInput = useRef<HTMLInputElement | null>(null)
  const codeInput = useRef<HTMLInputElement | null>(null)
  const pendingFocus = useRef<'email' | 'code' | null>(null)
  const initialMode = useRef<LoginMode>(loginMode)

  const legalDoc = useMemo(() => findLegalDocument(legalDocId), [legalDocId])

  const modeMeta = useMemo(
    () =>
      loginMode === 'qrcode'
        ? {
            mono: t('signin.eyebrow'),
            title: t('signin.title'),
            sub: t('signin.desc'),
            cornerLabel: t('signin.qrcodeCorner'),
            cornerIcon: '#i-lock',
          }
        : {
            mono: t('signin.emailEyebrow'),
            title: t('signin.emailTitle'),
            sub: t('signin.emailSub'),
            cornerLabel: t('signin.emailCorner'),
            cornerIcon: '#i-qrcode',
          },
    [loginMode, locale, t],
  )

  const submitLabel = useMemo(() => {
    if (busy) {
      if (step === 'mfa' || step === 'enroll') return t('signin.verifying')
      return t('signin.submitting')
    }
    if (step === 'mfa') return t('signin.mfa.submit')
    if (step === 'enroll') return t('signin.enroll.submit')
    if (step === 'recovery') return t('signin.enroll.done')
    return t('signin.submit')
  }, [busy, step, locale, t])

  // 登录成功回调每渲染都会重建，用 ref 保持扫码 hook 的 onConfirm 稳定，
  // 避免 issue() 换新后挂载副作用被重复触发。
  const onSignedInRef = useRef(onSignedIn)
  useEffect(() => {
    onSignedInRef.current = onSignedIn
  }, [onSignedIn])

  const completeQrLogin = useCallback(
    async (status: QrcodeStatusResult) => {
      if (!status.token) throw new Error(t('signin.status.issueFailed'))
      // 扫码本身已是二次确认，桌面端默认落盘登录态
      await signIn(qrLoginResult(status, t('signin.fallbackUser')), true)
      onSignedInRef.current()
    },
    [t],
  )

  const { phase, path, cellCount, remaining, scannedName, hint, issue, resume, stop, dispose } =
    useQrcodeLogin({ onConfirm: completeQrLogin })

  useEffect(() => {
    if (initialMode.current === 'qrcode') void issue()
  }, [issue])

  useEffect(() => {
    return () => dispose()
  }, [dispose])

  // 对应 Vue 的 nextTick 聚焦：等目标分支渲染完成后再取输入框
  useEffect(() => {
    const target = pendingFocus.current
    if (!target) return
    pendingFocus.current = null
    const element = target === 'email' ? emailInput.current : codeInput.current
    element?.focus()
  }, [step, loginMode])

  const statusText = useMemo(() => {
    switch (phase) {
      case 'loading':
        return t('signin.status.loading')
      case 'pending':
        return t('signin.status.pending')
      case 'scanned':
        return scannedName
          ? t('signin.status.scannedNamed', { name: scannedName })
          : t('signin.status.scanned')
      case 'confirmed':
        return t('signin.status.confirmed')
      case 'canceled':
        return t('signin.status.canceled')
      case 'expired':
        return hint || t('signin.status.expired')
      case 'error':
        return hint || t('signin.status.issueFailed')
      default:
        return ''
    }
  }, [phase, scannedName, hint, locale, t])

  const showMask = ['loading', 'expired', 'canceled', 'error'].includes(phase)

  function maskCode(): string {
    if (phase === 'loading') return 'GENERATING'
    if (phase === 'canceled') return 'CANCELED'
    if (phase === 'error') return 'UNAVAILABLE'
    return 'EXPIRED'
  }

  function describeError(value: unknown) {
    if (value instanceof Error && value.message) return value.message
    return t('signin.failed')
  }

  async function finish(result: LoginResult) {
    await signIn(result, keepLogin)
    onSignedInRef.current()
  }

  async function handleLoginResult(result: LoginResult) {
    if (result.mfaRequired) {
      if (!result.challengeToken) throw new Error(t('signin.failed'))
      setChallengeToken(result.challengeToken)
      setStep('mfa')
      setCode('')
      pendingFocus.current = 'code'
      return
    }
    if (result.mfaEnrollmentRequired) {
      if (!result.enrollmentToken) throw new Error(t('signin.failed'))
      setEnrollmentToken(result.enrollmentToken)
      const setup = await enrollmentSetup(result.enrollmentToken)
      setSecret(setup.secret)
      setOtpauthUri(setup.otpauthUri)
      setEnrollQr(qrSvgPath(setup.otpauthUri))
      setStep('enroll')
      setCode('')
      pendingFocus.current = 'code'
      return
    }
    await finish(result)
  }

  async function submitPassword() {
    if (busy) return
    const account = email.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account)) {
      setError(t('signin.invalidEmail'))
      emailInput.current?.focus()
      return
    }
    if (!password) {
      setError(t('signin.needPassword'))
      return
    }
    setBusy(true)
    setError('')
    try {
      await handleLoginResult(await login(account, password))
    } catch (value) {
      setError(describeError(value))
    } finally {
      setBusy(false)
    }
  }

  async function submitMfa() {
    if (busy) return
    const value = code.trim()
    if (!value) {
      setError(t('signin.mfa.needCode'))
      codeInput.current?.focus()
      return
    }
    setBusy(true)
    setError('')
    try {
      await finish(await loginMfa(challengeToken, value))
    } catch (value) {
      setError(describeError(value))
    } finally {
      setBusy(false)
    }
  }

  async function submitEnrollment() {
    if (busy) return
    const value = code.trim()
    if (!value) {
      setError(t('signin.enroll.needCode'))
      codeInput.current?.focus()
      return
    }
    setBusy(true)
    setError('')
    try {
      const result = await enrollmentComplete(enrollmentToken, value)
      const codes = result.recoveryCodes?.filter(Boolean) ?? []
      if (codes.length) {
        setPendingResult(result)
        setRecoveryCodes(codes)
        setStep('recovery')
        return
      }
      await finish(result)
    } catch (value) {
      setError(describeError(value))
    } finally {
      setBusy(false)
    }
  }

  async function acknowledgeRecovery() {
    if (!pendingResult || busy) return
    setBusy(true)
    setError('')
    try {
      await finish(pendingResult)
    } catch (value) {
      setError(describeError(value))
    } finally {
      setBusy(false)
    }
  }

  function submitEmail() {
    if (step === 'mfa') {
      void submitMfa()
      return
    }
    if (step === 'enroll') {
      void submitEnrollment()
      return
    }
    if (step === 'recovery') {
      void acknowledgeRecovery()
      return
    }
    void submitPassword()
  }

  function backToPassword(focus = true) {
    setStep('password')
    setCode('')
    setChallengeToken('')
    setEnrollmentToken('')
    setSecret('')
    setOtpauthUri('')
    setEnrollQr({ path: '', size: 0 })
    setRecoveryCodes([])
    setPendingResult(null)
    setError('')
    if (focus) pendingFocus.current = 'email'
  }

  function switchMode(next: LoginMode) {
    if (loginMode === next) return
    setError('')
    if (next === 'qrcode') {
      backToPassword(false)
      setLoginMode('qrcode')
      // 票还活着就复用，避免来回切换把码刷掉
      if (!resume()) void issue()
      return
    }
    stop()
    setLoginMode('email')
    // 切到账号密码后直接落到邮箱输入框，少一次点击
    pendingFocus.current = 'email'
  }

  function forgotPassword() {
    showToast(t('signin.forgotToast'))
  }

  function openLegal(id: LegalDocId) {
    setLegalDocId(id)
    setLegalOpen(true)
  }

  async function copyRecovery() {
    const copied = await copyPlainText(recoveryCodes.join('\n'))
    showToast(copied ? t('toasts.copied') : t('toasts.copyFailed'))
  }

  return (
    <section className="signin-screen" aria-label={t('signin.aria')}>
      <div className="signin-fx" aria-hidden="true"></div>

      {onClose && (
        <button
          type="button"
          className="signin-close"
          aria-label={t('signin.return')}
          title={t('signin.return')}
          onClick={onClose}
        >
          <svg className="icon" aria-hidden="true">
            <use href="#i-close" />
          </svg>
          <span>{t('signin.return')}</span>
        </button>
      )}

      <main className="signin-main">
        <section className="login-card">
          <span className="login-corner login-corner--tl"></span>
          <span className="login-corner login-corner--tr"></span>
          <span className="login-corner login-corner--bl"></span>
          <span className="login-corner login-corner--br"></span>

          <button
            type="button"
            className="login-mode-tag"
            onClick={() => switchMode(loginMode === 'qrcode' ? 'email' : 'qrcode')}
          >
            <svg className="icon">
              <use href={modeMeta.cornerIcon} />
            </svg>
            <span>{modeMeta.cornerLabel}</span>
          </button>

          <div className="login-head">
            <p className="login-mono">{modeMeta.mono}</p>
            <h1>{modeMeta.title}</h1>
            <p className="login-sub">{modeMeta.sub}</p>
          </div>

          {notice && (
            <p className="login-note" role="status">
              <svg className="icon">
                <use href="#i-info" />
              </svg>
              <span>{notice}</span>
            </p>
          )}

          {loginMode === 'email' && (
            <form
              className="login-form"
              onSubmit={(event) => {
                event.preventDefault()
                submitEmail()
              }}
            >
              {step === 'mfa' && (
                <>
                  <p className="login-mfa-tip">{t('signin.mfa.desc')}</p>
                  <div className="field login-field">
                    <label className="field-label" htmlFor="signinMfaCode">
                      {t('signin.mfa.code')} <em>2FA CODE</em>
                    </label>
                    <div className="login-control">
                      <svg className="icon login-control-icon">
                        <use href="#i-shield" />
                      </svg>
                      <input
                        id="signinMfaCode"
                        ref={codeInput}
                        value={code}
                        onChange={(event) => setCode(event.target.value)}
                        type="text"
                        maxLength={11}
                        autoComplete="one-time-code"
                        spellCheck={false}
                      />
                    </div>
                  </div>
                  <button type="button" className="login-forgot" onClick={() => backToPassword()}>
                    {t('signin.mfa.back')}
                  </button>
                </>
              )}

              {step === 'enroll' && (
                <>
                  <p className="login-mfa-tip">{t('signin.enroll.desc')}</p>
                  <div className="login-enroll-qr">
                    {enrollQr.path && (
                      <svg
                        viewBox={`0 0 ${enrollQr.size} ${enrollQr.size}`}
                        shapeRendering="crispEdges"
                        role="img"
                        aria-label={t('signin.enroll.title')}
                      >
                        <rect width={enrollQr.size} height={enrollQr.size} fill="#ffffff" />
                        <path d={enrollQr.path} fill="#08080f" />
                      </svg>
                    )}
                  </div>
                  <p className="login-mfa-tip break-all">
                    {t('signin.enroll.secret')}：
                    <span className="login-enroll-secret">{secret}</span>
                    <br />
                    <small>{otpauthUri}</small>
                  </p>
                  <div className="field login-field">
                    <label className="field-label" htmlFor="signinEnrollCode">
                      {t('signin.enroll.code')} <em>6-DIGIT CODE</em>
                    </label>
                    <div className="login-control">
                      <svg className="icon login-control-icon">
                        <use href="#i-shield" />
                      </svg>
                      <input
                        id="signinEnrollCode"
                        ref={codeInput}
                        value={code}
                        onChange={(event) => setCode(event.target.value)}
                        type="text"
                        maxLength={6}
                        autoComplete="one-time-code"
                        spellCheck={false}
                      />
                    </div>
                  </div>
                  <button type="button" className="login-forgot" onClick={() => backToPassword()}>
                    {t('signin.mfa.back')}
                  </button>
                </>
              )}

              {step === 'recovery' && (
                <>
                  <p className="login-mfa-tip">{t('signin.enroll.recoveryNote')}</p>
                  <div className="login-enroll-codes">
                    {recoveryCodes.map((item) => (
                      <span key={item}>{item}</span>
                    ))}
                  </div>
                  <button type="button" className="login-forgot" onClick={() => void copyRecovery()}>
                    {t('signin.copyCodes')}
                  </button>
                </>
              )}

              {step === 'password' && (
                <>
                  <div className="field login-field">
                    <label className="field-label" htmlFor="signinEmail">
                      {t('signin.email')} <em>EMAIL</em>
                    </label>
                    <div className="login-control">
                      <svg className="icon login-control-icon">
                        <use href="#i-mail" />
                      </svg>
                      <input
                        id="signinEmail"
                        ref={emailInput}
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        type="email"
                        autoComplete="username"
                        spellCheck={false}
                        placeholder={t('signin.emailPlaceholder')}
                      />
                    </div>
                  </div>

                  <div className="field login-field">
                    <label className="field-label" htmlFor="signinPassword">
                      {t('signin.password')} <em>PASSWORD</em>
                    </label>
                    <div className="login-control">
                      <svg className="icon login-control-icon">
                        <use href="#i-lock" />
                      </svg>
                      <input
                        id="signinPassword"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        placeholder={t('signin.passwordPlaceholder')}
                      />
                      <button
                        type="button"
                        className="login-control-action"
                        aria-label={
                          showPassword ? t('signin.hidePassword') : t('signin.showPassword')
                        }
                        onClick={() => setShowPassword((value) => !value)}
                      >
                        <svg className="icon">
                          <use href={showPassword ? '#i-eye-off' : '#i-eye'} />
                        </svg>
                      </button>
                    </div>
                  </div>

                  <div className="login-mail-aux">
                    <div className="login-remember">
                      <button
                        type="button"
                        className={`login-switch${keepLogin ? ' is-on' : ''}`}
                        role="switch"
                        aria-checked={keepLogin}
                        aria-label={t('signin.keep')}
                        onClick={() => setKeepLogin((value) => !value)}
                      >
                        <span aria-hidden="true"></span>
                      </button>
                      <span className="login-switch-label">{t('signin.keep')}</span>
                    </div>
                    <button type="button" className="login-forgot" onClick={forgotPassword}>
                      {t('signin.forgot')}
                    </button>
                  </div>
                </>
              )}

              {error && (
                <p className="login-error" role="alert">
                  <svg className="icon">
                    <use href="#i-info" />
                  </svg>
                  <span>{error}</span>
                </p>
              )}

              <button type="submit" className="btn btn-primary btn-block login-submit" disabled={busy}>
                {submitLabel}
              </button>
            </form>
          )}

          {loginMode === 'qrcode' && (
            <>
              <div className="login-qr">
                <div className="login-qr-frame">
                  {path && (
                    <svg
                      className="login-qr-svg"
                      viewBox={`0 0 ${cellCount} ${cellCount}`}
                      shapeRendering="crispEdges"
                      role="img"
                      aria-label={t('signin.qrAria')}
                    >
                      <rect width={cellCount} height={cellCount} fill="#ffffff" />
                      <path d={path} fill="#08080f" />
                    </svg>
                  )}

                  {showMask && (
                    <div className="login-qr-mask">
                      <span className="login-qr-mask-code">{maskCode()}</span>
                      {phase !== 'loading' && (
                        <button
                          type="button"
                          className="login-qr-mask-btn"
                          onClick={() => void issue()}
                        >
                          {t('signin.refreshMask')}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <p className={`login-status${phase === 'confirmed' ? ' is-ok' : ''}`}>
                  {statusText}
                  {phase === 'pending' && remaining > 0 && (
                    <span className="login-count">{remaining}s</span>
                  )}
                </p>

                <button className="login-refresh" type="button" onClick={() => void issue()}>
                  {t('signin.refresh')}
                </button>
              </div>

              <ol className="login-steps">
                <li>
                  <b>01</b>
                  <span>{t('signin.steps.one')}</span>
                </li>
                <li>
                  <b>02</b>
                  <span>{t('signin.steps.two')}</span>
                </li>
                <li>
                  <b>03</b>
                  <span>{t('signin.steps.three')}</span>
                </li>
              </ol>
            </>
          )}

          <p className="login-legal">
            {t('signin.legal.prefix')}{' '}
            <button type="button" className="login-link" onClick={() => openLegal('user')}>
              {t('signin.docUser')}
            </button>{' '}
            {t('signin.legal.mid')}{' '}
            <button type="button" className="login-link" onClick={() => openLegal('service')}>
              {t('signin.docService')}
            </button>
          </p>

          <p className="signin-note">{t('signin.note')}</p>

          <footer className="signin-foot">
            <span className="signin-foot-secure">
              <i></i>
              {t('signin.secure')}
            </span>
            <span>{t('signin.foot', { version })}</span>
          </footer>
        </section>
      </main>

      <UiModal
        open={legalOpen}
        onOpenChange={(next) => {
          if (!next) setLegalOpen(false)
        }}
        title={null}
        size="large"
        showClose={false}
        showFooter={false}
        className="sf-site"
      >
        <div className="me-modal-title signin-legal-title">
          <div>
            <p className="mono">{t('signin.legalUpdated', { date: legalDoc.updatedAt })}</p>
            <h2>{legalDoc.title}</h2>
          </div>
          <button
            className="ui-modal__close"
            type="button"
            aria-label={t('window.close')}
            onClick={() => setLegalOpen(false)}
          >
            <svg className="icon" aria-hidden="true">
              <use href="#i-close" />
            </svg>
          </button>
        </div>
        <div className="login-legal-doc">
          <p className="login-legal-summary">{legalDoc.summary}</p>
          {legalDoc.sections.map((section) => (
            <section key={section.heading}>
              <h3>{section.heading}</h3>
              {section.paragraphs?.map((paragraph, index) => (
                <p key={`p-${index}`}>{paragraph}</p>
              ))}
              {section.items && section.items.length > 0 ? (
                <ul>
                  {section.items.map((item, index) => (
                    <li key={`i-${index}`}>{item}</li>
                  ))}
                </ul>
              ) : null}
            </section>
          ))}
        </div>
      </UiModal>
    </section>
  )
}

/* ---------- 登录页协议文案 ----------
   源仓从 `@spaceforge/shared/data/legal` 读取；目标仓尚未移植该模块，
   按迁移约定在组件内本地实现同名查找，内容与源仓逐字一致。 */

const userAgreement: LegalDocument = {
  id: 'user',
  title: '用户协议',
  updatedAt: '2026-09-01',
  summary: '约定账号归属、身份凭证保管、使用行为规范与违规处置方式。',
  sections: [
    {
      heading: '一、协议范围',
      paragraphs: [
        '本协议是您与 SpaceForge Archive（以下称「本平台」）之间就注册、登录及使用账号服务所订立的约定。您点击登录、扫码授权或实际使用本平台服务，即视为已阅读并同意本协议全部内容。',
        '本平台包括网页端、桌面端与移动客户端；同一账号在各端共享身份与权限。',
      ],
    },
    {
      heading: '二、账号与身份凭证',
      items: [
        '账号所有权归本平台所有，您在通过授权后取得使用权，且仅限本人或本单位授权范围内使用。',
        '访问密钥、邮箱口令、扫码登录所用的移动端会话均属于身份凭证，须由您妥善保管，不得转让、出租或共享。',
        '勾选「记住终端」后，本平台会在当前终端保存登录态；请勿在公共设备上启用，使用完毕后应主动退出。',
        '发现凭证泄露或终端遗失时，您应立即在「个人中心 · 安全设置」重置访问密钥并退出全部会话。',
      ],
    },
    {
      heading: '三、使用行为规范',
      paragraphs: ['您承诺在使用本平台时遵守法律法规及所在组织的管理规定，且不得实施下列行为：'],
      items: [
        '上传、生成或传播侵犯他人知识产权、商业秘密或其他合法权益的内容；',
        '以自动化脚本、爬虫等方式批量抓取模型、贴图、音频等资产，或绕过权限与配额限制；',
        '对平台进行反向工程、漏洞探测、压力测试，或干扰服务的正常运行；',
        '冒用他人身份、伪造扫码授权记录，或以其他方式规避审计日志。',
      ],
    },
    {
      heading: '四、内容与数据',
      paragraphs: [
        '您上传至本平台的资产与提示词，其权利归属不因上传而转移；您授予本平台为提供存储、检索、预览与协作所必需的有限使用权。',
        '本平台会记录登录、下载、授权等操作日志用于安全审计，日志留存期限依照平台安全策略执行。',
        '您应自行对重要资产保留备份。因终端故障、误操作导致的数据丢失，本平台在能力范围内协助恢复，但不承担赔偿责任。',
      ],
    },
    {
      heading: '五、违规处置',
      paragraphs: [
        '若您违反本协议，本平台可视情节采取提醒、限制功能、暂停或终止账号等措施，并保留追究法律责任的权利。',
        '对处置结果有异议的，可在收到通知后 15 日内通过平台内申诉入口提交说明，本平台将在 5 个工作日内答复。',
      ],
    },
    {
      heading: '六、协议变更与联系',
      paragraphs: [
        '本平台可能因功能调整或法规要求更新本协议，更新后会在登录页与站内公告提示；继续使用即视为接受更新后的协议。',
        '如对本协议有疑问，可通过 support@krado.cn 与平台运营团队联系。',
      ],
    },
  ],
}

const serviceAgreement: LegalDocument = {
  id: 'service',
  title: '服务协议',
  updatedAt: '2026-09-01',
  summary: '说明服务内容、资产授权范围、可用性承诺、知识产权与责任限制。',
  sections: [
    {
      heading: '一、服务内容',
      paragraphs: [
        '本平台面向 3D 游戏资产生产场景，提供模型、贴图、音频、动画等资产与 AI 提示词的归档、检索、版本管理与协作能力。',
        '部分能力（如扫码登录官网、批量导出、团队协作）需在登录并具备相应权限后方可使用；具体以界面提示为准。',
      ],
    },
    {
      heading: '二、账号授权与设备',
      items: [
        '扫码登录时，移动端仅向网页端授予一次性的登录凭证，授权范围不包含资产下载、删除等高风险操作。',
        '每次扫码授权均会展示发起设备、来源 IP 归属地与有效期，您在移动端确认前应核对上述信息。',
        '二维码有效期为 60 秒，过期、已取消或已被使用的二维码不可复用，需在网页端刷新后重新扫描。',
      ],
    },
    {
      heading: '三、服务可用性',
      paragraphs: [
        '本平台按「现状」提供服务，并尽力保障可用性。计划内维护会提前公告；因网络运营商、终端环境或不可抗力导致的中断，本平台不承担违约责任，但会尽快恢复服务。',
        '平台可能对接口、字段或交互进行调整，重大变更将通过站内公告或邮件提前告知。',
      ],
    },
    {
      heading: '四、知识产权',
      paragraphs: [
        '本平台的界面设计、程序代码、商标与文档等内容的知识产权归本平台或相应权利人所有，未经书面许可不得复制、修改或用于商业目的。',
        '您上传资产的知识产权归您或原权利人所有；因资产权属不清引发的争议，由上传者自行承担。',
      ],
    },
    {
      heading: '五、费用',
      paragraphs: [
        '当前版本的基础功能免费提供。若后续推出付费能力，会在开通前明确价格、计费方式与退订规则，并需您主动确认后生效。',
      ],
    },
    {
      heading: '六、责任限制',
      paragraphs: [
        '在法律允许的范围内，本平台不对间接损失、利润损失或数据损失承担赔偿责任；就单项服务承担的赔偿责任总额，不超过您在过去 12 个月内为该服务实际支付的费用。',
      ],
    },
    {
      heading: '七、法律适用与争议解决',
      paragraphs: [
        '本协议适用中华人民共和国法律。因本协议产生的争议，双方应友好协商；协商不成的，任一方可向平台运营方所在地有管辖权的人民法院提起诉讼。',
      ],
    },
  ],
}

const legalDocuments: LegalDocument[] = [userAgreement, serviceAgreement]

function findLegalDocument(id: LegalDocId): LegalDocument {
  return legalDocuments.find((doc) => doc.id === id) ?? userAgreement
}