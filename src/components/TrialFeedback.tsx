import { useState } from 'react'
import { Feedback } from '@/components/shared'
import { api, describe } from '@/lib/api'

const answers = {
  direct: '我会免费直连官方接口',
  accept: '我愿意按这个价格使用 DataSite',
  price: '有需求，但这个价格太高',
  fit: '这些功能不适合我的项目',
}
type Answer = keyof typeof answers
type Saved = { choice: Answer | null; revision: number }

export function TrialFeedback({ account, directory = false }: { account: string; directory?: boolean }) {
  const [saved, setSaved] = useState<Saved | null>(null)
  const [choice, choose] = useState<Answer | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, tell] = useState('')
  const [error, warn] = useState('')
  async function send(value?: Answer | null) {
    if (busy) return
    setBusy(true)
    warn('')
    tell('')
    try {
      const result = await api<Saved>('/api/me/trial-feedback', {
        account,
        offer: directory ? 'directory-usd-3-v1' : 'usd-cent-1000-v1',
        ...(value === undefined ? {} : { choice: value, revision: saved?.revision }),
      })
      setSaved(result)
      choose(result.choice)
      if (value !== undefined) tell(value === null ? '已撤回答案。' : '答案已保存。')
    } catch (e) {
      warn(describe(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="space-y-3 rounded-xl border bg-white p-5 text-sm leading-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">
            {directory ? '搜索与采集 · 每千次 3 美元' : '公开数据 · 你会选官方直连，还是 DataSite？'}
          </h2>
          <p className="text-slate-600">自愿参与。按账号保留首次打开时间和最新选择，调查期内可撤回。</p>
        </div>
        <button
          className="btn btn-outline"
          type="button"
          aria-expanded={!!saved}
          disabled={busy}
          onClick={() => {
            if (saved) {
              setSaved(null)
              tell('')
              warn('')
            } else void send()
          }}
        >
          {saved ? '收起调查' : directory ? '打开搜索与采集调查' : '打开价格调查'}
        </button>
      </div>
      {saved && (
        <form
          className="space-y-3 border-t pt-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (choice) void send(choice)
          }}
        >
          {!directory && (
            <p>
              三个官方接口都可免费直连。DataSite 提供统一密钥、数据格式检查、24
              小时内重取原结果和账单核对。
            </p>
          )}
          <fieldset className="grid gap-2" disabled={busy}>
            <legend className="mb-2 font-medium">
              {directory
                ? '搜索与采集每次成功调用 0.003 美元，1,000 次共 3 美元。你会怎么选？'
                : '假设每次成功调用 0.01 美元，1,000 次共 10 美元。你会怎么选？'}
            </legend>
            {Object.entries(answers).map(([id, text]) => (
              <label key={id} className="flex cursor-pointer items-start gap-2">
                <input
                  className="mt-1.5 accent-teal-700"
                  type="radio"
                  name="choice"
                  value={id}
                  required
                  checked={id === choice}
                  onChange={() => {
                    choose(id as Answer)
                    tell('')
                  }}
                />
                {directory && id === 'direct' ? '我会使用其他数据来源' : text}
              </label>
            ))}
          </fieldset>

          <div className="flex flex-wrap items-center gap-3">
            <button
              className="btn btn-primary"
              type="submit"
              disabled={busy || !choice || choice === saved.choice}
            >
              保存答案
            </button>
            {saved.choice && (
              <button
                className="btn btn-outline"
                type="button"
                disabled={busy}
                onClick={() => void send(null)}
              >
                撤回答案
              </button>
            )}
          </div>
        </form>
      )}
      {notice && (
        <p role="status" className="text-teal-800">
          {notice}
        </p>
      )}
      <Feedback error={error} />
    </section>
  )
}
