import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DevelopmentBanner } from '../DevelopmentBanner'

vi.mock('@/lib/buildInfo', () => ({
  buildInfo: { kind: 'dev', commit: 'a123456' },
}))

describe('development banner', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })
  it('shows the deployed build commit', () => {
    render(<DevelopmentBanner />)
    expect(screen.getByText('AMBIENTE DEV · commit a123456')).toBeInTheDocument()
  })
  it('reserves its measured height for sticky headers and releases it on unmount', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 412, 24),
    )
    const { unmount } = render(<DevelopmentBanner />)
    expect(document.documentElement.style.getPropertyValue('--app-banner-height')).toBe('24px')
    unmount()
    expect(document.documentElement.style.getPropertyValue('--app-banner-height')).toBe('')
  })
})
