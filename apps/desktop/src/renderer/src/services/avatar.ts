import { useEffect, useState } from 'react'
import { mediaBase } from '@core/api/media'
import { IDENTITY_API_BASE } from '@core/api/identity'
import { useStore } from '@/runtime/store'
import { authStore } from '@/runtime/services/auth'
import { resolveAccountAvatarUrl } from './avatar-url'

export interface AccountAvatar {
  avatarUrl: string
  showAvatarImage: boolean
  onAvatarError: () => void
}

/** 账号头像：把接口返回的相对媒体路径解析到账号 API 的媒体源。 */
export function useAccountAvatar(): AccountAvatar {
  const auth = useStore(authStore)
  const [failed, setFailed] = useState(false)

  const avatarUrl = resolveAccountAvatarUrl(
    auth.profile?.avatarUrl || auth.session?.user.avatarUrl || '',
    mediaBase(),
    IDENTITY_API_BASE,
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
