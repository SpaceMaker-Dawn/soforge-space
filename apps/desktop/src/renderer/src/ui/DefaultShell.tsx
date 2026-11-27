import type { ReactNode } from 'react'
import type { ShellRegion, SlotName } from '@/runtime'
import { RenderRegion } from './RenderRegion'

interface DefaultShellProps {
  renderRegion: (region: ShellRegion) => ReactNode
  renderSlot: (slot: SlotName) => ReactNode
}

export function DefaultShell({ renderRegion }: DefaultShellProps) {
  return (
    <div className="console">
      <div className="console-frame">
        <RenderRegion render={() => renderRegion('sidebar')} />
        <section className="stage">
          <RenderRegion render={() => renderRegion('stageHeader')} />
          <div className="stage-scroll">
            <RenderRegion render={() => renderRegion('thread')} />
            <RenderRegion render={() => renderRegion('composer')} />
          </div>
        </section>
      </div>
      <RenderRegion render={() => renderRegion('overlay')} />
    </div>
  )
}