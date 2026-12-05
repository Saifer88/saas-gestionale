import { toast } from 'sonner'
import { registerSW } from 'virtual:pwa-register'
import { registerServiceWorker } from '../registerSW'

vi.mock('virtual:pwa-register', () => ({ registerSW: vi.fn() }))
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { dismiss: vi.fn() }) }))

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
    vi.mocked(toast).mockClear()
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

  it('announces an update and dismisses the notice if it is cancelled', () => {
    serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'PWA_UPDATE_READY' } }))
    expect(toast).toHaveBeenCalledOnce()
    serviceWorker.dispatchEvent(
      new MessageEvent('message', { data: { type: 'PWA_UPDATE_CANCELLED' } }),
    )
    expect(toast.dismiss).toHaveBeenCalledWith('pwa-update')
  })
})
