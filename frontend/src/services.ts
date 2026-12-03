export class ApiError extends Error {
  constructor(message: string, public status: number, public code = '') { super(message) }
}
export async function api<T>(path: string, method = 'GET', payload?: unknown): Promise<T> {
  let response: Response
  const body = method === 'GET' || method === 'HEAD' ? undefined : payload ?? {}
  try {
    response = await fetch('/api' + path, {
      method, credentials: 'same-origin',
      headers: { 'X-Code-Alive': '1', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError('连接服务失败。请确认后端已启动，再重试。', 0)
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    if (response.status === 401 && !path.startsWith('/auth/')) {
      window.dispatchEvent(new Event('auth-expired'))
    }
    const messages: Record<number, string> = { 401: '登录已过期，请重新登录。', 403: '当前账户没有此操作权限。', 404: '未找到此资源。', 422: '请检查输入格式。', 429: '操作过于频繁，请稍后重试。' }
    throw new ApiError(typeof data.detail === 'string' ? data.detail : (messages[response.status] || '服务暂时无法处理请求，请重试。'), response.status, data.code)
  }
  if (response.status === 204) return undefined as T
  try { return await response.json() } catch { throw new ApiError('服务响应无法读取，请重试。', 0) }
}
export function query(params: Record<string, string | number | boolean | null | undefined>) {
  const pairs = Object.entries(params).filter(([, value]) => value != null && value !== '')
    .map(([key, value]) => [key, String(value)])
  return pairs.length ? '?' + new URLSearchParams(pairs).toString() : ''
}
export function errorText(error: unknown) {
  return error instanceof Error ? error.message : '操作未完成，请重试。'
}

