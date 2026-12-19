import { callTimeoutSeconds } from '../requests/wire'
import { isAdminPage } from '../presentation/index'
import { messages } from '../presentation/messages'
export type Failure = {
  reason?: string
  requestId?: string
  charged?: number
  points?: number
  released?: number
  currency?: string
  attempts?: number
}
export class ServerError extends Error {
  constructor(
    public code: string,
    public status: number,
    public field?: string,
    public detail: Failure = {},
    public replayed = false,
  ) {
    super(
      (messages[detail.reason ?? code] ??
        messages[code] ??
        (isAdminPage() ? '请求未完成，请稍后重试。' : 'The request failed. Try again later.')) +
        (field ? (isAdminPage() ? '（字段：' + field + '）' : ' (field: ' + field + ')') : ''),
    )
  }
}
export function describe(error: unknown) {
  if (error instanceof Error) return error.message
  return isAdminPage() ? '网络异常，请稍后重试。' : 'Network error. Try again later.'
}
export async function api<T = unknown>(
  path: string,
  data?: unknown,
  method?: string,
  headers?: Record<string, string>,
  onHeaders?: (headers: Headers) => void,
): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method: method ?? (data === undefined ? 'GET' : 'POST'),
      headers: { 'Content-Type': 'application/json', ...headers },
      credentials: path.startsWith('/v1/') ? 'omit' : 'same-origin',
      body: data === undefined ? undefined : JSON.stringify(data),
      signal: AbortSignal.timeout(path.startsWith('/v1/') ? callTimeoutSeconds * 1000 : 18000),
    })
  } catch {
    throw new Error(
      isAdminPage()
        ? '网络中断，请保留当前页面并重试原请求。'
        : 'Connection lost. Keep this page open and retry the original request.',
    )
  }
  const value = await res.json().catch(() => {
    throw new Error(
      isAdminPage()
        ? '服务暂时无法响应，请保留请求编号。'
        : 'The service cannot respond right now. Keep your request ID.',
    )
  })
  onHeaders?.(res.headers)
  if (!res.ok)
    throw new ServerError(
      value.error,
      res.status,
      value.field,
      value,
      res.headers.get('Idempotency-Replayed') === 'true',
    )
  return value as T
}
