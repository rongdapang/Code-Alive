import { loadPyodide } from 'pyodide'
import engineSource from '../execution/runtime.py?raw'
import type { ExecutionRequest, TraceEvent, WorkerResponse } from '../execution/types'

const scope = self as unknown as {
  location: Location
  onmessage: ((event: MessageEvent<ExecutionRequest>) => void) | null
  postMessage: (message: WorkerResponse) => void
}

scope.onmessage = async ({ data }) => {
  scope.onmessage = null
  try {
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(scope.location.hostname)
    const isolated = scope.location.protocol === 'blob:' && scope.location.origin === 'null'
      && typeof data.runtimeOrigin === 'string' && new URL(data.runtimeOrigin).protocol === 'https:'
    if (!local && !isolated) throw new Error('execution requires loopback or the isolated runner')
    const indexURL = new URL(`${import.meta.env.BASE_URL}pyodide/`, isolated ? data.runtimeOrigin : scope.location.origin).href
    const pyodide = await loadPyodide({ indexURL })
    pyodide.runPython(engineSource)
    pyodide.globals.set('_ca_source_text', data.source)
    pyodide.globals.set('_ca_input_text', data.input)
    pyodide.globals.set('_ca_send_batch', (serialized: string) => {
      scope.postMessage({ type: 'batch', events: JSON.parse(serialized) as TraceEvent[] })
    })
    scope.postMessage({ type: 'ready' })
    const response = pyodide.runPython('run_serialized(_ca_source_text, _ca_input_text, _ca_send_batch)')
    scope.postMessage({ ...JSON.parse(response), type: 'done' })
  } catch {
    scope.postMessage({
      type: 'failure',
      error: {
        type: 'WorkerError',
        message: 'Python 运行线程初始化或执行失败。请检查本地 Pyodide 资源后重新生成演示。',
        line: 0,
      },
    })
  }
}
