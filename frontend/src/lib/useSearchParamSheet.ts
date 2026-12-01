import { useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'

interface SheetState {
  sheet?: string
}

/**
 * A sheet/editor addressed by a search param (`?editor=new`), so the browser/hardware back
 * closes it. Opening pushes a history entry; closing pops it when we pushed it, otherwise
 * (deep link, reload) removes the param in place.
 *
 * `current` keeps the last value while the sheet animates out; `session` changes on every
 * opening, to key the form so it starts fresh.
 */
export function useSearchParamSheet(name: string) {
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const value = params.get(name)

  const [retained, setRetained] = useState(value)
  const [previous, setPrevious] = useState(value)
  const [session, setSession] = useState(0)
  if (value !== previous) {
    setPrevious(value)
    if (value !== null) {
      setRetained(value)
      if (previous === null) setSession((count) => count + 1)
    }
  }

  const open = (next: string) => {
    setParams(
      (prev) => {
        const updated = new URLSearchParams(prev)
        updated.set(name, next)
        return updated
      },
      { state: { sheet: name } satisfies SheetState },
    )
  }

  const close = () => {
    if ((location.state as SheetState | null)?.sheet === name) {
      void navigate(-1)
      return
    }
    setParams(
      (prev) => {
        const updated = new URLSearchParams(prev)
        updated.delete(name)
        return updated
      },
      { replace: true },
    )
  }

  return { value, isOpen: value !== null, current: value ?? retained, session, open, close }
}
