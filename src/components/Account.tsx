import { canRequestCode } from '@/packages/identity/mailbox'
import { useState, useEffect } from 'react'
import { isAdminPage, str, when } from '@/packages/presentation/index'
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
      <CopyValue value={value} label={isAdminPage() ? '复制密钥' : 'Copy key'} />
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
      title={'Rotate API key · ' + credential.label}
      description="Save and confirm the new key within 10 minutes. Your old key will stop working immediately after you confirm. Update your project settings. You can still retrieve unexpired results from your orders."
      onClose={close}
    >
      <Form
        caption={step ? 'I saved the key. Activate it' : 'Generate replacement key'}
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
            Current prefix <code>{credential.prefix}…</code>
          </p>
        )}
      </Form>
    </Modal>
  )
}

export function Restore({ close, done }: { close: () => void; done: () => void }) {
  const admin = isAdminPage()
  const [prepared, set] = useState<{ step: Step; email: string; recovery: string }>()
  const [complete, finish] = useState(false)
  return (
    <Modal
      title={admin ? '恢复账号' : 'Recover account'}
      description={
        admin
          ? '使用之前在控制台保存的一次性恢复密钥。恢复后所有浏览器都要重新登录，现有 API 密钥继续有效。'
          : 'Use the one-time recovery key you saved in your dashboard. After recovery, you must sign in again on all browsers. Your API keys will still work.'
      }
      onClose={close}
    >
      {complete ? (
        <div className="space-y-4">
          <p role="status">
            {admin
              ? '登录密钥已更换。登录后请重新生成恢复密钥。'
              : 'Your sign-in key has changed. Generate a new recovery key after you sign in.'}
          </p>
          <button className="btn btn-primary" onClick={done}>
            {admin ? '使用新密钥登录' : 'Sign in with the new key'}
          </button>
        </div>
      ) : (
        <Form
          caption={
            prepared
              ? admin
                ? '我已保存，确认恢复'
                : 'I saved the key. Recover account'
              : admin
                ? '生成新登录密钥'
                : 'Generate new sign-in key'
          }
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
              <p className="guide">
                {admin
                  ? '将新登录密钥存入密码管理器，10 分钟内确认。'
                  : 'Save your new sign-in key in a password manager and confirm within 10 minutes.'}
              </p>
              <KeyValue value={prepared.step.key} />
            </>
          ) : (
            <>
              <Field
                title={admin ? '注册邮箱' : 'Registered email'}
                type="email"
                name="email"
                autoComplete="username"
                maxLength={200}
              />
              <Field
                title={admin ? '恢复密钥' : 'Recovery key'}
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
    <div className="space-y-5">
      <Feedback error={error} />
      {notice && (
        <p role="status" className="text-sm text-ink">
          {notice}
        </p>
      )}
      {error && (
        <button className="btn btn-outline" onClick={() => reload('')}>
          Retry
        </button>
      )}
      {!data && !error && (
        <p role="status" className="guide">
          Loading security settings…
        </p>
      )}
      {data && (
        <>
          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title="Email verification">
              <div className="space-y-3 px-5 pb-5">
                <p className="guide wrap-anywhere">
                  {member.email} · {member.emailVerified ? 'Verified' : 'Unverified'}
                </p>
                <p className="guide">
                  Verification confirms access to your mailbox. You still need your sign-in key to log
                  in.
                </p>
                {!member.emailVerified && (
                  <>
                    <p className="guide">
                      An administrator will send a code to your registered email address. It expires 30
                      minutes after it is generated.
                    </p>
                    {data.email && (
                      <Form
                        caption="Verify email"
                        submit={async (f) => {
                          await api('/api/me/email/confirm', { code: str(f, 'code') })
                          await refresh()
                          reload('Email verified.')
                        }}
                      >
                        <Field
                          name="code"
                          title="Email verification code"
                          autoComplete="one-time-code"
                        />
                      </Form>
                    )}
                    {canRequestCode(data.email?.requested_at) ? (
                      <Form
                        caption={data.email ? 'Request another code' : 'Request email verification'}
                        submit={async () => {
                          await api('/api/me/email/request', {})
                          reload('Request submitted. Check your email for the code.')
                        }}
                      />
                    ) : (
                      <p className="guide">
                        {data.email?.issued_at
                          ? 'The code has been generated.'
                          : 'Waiting for an administrator to send the code.'}
                      </p>
                    )}
                  </>
                )}
              </div>
            </Panel>
            <Panel title="Recovery key">
              <Form
                className="px-5 pb-5"
                caption={data.recovery ? 'Replace recovery key' : 'Generate recovery key'}
                submit={async (f) => {
                  const r = await api<{ key: string }>('/api/me/recovery', {
                    loginKey: str(f, 'loginKey'),
                  })
                  save(r.key)
                  reload('New recovery key generated.')
                }}
              >
                <p className="guide">
                  Use this one-time key to recover your account if you lose your sign-in key. Store it
                  separately.
                  {data.recovery
                    ? ' Last generated on ' +
                      when(data.recovery) +
                      '. Replacing it immediately invalidates the old recovery key.'
                    : ''}
                </p>
                <Field
                  key={version}
                  title="Current sign-in key"
                  type="password"
                  name="loginKey"
                  autoComplete="current-password"
                />
              </Form>
            </Panel>
          </div>
          <Panel
            title="Sign-in sessions"
            action={
              data.sessions.length > 1 && (
                <Form
                  caption="Sign out of other sessions"
                  submit={async () => {
                    await api('/api/me/sessions/end', {})
                    reload('Other sessions signed out.')
                  }}
                />
              )
            }
          >
            <p className="guide px-5 pb-4">
              End unfamiliar sessions here. Signing out a session leaves your API keys active.
            </p>
            <Table head={['Session', 'Signed in', 'Expires', 'Actions']}>
              {data.sessions.map((session) => (
                <tr key={session.id}>
                  <td>{session.current ? 'Current session' : 'Other session'}</td>
                  <td>{when(session.created_at / 1000)}</td>
                  <td>{when(session.expires_at / 1000)}</td>
                  <td>
                    {!session.current && (
                      <Form
                        caption="End session"
                        submit={async () => {
                          await api('/api/me/sessions/end', { id: session.id })
                          reload('Session ended.')
                        }}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </Table>
            {data.more && (
              <p className="guide p-4">
                Only the last 50 sessions appear here. Signing out of other sessions ends all sessions
                except this one.
              </p>
            )}
          </Panel>
        </>
      )}
      {backup && (
        <Modal
          locked
          title="Save your recovery key"
          description="You will only see this key once. Save it in a password manager."
          onClose={() => save('')}
        >
          <div className="space-y-4">
            <KeyValue value={backup} />
            <button className="btn btn-primary" onClick={() => save('')}>
              I saved it
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
