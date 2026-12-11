import { registerSW } from 'virtual:pwa-register'
import { registerServiceWorker } from '../registerSW'
import { getUpdateStatus, setUpdateStatus } from '../updateStatus'

vi.mock('virtual:pwa-register', () => ({ registerSW: vi.fn() }))

describe('automatic PWA updates', () => {
  let serviceWorker: EventTarget
  let waiting: { postMessage: ReturnType<typeof vi.fn> }
  let safe: boolean
  let observers: MutationObserver[]

  beforeEach(() => {
    vi.useFakeTimers()
    safe = true
    observers = []
    const NativeMutationObserver = MutationObserver
    vi.stubGlobal(
      'MutationObserver',
      class extends NativeMutationObserver {
        constructor(callback: MutationCallback) {
          super(callback)
          observers.push(this)
        }
      },
    )
    serviceWorker = new EventTarget()
    waiting = {
      postMessage: vi.fn((_message: unknown, ports: MessagePort[]) => {
        ports[0]?.postMessage(safe)
      }),
    }
    Object.defineProperty(serviceWorker, 'getRegistration', {
      value: vi.fn().mockResolvedValue({ waiting }),
    })
    // A running app: updates are shown (first installs are silent).
    Object.defineProperty(serviceWorker, 'controller', { configurable: true, value: {} })
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: serviceWorker,
    })
    class TestMessageChannel {
      port1 = { onmessage: null as ((event: MessageEvent<boolean>) => void) | null, close: vi.fn() }
      port2 = {
        postMessage: (data: boolean) => this.port1.onmessage?.({ data } as MessageEvent<boolean>),
      }
    }
    vi.stubGlobal('MessageChannel', TestMessageChannel)
    vi.mocked(registerSW).mockReset()
    setUpdateStatus({ phase: 'idle' })
    registerServiceWorker()
  })

  afterEach(() => {
    observers.forEach((observer) => observer.disconnect())
    vi.useRealTimers()
    vi.unstubAllGlobals()
    Reflect.deleteProperty(navigator, 'serviceWorker')
    document.body.innerHTML = ''
  })

  function needRefresh() {
    const options = vi.mocked(registerSW).mock.calls.at(-1)?.[0]
    options?.onNeedRefresh?.()
  }

  it('checks for releases without navigation and when returning to the app', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    const listen = vi.spyOn(document, 'addEventListener')
    const update = vi.fn<ServiceWorkerRegistration['update']>()
    const partial: Pick<ServiceWorkerRegistration, 'update' | 'addEventListener'> = {
      update,
      addEventListener: vi.fn(),
    }
    const registration = partial as ServiceWorkerRegistration
    update.mockResolvedValue(registration)
    vi.mocked(registerSW).mock.calls.at(-1)?.[0]?.onRegisteredSW?.('/sw.js', registration)

    try {
      await vi.advanceTimersByTimeAsync(59_999)
      expect(update).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      expect(update).toHaveBeenCalledTimes(1)

      visibility.mockReturnValue('hidden')
      await vi.advanceTimersByTimeAsync(60_000)
      expect(update).toHaveBeenCalledTimes(1)

      visibility.mockReturnValue('visible')
      document.dispatchEvent(new Event('visibilitychange'))
      expect(update).toHaveBeenCalledTimes(2)
    } finally {
      const handler = listen.mock.calls.find(([type]) => type === 'visibilitychange')?.[1]
      if (handler) document.removeEventListener('visibilitychange', handler)
      listen.mockRestore()
      visibility.mockRestore()
    }
  })

  it('starts the update immediately on an unprotected screen', async () => {
    needRefresh()
    await vi.advanceTimersByTimeAsync(0)
    expect(waiting.postMessage).toHaveBeenCalledTimes(1)
  })

  it('waits for forms and dialogs to close, then updates immediately', async () => {
    const form = document.createElement('form')
    document.body.append(form)
    needRefresh()
    await vi.advanceTimersByTimeAsync(0)
    expect(waiting.postMessage).not.toHaveBeenCalled()
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    document.body.append(dialog)
    form.remove()
    await vi.advanceTimersByTimeAsync(0)
    expect(waiting.postMessage).not.toHaveBeenCalled()
    dialog.remove()
    await vi.advanceTimersByTimeAsync(0)
    expect(waiting.postMessage).toHaveBeenCalledTimes(1)
  })

  it('retries when another tab is unsafe', async () => {
    safe = false
    needRefresh()
    await vi.advanceTimersByTimeAsync(0)
    expect(waiting.postMessage).toHaveBeenCalledTimes(1)
    safe = true
    await vi.advanceTimersByTimeAsync(5000)
    expect(waiting.postMessage).toHaveBeenCalledTimes(2)
  })

  it('reports the current screen state to the waiting worker', () => {
    const reply = vi.fn()
    const request = () => {
      const event = new MessageEvent('message', { data: { type: 'PWA_UPDATE_SAFETY_CHECK' } })
      Object.defineProperty(event, 'ports', { value: [{ postMessage: reply }] })
      serviceWorker.dispatchEvent(event)
    }
    request()
    expect(reply).toHaveBeenLastCalledWith(true)
    document.body.append(document.createElement('form'))
    request()
    expect(reply).toHaveBeenLastCalledWith(false)
  })

  const fromWorker = (data: Record<string, unknown>) => {
    serviceWorker.dispatchEvent(new MessageEvent('message', { data }))
  }

  it('shows the download progress, then applies the update', async () => {
    fromWorker({ type: 'PWA_UPDATE_PROGRESS', done: 3, total: 12 })
    expect(getUpdateStatus()).toEqual({ phase: 'downloading', done: 3, total: 12 })
    needRefresh()
    expect(getUpdateStatus()).toEqual({ phase: 'applying' })
    // Late progress messages do not bring the download back.
    fromWorker({ type: 'PWA_UPDATE_PROGRESS', done: 12, total: 12 })
    expect(getUpdateStatus()).toEqual({ phase: 'applying' })
    await vi.advanceTimersByTimeAsync(0)
    expect(waiting.postMessage).toHaveBeenCalledTimes(1)
  })

  it('shows the waiting state while a form is open, and when another tab cancels', async () => {
    const form = document.createElement('form')
    document.body.append(form)
    needRefresh()
    await vi.advanceTimersByTimeAsync(0)
    expect(getUpdateStatus()).toEqual({ phase: 'waiting' })
    form.remove()
    await vi.advanceTimersByTimeAsync(0)
    fromWorker({ type: 'PWA_UPDATE_READY' })
    expect(getUpdateStatus()).toEqual({ phase: 'applying' })
    fromWorker({ type: 'PWA_UPDATE_CANCELLED' })
    expect(getUpdateStatus()).toEqual({ phase: 'waiting' })
  })

  it('ignores progress of a first install', () => {
    Object.defineProperty(serviceWorker, 'controller', { configurable: true, value: null })
    fromWorker({ type: 'PWA_UPDATE_PROGRESS', done: 1, total: 10 })
    expect(getUpdateStatus()).toEqual({ phase: 'idle' })
  })
})
