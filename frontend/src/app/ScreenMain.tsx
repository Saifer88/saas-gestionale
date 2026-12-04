import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from 'react'
import { useLocation } from 'react-router'

/** Re-enter on pathname changes without remounting forms or split-view lists. */
export function ScreenMain(props: ComponentPropsWithoutRef<'main'>) {
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (!window.matchMedia('(prefers-reduced-motion: no-preference)').matches) return
    const animation = main.current?.animate?.(
      [
        { opacity: 0, transform: 'translateY(4px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 200, easing: 'ease-out' },
    )
    return () => animation?.cancel()
  }, [pathname])
  return <main {...props} ref={main} />
}
