import { useEffect, useState } from 'react'
import { api, describe } from '@/packages/http/client'
import { ui } from '@/packages/presentation/index'
import { Feedback } from './shared'

// Pair each result with its filters. Never render an earlier page under a new query or column layout.
export function useRecords<T>(path: string | (() => Promise<T>), body?: object) {
  const [version, change] = useState(0)
  const [result, set] = useState<{
    path: typeof path
    body?: object
    version: number
    data?: T
    error?: string
  }>()
  useEffect(() => {
    let active = true
    const request = typeof path === 'string' ? api<T>(path, body) : path()
    request.then(
      (data) => {
        if (active) set({ path, body, version, data })
      },
      (err) => {
        if (active) set({ path, body, version, error: describe(err) })
      },
    )
    return () => {
      active = false
    }
  }, [path, body, version])
  const current =
    result?.path === path && result.body === body && result.version === version ? result : undefined
  const status = current?.error ? (
    <Feedback error={current.error} />
  ) : !current ? (
    <p className="guide p-5" role="status">
      {ui('Loading…', '加载中…')}
    </p>
  ) : null
  return { data: current?.data, status, reload: () => change((n) => n + 1) }
}
