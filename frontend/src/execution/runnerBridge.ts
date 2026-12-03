import workerPath from '../workers/python.worker.ts?worker&url'
import type { ExecutionRequest, WorkerResponse } from './types'

const boundOrigin = new URL(window.location.href).origin

function connect(event: MessageEvent<{ request: ExecutionRequest }>) {
  if (event.source !== window.parent || event.origin !== boundOrigin || event.ports.length !== 1) return
  const { request } = event.data ?? {}
  if (typeof request?.source !== 'string' || typeof request.input !== 'string') return
  window.removeEventListener('message', connect)
  const port = event.ports[0]
  const workerEntry = new URL(workerPath, window.location.href).href
  // Chromium can start a classic blob worker in an opaque frame. Load the compiled module after startup.
  const bootstrap = [
    'const received = []; self.onmessage = event => received.push(event);',
    'import(' + JSON.stringify(workerEntry) + ').then(() => {',
    'const handle = self.onmessage; for (const event of received) handle.call(self, event);',
    '}).catch(() => { self.postMessage({ type: "failure", error: { type: "WorkerError",',
    'message: "隔离运行环境模块加载失败。", line: 0 } }); });',
  ].join('\n')
  const moduleUrl = URL.createObjectURL(new Blob([bootstrap], { type: 'text/javascript' }))
  let worker: Worker | undefined
  function close() {
    worker?.terminate()
    URL.revokeObjectURL(moduleUrl)
    port.close()
  }
  function fail() {
    const response: WorkerResponse = { type: 'failure', error: { type: 'WorkerError', message: '浏览器无法启动隔离的 Python 运行线程。', line: 0 } }
    port.postMessage(response)
    close()
  }
  try {
    worker = new Worker(moduleUrl)
    worker.onmessage = (message: MessageEvent<WorkerResponse>) => {
      port.postMessage(message.data)
      if (message.data.type === 'done' || message.data.type === 'failure') close()
    }
    worker.onerror = fail
    port.onmessage = (message) => { if (message.data === 'stop') close() }
    worker.postMessage({ ...request, runtimeOrigin: boundOrigin })
  } catch {
    fail()
  }
}

if (window.parent !== window && window.origin === 'null') window.addEventListener('message', connect)
