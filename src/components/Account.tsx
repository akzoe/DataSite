import { canRequestCode } from '@/packages/identity/mailbox'
import { useState, useEffect } from 'react'
import { str, when } from '@/packages/presentation/index'
import { api, describe } from '@/packages/http/client'
import { type Credential } from '@/packages/keys/model'
import { type Profile } from '@/packages/profile/model'
import { CopyValue, Field, Feedback, Form, Modal, Panel, Table } from './shared'

import { prepareChange, confirmChange, type Step } from '@/packages/identity/client'
type Details = {
  recovery: number | null
  sessions: { id: string; created_at: number; expires_at: number; current: number }[]
  more: boolean
  email: { requested_at: number; issued_at: number | null } | null
}
function KeyValue({ value }: { value: string }) {
  return (
    <>
      <code
        data-testid="one-time-key"
        className="block rounded-lg bg-subtle p-3 text-sm break-all select-all"
      >
        {value}
      </code>
      <CopyValue value={value} label="复制密钥" />
    </>
  )
}
export function Rotate({
  credential,
  close,
  done,
}: {
  credential: Credential
  close: () => void
  done: () => Promise<void>
}) {
  const [step, set] = useState<Step>()
  const target = { credential: credential.id }
  return (
    <Modal
      title={'轮换 API 密钥 · ' + credential.label}
      description="生成新密钥后，请在 10 分钟内保存并确认。确认后旧密钥立即失效，请同步更新项目配置。保留期内的结果仍可从订单取回。"
      onClose={close}
    >
      <Form
        caption={step ? '我已保存，启用新密钥' : '生成替代密钥'}
        submit={async () => {
          if (!step) return set(await prepareChange(target))
          await confirmChange(target, step)
          await done()
        }}
      >
        {step ? (
          <KeyValue value={step.key} />
        ) : (
          <p className="guide">
            当前前缀 <code>{credential.prefix}…</code>
          </p>
        )}
      </Form>
    </Modal>
  )
}

