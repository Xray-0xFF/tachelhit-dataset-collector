import { useCallback } from 'react'
import { useSearchParams } from 'react-router'

/** The address bar's current value of a parameter, even before React re-renders. */
export const currentParam = (key: string) => new URLSearchParams(window.location.search).get(key) ?? ''

/**
 * Filters kept in the address, so a filtered list can be shared or reloaded.
 * Updates start from the address bar itself: React Router's own "previous
 * value" can be out of date when two filters change in quick succession.
 */
export function useQueryFilters() {
  const [params, setParams] = useSearchParams()
  const update = useCallback((values: Record<string, string>) => {
    const next = new URLSearchParams(window.location.search)
    for (const [k, v] of Object.entries(values)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    setParams(next, { replace: true })
  }, [setParams])
  return [params, update] as const
}
