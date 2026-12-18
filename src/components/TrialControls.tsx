import { useEffect, useState } from 'react'
import { str } from '@/packages/presentation/index'
import { api, describe } from '@/packages/http/client'
import { sponsorship } from '../packages/trials/index'
import { Empty, Feedback, Field, Form, Modal, Panel, Table } from './shared'

type Trial = {
  slug: string
  title: string
  target: string
  directoryId: string
  published: number
  enabled: number
  delivered: number
  contract: string
  item_paused: number
  site_paused: number
  all_paused: number
}
type Scope = 'product' | 'site' | 'all'
type Pause = { scope: Scope; target: string; reason: string; created_at: number }
type Access = {
  items: Trial[]
  pauses: Pause[]
  release: { seq: number; version: string; expected: number } | null
}
type Change = { scope: Scope; target: string; action: string; paused: boolean; count: number }

export function TrialControls({
  used,
  refresh,
  onDone,
  initial,
}: {
  used: number
  refresh: number
  onDone: (text: string) => Promise<void>
  initial: string
}) {
  const [data, set] = useState<Access>()
  const [error, warn] = useState('')
  const [current, select] = useState<Change>()
  const [query, search] = useState(initial)
  const [paused, filter] = useState(false)
  const [page, show] = useState(0)
  useEffect(() => {
    let active = true
    warn('')
    api<Access>('/api/ops/trials').then(
      (r) => {
        if (active) set(r)
      },
      (e) => {
        if (active) warn(describe(e))
      },
    )
    return () => {
      active = false
    }
  }, [refresh])
  if (error) return <Feedback error={error} />
  if (!data) return <p role="status">加载试用接口…</p>
  if (!data.items.length) return null
  const mapped = data.items.filter((i) => i.published)
  const global = data.pauses.some((p) => p.scope === 'all')
  const term = query
    .trim()
    .toLowerCase()
    .replace(/^\/v1\//, '')
  const filtered = data.items.filter(
    (row) =>
      (!paused || !row.enabled) &&
      [row.title, row.slug, row.target, row.directoryId].some((v) => v.toLowerCase().includes(term)),
  )
  const size = 15
  const num = Math.min(page, Math.max(0, Math.ceil(filtered.length / size) - 1))
  function toggle(scope: Scope, target: string, active: boolean) {
    const label = scope === 'product' ? '接口' : scope === 'site' ? '站点' : '全部试用'
    const count = data!.items.filter(
      (i) => scope === 'all' || (scope === 'product' ? i.slug : i.target) === target,
    ).length
    select({ scope, target, action: (active ? '恢复' : '暂停') + label, paused: !active, count })
  }
  return (
    <Panel
      title="搜索与采集器"
      action={
        <button className="btn btn-outline btn-sm" onClick={() => toggle('all', '*', global)}>
          {global ? '恢复' : '暂停'}全部试用
        </button>
      }
    >
      <div className="space-y-3 px-5 pb-4">
        <p className="text-sm leading-6 text-muted">
          {data.release && (
            <>
              目录 #{data.release.seq} · <code>{data.release.version.slice(0, 12)}</code> ·{' '}
            </>
          )}
          已关联 {mapped.length} · 当前版本有成功记录的接口 {mapped.filter((i) => i.delivered).length} ·
          已暂停 {mapped.filter((i) => !i.enabled).length} · 未发布 {data.items.length - mapped.length}
          <br />
          {mapped.filter((i) => i.enabled).length} / {mapped.length} 个已开放 · 全站已用 {used} /{' '}
          {sponsorship.total} 次
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 grow">
            <Field
              type="search"
              title="查找试用接口"
              value={query}
              placeholder="站点、名称、路径或产品 ID"
              required={false}
              onChange={(e) => {
                search(e.target.value)
                show(0)
              }}
            />
          </div>
          <label className="check pb-2">
            <input
              type="checkbox"
              checked={paused}
              onChange={(e) => {
                filter(e.target.checked)
                show(0)
              }}
            />
            仅看未开放
          </label>
          <span className="pb-2 text-sm text-muted tabular-nums">{filtered.length} 项</span>
          <div className="flex items-center gap-2 text-sm whitespace-nowrap tabular-nums">
            <button className="btn btn-outline btn-sm" disabled={!num} onClick={() => show(num - 1)}>
              上一页
            </button>
            <span>
              {num + 1} / {Math.max(1, Math.ceil(filtered.length / size))}
            </span>
            <button
              className="btn btn-outline btn-sm"
              disabled={(num + 1) * size >= filtered.length}
              onClick={() => show(num + 1)}
            >
              下一页
            </button>
          </div>
        </div>
        {global && (
          <p className="text-sm text-warning">
            搜索与采集试用已全部暂停。恢复后，单独暂停的站点和接口仍保持暂停。
          </p>
        )}
      </div>
      {filtered.length ? (
        <Table head={['接口', '站点', '状态', '调整范围']}>
          {filtered.slice(num * size, num * size + size).map((row) => (
            <tr key={row.slug}>
              <td className="max-w-sm whitespace-normal">
                <a href={'/apis/' + row.slug} className="font-medium text-ink">
                  {row.title}
                </a>
                <code className="mt-1 block break-all text-muted">/v1/{row.slug}</code>
              </td>
              <td>
                {row.target}
                <br />
                <code>{row.contract}</code>
                <br />
                {row.delivered ? '有交付记录' : '暂无交付记录'}
              </td>
              <td>
                {row.enabled
                  ? '已开放'
                  : [
                      !row.published && '未发布',
                      !!row.item_paused && '接口暂停',
                      !!row.site_paused && '站点暂停',
                      !!row.all_paused && '全站暂停',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
              </td>
              <td>
                <div className="flex gap-2">
                  <button
                    className="btn btn-outline btn-sm"
                    onClick={() => toggle('product', row.slug, !!row.item_paused)}
                  >
                    {row.item_paused ? '恢复' : '暂停'}接口
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => toggle('site', row.target, !!row.site_paused)}
                  >
                    {row.site_paused ? '恢复' : '暂停'}站点
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty>没有符合条件的试用接口</Empty>
      )}
      {current && (
        <Modal
          confirm
          title={current.action + '？'}
          description={
            (current.target === '*' ? '全站搜索与采集器' : current.target) +
            ' · 涉及 ' +
            current.count +
            ' 个接口。其他层级的暂停设置保持不变。'
          }
          onClose={() => select(undefined)}
        >
          <Form
            caption={'确认' + current.action}
            destructive={current.paused}
            submit={async (form) => {
              const reason = str(form, 'reason')
              const rightsConfirmed = form.has('rights')
              if (current.scope === 'product')
                await api('/api/ops/products/' + current.target, {
                  published: !current.paused,
                  reason,
                  rightsConfirmed,
                })
              else
                await api('/api/ops/trials', {
                  scope: current.scope,
                  target: current.target,
                  paused: current.paused,
                  reason,
                  rightsConfirmed,
                })
              select(undefined)
              await onDone(current.action + '已完成。')
            }}
            secondary={
              <button type="button" className="btn btn-outline" onClick={() => select(undefined)}>
                取消
              </button>
            }
          >
            {!current.paused && (
              <p className="guide">
                暂停原因 ·{' '}
                {
                  data.pauses.find((p) => p.target === current.target && p.scope === current.scope)
                    ?.reason
                }
              </p>
            )}
            <Field name="reason" title="操作原因" maxLength={160} />
            {!current.paused && (
              <label className="check">
                <input type="checkbox" name="rights" required />
                我已核对授权范围和接口状态。
              </label>
            )}
          </Form>
        </Modal>
      )}
    </Panel>
  )
}
