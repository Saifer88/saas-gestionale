import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DevelopmentBanner } from '../DevelopmentBanner'

vi.mock('@/lib/buildInfo', () => ({
  buildInfo: { kind: 'dev', commit: 'a123456' },
}))

describe('development banner', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })
  it('shows the deployed build commit', () => {
    render(<DevelopmentBanner />)
    expect(screen.getByText('AMBIENTE DEV · commit a123456')).toBeInTheDocument()
  })
})
