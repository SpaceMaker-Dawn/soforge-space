import type { ReactNode } from 'react'
import { slotsService } from '@/runtime'
import { ErrorBoundary } from './ErrorBoundary'

interface ContributionHostProps {
  owner: string
  render: () => ReactNode
}

/** 单个插件贡献的渲染边界：抛错只降级该贡献，不拖垮宿主界面 */
export function ContributionHost({ owner, render }: ContributionHostProps) {
  return (
    <ErrorBoundary
      onError={(error) => {
        try {
          slotsService.reportRenderError(owner, error)
        } catch {
          // 上报失败也不能让错误冒泡
        }
      }}
    >
      {render()}
    </ErrorBoundary>
  )
}