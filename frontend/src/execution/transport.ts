import type { ExecutionRequest, WorkerResponse } from './types'

export const isLoopback = (hostname: string) => ['localhost', '127.0.0.1', '[::1]'].includes(hostname)
const publicBuild = import.meta.env.VITE_CODE_ALIVE_PUBLIC === '1'

export function isExecutionAvailable() {
  return isLoopback(location.hostname) || (publicBuild && location.protocol === 'https:' && window.isSecureContext)
}

export function connectExecution(request: ExecutionRequest, receive: (data: WorkerResponse) => void, fail: () => void) {
  if (!publicBuild) {
    const worker = new Worker(new URL('../workers/python.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => receive(data)
    worker.onerror = fail
    worker.onmessageerror = fail
    worker.postMessage(request)
    return () => worker.terminate()
  }
  const frame = document.createElement('iframe')
  const channel = new MessageChannel()
  channel.port1.onmessage = ({ data }: MessageEvent<WorkerResponse>) => receive(data)
  channel.port1.onmessageerror = fail
  frame.hidden = true
  frame.title = '隔离的 Python 执行环境'
  frame.sandbox.add('allow-scripts')
  frame.referrerPolicy = 'no-referrer'
  frame.addEventListener('error', fail, { once: true })
  frame.addEventListener('load', () => {
    if (!frame.contentWindow) { fail(); return }
    frame.contentWindow.postMessage({request}, '*', [channel.port2])
  }, { once: true })
  frame.src = new URL('runner.html', new URL(import.meta.env.BASE_URL, location.origin)).href
  document.body.append(frame)
  return () => {
    channel.port1.postMessage('stop')
    channel.port1.close()
    frame.remove()
  }
}
