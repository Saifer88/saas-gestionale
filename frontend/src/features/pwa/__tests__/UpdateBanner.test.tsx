import { act, screen } from '@testing-library/react'
import { renderWithProviders } from '@/test/utils'
import { UpdateBanner } from '../UpdateBanner'
import { setUpdateStatus } from '../updateStatus'

describe('UpdateBanner', () => {
  afterEach(() => {
    act(() => {
      setUpdateStatus({ phase: 'idle' })
    })
  })

  it('follows the update from download to reload', () => {
    renderWithProviders(<UpdateBanner />)
    expect(screen.queryByTestId('update-banner')).not.toBeInTheDocument()

    act(() => {
      setUpdateStatus({ phase: 'downloading', done: 0, total: 0 })
    })
    expect(screen.getByRole('status')).toHaveTextContent(
      'Download dell’aggiornamento'.replace('’', "'"),
    )
    expect(
      screen.getByRole('progressbar', { name: "Avanzamento dell'aggiornamento" }),
    ).not.toHaveAttribute('aria-valuenow')

    act(() => {
      setUpdateStatus({ phase: 'downloading', done: 6, total: 8 })
    })
    expect(screen.getByRole('status')).toHaveTextContent('6 di 8 file')
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '75')

    act(() => {
      setUpdateStatus({ phase: 'waiting' })
    })
    expect(screen.getByRole('status')).toHaveTextContent('Aggiornamento pronto')
    expect(screen.getByRole('status')).toHaveTextContent('Si installerà appena chiudi')

    act(() => {
      setUpdateStatus({ phase: 'applying' })
    })
    expect(screen.getByRole('status')).toHaveTextContent('Aggiornamento in corso')
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
    // Never a dialog: an open dialog holds the update back.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
