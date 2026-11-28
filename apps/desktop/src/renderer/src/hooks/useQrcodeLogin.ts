import { useCallback, useEffect, useRef, useState } from 'react'
import { qrSvgPath } from './qrcode'
import {
  issueLoginQrcode,
  fetchQrcodeStatus,
  type QrcodeIssue,
  type QrcodeStatusResult,
} from '@client-core/api/qrcode'

/**
 * 网页端扫码登录的统一状态机（桌面登录页）。
 *
 * 与后端 `POST /auth/qrcode/issue` + `GET /auth/qrcode/status` 一一对应：
 *   issue → pending →（App preview）scanned →（App confirm）confirmed → 领取 token
 *                        └──────────（App cancel）canceled
 * 过期只发生在网页端本地倒计时归零，或轮询返回 410 之后，此时只能刷新重新签发。
 */

export type QrcodeLoginPhase =
  | 'idle'
  | 'loading'
  | 'pending'
  | 'scanned'
  | 'confirmed'
  | 'canceled'
  | 'expired'
  | 'error'

export interface QrcodeLoginOptions {
  /** 轮询到 confirmed 且拿到一次性令牌时回调，由调用方落地登录与跳转 */
  onConfirm: (result: QrcodeStatusResult) => void | Promise<void>
}

const POLL_INTERVAL = 2000
const DEFAULT_TTL_MS = 60_000

export interface QrcodeLoginState {
  phase: QrcodeLoginPhase
  path: string
  cellCount: number
  remaining: number
  scannedName: string
  hint: string
  issue: () => Promise<void>
  resume: () => boolean
  stop: () => void
  dispose: () => void
}

export function useQrcodeLogin(options: QrcodeLoginOptions): QrcodeLoginState {
  const { onConfirm } = options
  const [phase, setPhase] = useState<QrcodeLoginPhase>('idle')
  const [path, setPath] = useState('')
  const [cellCount, setCellCount] = useState(0)
  const [remaining, setRemaining] = useState(0)
  const [scannedName, setScannedName] = useState('')
  const [hint, setHint] = useState('')

  const ticketRef = useRef<QrcodeIssue | null>(null)
  const expiresAtRef = useRef(0)
  const countdownTimer = useRef(0)
  const pollTimer = useRef(0)
  const disposed = useRef(false)
  const phaseRef = useRef<QrcodeLoginPhase>('idle')
  const remainingRef = useRef(0)

  const setPhaseSafe = useCallback((next: QrcodeLoginPhase) => {
    phaseRef.current = next
    setPhase(next)
  }, [])

  const renderQr = useCallback((text: string) => {
    const rendered = qrSvgPath(text)
    setCellCount(rendered.size)
    setPath(rendered.path)
  }, [])

  const stopCountdown = useCallback(() => {
    if (countdownTimer.current) {
      window.clearInterval(countdownTimer.current)
      countdownTimer.current = 0
    }
  }, [])

  const stopPolling = useCallback(() => {
    if (pollTimer.current) {
      window.clearTimeout(pollTimer.current)
      pollTimer.current = 0
    }
  }, [])

  const stop = useCallback(() => {
    stopCountdown()
    stopPolling()
  }, [stopCountdown, stopPolling])

  const startCountdown = useCallback(() => {
    stopCountdown()
    const tick = () => {
      const next = Math.max(0, Math.round((expiresAtRef.current - Date.now()) / 1000))
      remainingRef.current = next
      setRemaining(next)
      if (next > 0) return
      stop()
      if (phaseRef.current === 'pending' || phaseRef.current === 'scanned') {
        setHint('二维码已过期，请刷新后重新扫描')
        setPhaseSafe('expired')
      }
    }
    tick()
    countdownTimer.current = window.setInterval(tick, 1000)
  }, [setPhaseSafe, stop, stopCountdown])

  const schedulePoll = useCallback(() => {
    const ticket = ticketRef.current
    if (!ticket) return
    stopPolling()
    const code = ticket.code

    pollTimer.current = window.setTimeout(async () => {
      try {
        const status = await fetchQrcodeStatus(code)
        if (disposed.current) return

        if (status.status === 'scanned') {
          setPhaseSafe('scanned')
          setScannedName(status.user?.nickname ?? '')
          schedulePoll()
          return
        }

        if (status.status === 'canceled') {
          stop()
          setHint('本次授权已在移动端取消，请重新扫码')
          setPhaseSafe('canceled')
          return
        }

        if (status.status === 'confirmed') {
          if (status.token) {
            stop()
            setPhaseSafe('confirmed')
            await onConfirm(status)
            return
          }
          // 令牌只在第一次轮询里出现：走到这里说明本页不是首个领取方
          stop()
          setHint('二维码已被使用，请刷新后重新扫码')
          setPhaseSafe('expired')
          return
        }

        if (remainingRef.current > 0) schedulePoll()
      } catch (err) {
        if (disposed.current) return
        stop()
        setHint(err instanceof Error ? err.message : '二维码已失效，请刷新后重试')
        setPhaseSafe('expired')
      }
    }, POLL_INTERVAL)
  }, [onConfirm, setPhaseSafe, stop, stopPolling])

  /** 签发一枚新码（首次进入、手动刷新、过期重试都走这里） */
  const issue = useCallback(async () => {
    stop()
    setHint('')
    setScannedName('')
    setRemaining(0)
    remainingRef.current = 0
    setPhaseSafe('loading')

    try {
      const issued = await issueLoginQrcode()
      if (disposed.current) return
      ticketRef.current = issued
      renderQr(issued.scanUrl)
      // expiresAt 为毫秒时间戳，缺失时按后端默认 60s 兜底
      expiresAtRef.current = issued.expiresAt || Date.now() + DEFAULT_TTL_MS
      setPhaseSafe('pending')
      startCountdown()
      schedulePoll()
    } catch (err) {
      if (disposed.current) return
      setHint(err instanceof Error ? err.message : '二维码签发失败，请稍后重试')
      setPhaseSafe('error')
    }
  }, [renderQr, schedulePoll, setPhaseSafe, startCountdown, stop])

  /** 票还活着就接着用（切走再切回时不必重新签发），返回是否复用成功 */
  const resume = useCallback(() => {
    const alive =
      !!ticketRef.current &&
      expiresAtRef.current > Date.now() &&
      (phaseRef.current === 'pending' || phaseRef.current === 'scanned')
    if (!alive) return false
    startCountdown()
    schedulePoll()
    return true
  }, [schedulePoll, startCountdown])

  /** 组件卸载时调用，避免离开页面后仍在轮询 / 倒计时 */
  const dispose = useCallback(() => {
    disposed.current = true
    stop()
  }, [stop])

  useEffect(() => {
    return () => {
      disposed.current = true
      stop()
    }
  }, [stop])

  return {
    phase,
    path,
    cellCount,
    remaining,
    scannedName,
    hint,
    issue,
    resume,
    stop,
    dispose,
  }
}