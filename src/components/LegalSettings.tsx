import { useState } from 'react'
import { api } from '@/packages/http/client'
import { when } from '@/packages/presentation/index'
import { messages } from '@/packages/presentation/messages'
import {
  limits,
  publicationIssue,
  type LegalSettings,
  type LegalInfo,
} from '@/packages/operations/legal'
import { Field, Form, Panel } from './shared'
import { useRecords } from './useRecords'

const path = '/api/ops/settings/legal'
const labels = {
  company: '公司法定全称',
  address: '公司注册地址',
  jurisdiction: '适用法律与司法管辖权',
  certifications: '合规认证及有效范围',
  evidenceUrl: '认证核验链接',
  dpaVersion: '数据处理协议（DPA）版本及生效日期',
  dpaUrl: '正式 DPA 链接',
}
const keys = Object.keys(limits) as (keyof LegalInfo)[]
export function LegalSettingsPanel() {
  const { data, status, reload } = useRecords<LegalSettings>(path)
  const [notice, setNotice] = useState('')
  return (
    <Panel
      title="法务与合规"
      action={
        <a className="btn btn-link" target="_blank" rel="noopener" href="/legal/">
          查看法务中心 ↗
        </a>
      }
    >
      <div className="space-y-4 px-5 pb-6">
        {status}
        {notice && (
          <p role="status" className="text-sm">
            {notice}
          </p>
        )}
        {data && (
          <Editor
            key={data.revision}
            saved={data}
            done={(message) => {
              setNotice(message)
              reload()
            }}
          />
        )}
      </div>
    </Panel>
  )
}
function Editor({ saved, done }: { saved: LegalSettings; done: (message: string) => void }) {
  const [dirty, edit] = useState(false)
  const [action, choose] = useState<'publish' | 'withdraw' | null>(null)
  const { draft, published, revision, publishedAt } = saved
  const issue = publicationIssue(draft)
  const same = published && keys.every((k) => draft[k] === published[k])
  return (
    <>
      <div className="space-y-2 rounded-lg bg-subtle p-4 text-sm">
        <p>
          {publishedAt ? '上次发布 ' + when(publishedAt) : '尚未公开法务资料'} · 版本 {revision}
        </p>
        {published && (
          <details>
            <summary className="cursor-pointer">查看当前公开内容</summary>
            <dl className="mt-3 space-y-2 wrap-anywhere">
              {keys.map(
                (k) =>
                  published[k] && (
                    <div key={k}>
                      <dt className="text-muted">{labels[k]}</dt>
                      <dd>{published[k]}</dd>
                    </div>
                  ),
              )}
            </dl>
          </details>
        )}
      </div>
      <p className="guide">
        请填写可公开的英文资料。公司信息展示在关于我们、隐私政策与联系页，司法管辖权展示在服务条款，认证展示在安全页，DPA
        展示在数据处理与服务商页。链接须为公开的 HTTPS 地址，请勿填写临时签名链接或客户专属协议。
      </p>
      <Form
        caption="保存法务草稿"
        disabled={!dirty}
        submit={async (f) => {
          const values: LegalInfo = {}
          for (const k of keys) {
            const v = String(f.get(k) ?? '').trim()
            if (v) values[k] = v
          }
          await api(path, { action: 'save', draft: values, revision })
          done('已保存法务草稿，公开内容未变。')
        }}
      >
        <div
          className="grid gap-5 md:grid-cols-2"
          onChange={() => {
            edit(true)
            choose(null)
          }}
        >
          {keys.map((k) => (
            <div key={k} className={k === 'jurisdiction' ? 'md:col-span-2' : ''}>
              <Field
                title={labels[k]}
                name={k}
                type={k.endsWith('Url') ? 'url' : 'text'}
                required={false}
                maxLength={limits[k]}
                defaultValue={draft[k] ?? ''}
              />
            </div>
          ))}
        </div>
      </Form>
      {!dirty && (
        <div className="space-y-3 border-t pt-4">
          {issue && <p className="guide">{messages[issue]}</p>}
          {same && <p className="guide">草稿与公开内容一致。</p>}
          {action ? (
            <Form
              key={action}
              caption={action === 'publish' ? '确认发布' : '确认撤下'}
              destructive={action === 'withdraw'}
              secondary={
                <button type="button" className="btn btn-outline" onClick={() => choose(null)}>
                  取消
                </button>
              }
              submit={async () => {
                await api(path, { revision, action, confirmed: true })
                done(action === 'publish' ? '法务资料已发布。' : '法务资料已撤下，草稿已保留。')
              }}
            >
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" required />
                {action === 'publish'
                  ? '我已核对上述资料和链接，确认有权公开。发布会替换现有资料，留空的项目将不再展示。'
                  : '确认从前台撤下全部法务资料，保留原有政策正文和草稿。'}
              </label>
            </Form>
          ) : (
            <div className="flex flex-wrap gap-3">
              {!issue && !same && (
                <button className="btn btn-primary" onClick={() => choose('publish')}>
                  发布法务资料
                </button>
              )}
              {published && (
                <button className="btn btn-outline" onClick={() => choose('withdraw')}>
                  撤下法务资料
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </>
  )
}