export function Restore({ close, done }: { close: () => void; done: () => void }) {
  const [prepared, set] = useState<{ step: Step; email: string; recovery: string }>()
  const [complete, finish] = useState(false)
  return (
    <Modal
      title="恢复账号"
      description="使用之前在控制台保存的一次性恢复密钥。恢复后所有浏览器都要重新登录，现有 API 密钥继续有效。"
      onClose={close}
    >
      {complete ? (
        <div className="space-y-4">
          <p role="status">登录密钥已更换。登录后请重新生成恢复密钥。</p>
          <button className="btn btn-primary" onClick={done}>
            使用新密钥登录
          </button>
        </div>
      ) : (
        <Form
          caption={prepared ? '我已保存，确认恢复' : '生成新登录密钥'}
          submit={async (f) => {
            if (prepared) {
              await confirmChange(prepared, prepared.step)
              set(undefined)
              finish(true)
              return
            }
            const input = { email: str(f, 'email'), recovery: str(f, 'recovery') }
            const step = await prepareChange(input)
            set({ ...input, step })
          }}
        >
          {prepared ? (
            <>
              <p className="guide">将新登录密钥存入密码管理器，10 分钟内确认。</p>
              <KeyValue value={prepared.step.key} />
            </>
          ) : (
            <>
              <Field
                title="注册邮箱"
                type="email"
                name="email"
                autoComplete="username"
                maxLength={200}
              />
              <Field
                title="恢复密钥"
                type="password"
                name="recovery"
                autoComplete="off"
                placeholder="ds_backup_…"
              />
            </>
          )}
        </Form>
      )}
    </Modal>
  )
}
export function Account({
  member,
  refresh,
}: {
  member: Profile['member']
  refresh: () => Promise<void>
}) {
  const [data, set] = useState<Details>()
  const [error, warn] = useState('')
  const [backup, save] = useState('')
  const [version, bump] = useState(0)
  const [notice, tell] = useState('')
  function reload(message: string) {
    tell(message)
    bump((n) => n + 1)
  }
  useEffect(() => {
    let active = true
    warn('')
    api<Details>('/api/me/account').then(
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
  }, [version, member])
  return (
    <div className="space-y-4 border-t p-4 sm:p-6">
      <Feedback error={error} />
      {notice && (
        <p role="status" className="text-sm text-ink">
          {notice}
        </p>
      )}
      <p className="text-sm wrap-anywhere">
        账号 ID <code>{member.id}</code> <CopyValue value={member.id} />
      </p>
      {data && (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <Panel title="邮箱验证">
              <div className="space-y-3 px-5 pb-5">
                <p className="guide wrap-anywhere">
                  {member.email} · {member.emailVerified ? '已验证' : '未验证'}
                </p>
                {!member.emailVerified && (
                  <>
                    <p className="guide">
                      管理员会将验证码发送到注册邮箱，验证码自生成起 30 分钟内有效。
                    </p>
                    {data.email && (
                      <Form
                        caption="验证邮箱"
                        submit={async (f) => {
                          await api('/api/me/email/confirm', { code: str(f, 'code') })
                          await refresh()
                          reload('邮箱已验证。')
                        }}
                      >
                        <Field name="code" title="邮箱验证码" autoComplete="one-time-code" />
                      </Form>
                    )}
                    {canRequestCode(data.email?.requested_at) ? (
                      <Form
                        caption={data.email ? '重新申请验证码' : '申请邮箱验证'}
                        submit={async () => {
                          await api('/api/me/email/request', {})
                          reload('申请已提交，请留意注册邮箱。')
                        }}
                      />
                    ) : (
                      <p className="guide">
                        {data.email?.issued_at ? '验证码已生成。' : '等待管理员发送。'}
                      </p>
                    )}
                  </>
                )}
              </div>
            </Panel>
            <Panel title="恢复密钥">
              <Form
                className="px-5 pb-5"
                caption={data.recovery ? '替换恢复密钥' : '生成恢复密钥'}
                submit={async (f) => {
                  const r = await api<{ key: string }>('/api/me/recovery', {
                    loginKey: str(f, 'loginKey'),
                  })
                  save(r.key)
                  reload('已生成新的恢复密钥。')
                }}
              >
                <p className="guide">
                  丢失登录密钥时凭此恢复账号。只能使用一次，请单独保存。
                  {data.recovery
                    ? '上次生成于 ' + when(data.recovery) + '，替换后旧恢复密钥立即失效。'
                    : ''}
                </p>
                <Field
                  key={version}
                  title="当前登录密钥"
                  type="password"
                  name="loginKey"
                  autoComplete="current-password"
                />
              </Form>
            </Panel>
          </div>
          <Panel
            title="登录会话"
            action={
              data.sessions.length > 1 && (
                <Form
                  caption="退出其他会话"
                  submit={async () => {
                    await api('/api/me/sessions/end', {})
                    reload('其他会话已退出。')
                  }}
                />
              )
            }
          >
            <Table head={['会话', '登录时间', '到期时间', '操作']}>
              {data.sessions.map((session) => (
                <tr key={session.id}>
                  <td>{session.current ? '当前会话' : '其他会话'}</td>
                  <td>{when(session.created_at / 1000)}</td>
                  <td>{when(session.expires_at / 1000)}</td>
                  <td>
                    {!session.current && (
                      <Form
                        caption="结束会话"
                        submit={async () => {
                          await api('/api/me/sessions/end', { id: session.id })
                          reload('会话已结束。')
                        }}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </Table>
            {data.more && (
              <p className="guide p-4">仅列出最近 50 个会话。「退出其他会话」会结束全部其他会话。</p>
            )}
          </Panel>
        </>
      )}
      {backup && (
        <Modal
          locked
          title="保存恢复密钥"
          description="仅显示一次，建议存入密码管理器。"
          onClose={() => save('')}
        >
          <div className="space-y-4">
            <KeyValue value={backup} />
            <button className="btn btn-primary" onClick={() => save('')}>
              我已保存
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
