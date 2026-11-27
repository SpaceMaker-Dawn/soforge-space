import { useMemo } from 'react'
import { slotsService, useStore, type SlotName } from '@/runtime'
import { ContributionHost } from './ContributionHost'

interface SlotHostProps {
  slot: SlotName
  context?: Record<string, unknown>
}

export function SlotHost({ slot, context }: SlotHostProps) {
  const registry = useStore(slotsService.store)
  const contributions = registry[slot] ?? []
  const frozenContext = useMemo(() => Object.freeze({ ...(context ?? {}) }), [context])

  return (
    <>
      {contributions.map((contribution) => (
        <ContributionHost
          key={`${contribution.owner}:${contribution.id}`}
          owner={contribution.owner}
          render={() => contribution.render(frozenContext)}
        />
      ))}
    </>
  )
}