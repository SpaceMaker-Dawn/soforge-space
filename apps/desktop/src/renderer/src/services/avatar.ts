import { useEffect, useState } from 'react'
import { getApiConfig } from '@client-core/api/request'
import { resolveMediaUrl } from '@client-core/api/media'
import { useStore } from '@/runtime/store'
import { authStore } from '@/runtime/services/auth'

export interface AccountAvatar {
  avatarUrl: string
  showAvatarImage: boolean
  onAvatarError: () => void
}

/** 账号头像：/files/... 由 api 子域提供；开发态基址是同源 /api/v1，交给 Vite 代理原样保留。 */
export function useAccountAvatar(): AccountAvatar {
  const auth = useStore(authStore)
  const [failed, setFailed] = useState(false)

  const base = getApiConfig().baseURL ?? ''
  const mediaBase = /^https?:\/\//i.test(base) ? new URL(base).origin : ''
  const avatarUrl = resolveMediaUrl(
    auth.profile?.avatarUrl || auth.session?.user.avatarUrl || '',
    mediaBase,
  )

  useEffect(() => {
    setFailed(false)
  }, [avatarUrl])

  return {
    avatarUrl,
    showAvatarImage: Boolean(avatarUrl) && !failed,
    onAvatarError: () => setFailed(true),
  }
}