import type { ReactNode } from 'react'

export function RenderRegion({ render }: { render: () => ReactNode }) {
  return <>{render()}</>
}