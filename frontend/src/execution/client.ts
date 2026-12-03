import type {
  ExecutionAdapter, ExecutionError, ExecutionSession, ExecutionTrace, WorkerResponse,
} from './types'
import { connectExecution, isExecutionAvailable } from './transport'
export { isExecutionAvailable } from './transport'

const MAX_SOURCE = 64 * 1024
const MAX_INPUT = 64 * 1024
const LOAD_TIMEOUT = 45_000
const RUN_TIMEOUT = 10_000

export function startExecution(
  source: string,
  input: string,
  onProgress?: (trace: ExecutionTrace) => void,
): ExecutionSession {
  const initial: ExecutionTrace = { version: 1, status: 'running', stdout: '', events: [] }
  const rejected = (type: string, message: string): ExecutionSession => ({
    promise: Promise.resolve({ ...initial, status: 'error', error: { type, message, line: 0 } }),
    stop() {},
  })
  if (!isExecutionAvailable()) {
    return rejected('ExecutionUnavailable', '请通过支持隔离执行的 HTTPS 入口或本机地址运行。')
  }
  if (!source.trim()) return rejected('EmptyCode', '请输入一段 Python 代码，或从算法探索中选择示例。')
  const encoder = new TextEncoder()
  if (encoder.encode(source).length > MAX_SOURCE) return rejected('SourceLimit', '源代码超过 64 KB，请缩短代码。')
  if (encoder.encode(input).length > MAX_INPUT) return rejected('InputLimit', '测试输入超过 64 KB，请减少输入。')

  let disconnect = () => {}
  let trace = initial
  let finished = false
  let finish!: (trace: ExecutionTrace) => void
  let timer: ReturnType<typeof setTimeout>
  const promise = new Promise<ExecutionTrace>((resolve) => { finish = resolve })

  function complete(status: ExecutionTrace['status'], error?: ExecutionError, stdout = trace.stdout) {
    if (finished) return
    finished = true
    clearTimeout(timer)
    disconnect()
    finish({ ...trace, status, error, stdout })
  }

  function fail(message: string) {
    complete('error', { type: 'WorkerError', message, line: 0 })
  }

  timer = setTimeout(() => fail('Python 运行环境加载超时，请确认本地运行资源已安装。'), LOAD_TIMEOUT)
  function receive(data: WorkerResponse) {
    if (finished) return
    if (data.type === 'ready') {
      clearTimeout(timer)
      timer = setTimeout(() => {
        complete('timeout', {
          type: 'TimeoutError',
          message: '程序已达到 10 秒执行时间限制，可能存在死循环或计算量过大的情况。',
          line: trace.events.at(-1)?.line ?? 0,
        })
      }, RUN_TIMEOUT)
    }
    if (data.type === 'batch') {
      trace = {
        ...trace,
        events: trace.events.concat(data.events),
        stdout: data.events.at(-1)?.state.stdout ?? trace.stdout,
      }
      onProgress?.(trace)
    }
    if (data.type === 'done') {
      trace = { ...trace, analysis: data.analysis }
      complete(data.status, data.error, data.stdout)
    }
    if (data.type === 'failure') complete('error', data.error)
  }
  try {
    disconnect = connectExecution({ source, input }, receive, () => fail('Python 运行线程无法启动或已退出，请重新生成演示。'))
  } catch {
    fail('浏览器无法启动 Python 运行线程，请刷新后重试。')
  }
  return { promise, stop: () => complete('stopped') }
}

export const pythonAdapter: ExecutionAdapter = { language: 'python', start: startExecution }
