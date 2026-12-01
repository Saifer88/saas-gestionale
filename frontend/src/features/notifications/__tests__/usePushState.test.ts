import { act, renderHook, waitFor } from '@testing-library/react'
import { getDb } from '@/mocks/db'
import { MOCK_VAPID_PUBLIC_KEY } from '@/mocks/handlers/push'
import { signIn } from '@/test/utils'
import { urlBase64ToUint8Array } from '../push'
import { usePushState } from '../usePushState'
import { FAKE_ENDPOINT, stubPush, unstubPush } from './pushStubs'

async function settled() {
  const hook = renderHook(() => usePushState())
  await waitFor(() => {
    expect(hook.result.current.checking).toBe(false)
  })
  return hook
}

describe('usePushState', () => {
  beforeEach(() => {
    signIn()
  })
  afterEach(() => {
    unstubPush()
  })

  it('is unsupported without service workers', async () => {
    const { result } = await settled()
    expect(result.current.state).toBe('unsupported')
  })

  it('needs install in a browser tab without the Push API (iOS Safari)', async () => {
    stubPush({ pushManager: false })
    const { result } = await settled()
    expect(result.current.state).toBe('needs-install')
  })

  it('is unsupported when installed but still without the Push API', async () => {
    stubPush({ pushManager: false, standalone: true })
    const { result } = await settled()
    expect(result.current.state).toBe('unsupported')
  })

  it('is denied when the user blocked notifications', async () => {
    stubPush({ permission: 'denied' })
    const { result } = await settled()
    expect(result.current.state).toBe('denied')
  })

  it('is default when granted but without a subscription', async () => {
    stubPush({ permission: 'granted' })
    const { result } = await settled()
    expect(result.current.state).toBe('default')
  })

  it('is subscribed with permission and an existing subscription', async () => {
    stubPush({ permission: 'granted', subscribed: true })
    const { result } = await settled()
    expect(result.current.state).toBe('subscribed')
  })

  it('asks permission on enable, subscribes with the VAPID key and posts the subscription', async () => {
    const { subscribe, notification } = stubPush()
    const { result } = await settled()
    expect(result.current.state).toBe('default')
    expect(notification.requestPermission).not.toHaveBeenCalled()

    let outcome: string | undefined
    await act(async () => {
      outcome = await result.current.enable()
    })
    expect(outcome).toBe('subscribed')
    expect(result.current.state).toBe('subscribed')
    expect(notification.requestPermission).toHaveBeenCalledOnce()
    const options = subscribe.mock.calls[0]?.[0]
    expect(options?.userVisibleOnly).toBe(true)
    expect(options?.applicationServerKey).toEqual(urlBase64ToUint8Array(MOCK_VAPID_PUBLIC_KEY))
    expect(getDb().pushSubscriptions).toMatchObject([
      { endpoint: FAKE_ENDPOINT, keys: { p256dh: 'p256dh-key', auth: 'auth-key' } },
    ])
  })

  it('becomes denied when the permission prompt is refused', async () => {
    const { subscribe } = stubPush({ requestResult: 'denied' })
    const { result } = await settled()
    await act(async () => {
      await result.current.enable()
    })
    expect(result.current.state).toBe('denied')
    expect(subscribe).not.toHaveBeenCalled()
  })

  it('stays default when the prompt is dismissed', async () => {
    stubPush({ requestResult: 'default' })
    const { result } = await settled()
    await act(async () => {
      await result.current.enable()
    })
    expect(result.current.state).toBe('default')
  })

  it('reports an error when subscribing fails', async () => {
    stubPush({ subscribeError: new Error('push service not available') })
    const { result } = await settled()
    await act(async () => {
      await result.current.enable()
    })
    expect(result.current.state).toBe('error')
    expect(getDb().pushSubscriptions).toEqual([])
  })

  it('unsubscribes and deletes the subscription on disable', async () => {
    const { unsubscribe } = stubPush({ permission: 'granted' })
    const { result } = await settled()
    await act(async () => {
      await result.current.enable()
    })
    expect(getDb().pushSubscriptions).toHaveLength(1)
    await act(async () => {
      await result.current.disable()
    })
    expect(result.current.state).toBe('default')
    expect(unsubscribe).toHaveBeenCalledOnce()
    expect(getDb().pushSubscriptions).toEqual([])
  })
})

describe('urlBase64ToUint8Array', () => {
  it('decodes the mock VAPID key to an uncompressed P-256 point', () => {
    const bytes = urlBase64ToUint8Array(MOCK_VAPID_PUBLIC_KEY)
    expect(bytes).toHaveLength(65)
    expect(bytes[0]).toBe(0x04)
  })
})
