import { useState } from 'react'
import { api } from '@/packages/http/client'
import { str } from '@/packages/presentation/index'
import type { Profile } from '@/packages/profile/model'
import { CopyValue, Field, Form, Panel } from './shared'

export default function CustomerProfile({
  profile: { member },
  refresh,
}: {
  profile: Profile
  refresh: () => Promise<void>
}) {
  const [saved, setSaved] = useState(false)
  return (
    <div className="space-y-5">
      <Panel title="Profile details">
        <div className="space-y-5 px-5 pb-5">
          <Form
            key={member.id + ':' + member.name}
            caption="Save changes"
            className="max-w-xl"
            submit={async (form) => {
              setSaved(false)
              await api('/api/me/profile', { name: str(form, 'name') })
              await refresh()
              setSaved(true)
            }}
          >
            <Field
              title="Display name"
              name="name"
              autoComplete="name"
              defaultValue={member.name}
              maxLength={60}
              onChange={() => setSaved(false)}
            />
          </Form>
          {saved && (
            <p role="status" className="text-sm text-success">
              Display name saved.
            </p>
          )}
          <div className="space-y-2 border-t pt-4 text-sm">
            <p className="text-muted">Account ID</p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="wrap-anywhere">{member.id}</code>
              <CopyValue value={member.id} label="Copy account ID" />
            </div>
          </div>
        </div>
      </Panel>
      <Panel title="Sign-in email">
        <div className="space-y-4 px-5 pb-5">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="wrap-anywhere">{member.email}</span>
            <span className="rounded-full bg-subtle px-2 py-1 text-xs font-medium">
              {member.emailVerified ? 'Verified' : 'Unverified'}
            </span>
          </div>
          <a href="/#dashboard/account" className="btn btn-outline">
            {member.emailVerified ? 'Manage account security' : 'Verify email in Security'}
          </a>
          <p className="guide">
            To ask about changing your sign-in email,{' '}
            <a href="/legal/contact" className="underline">
              contact support
            </a>{' '}
            and choose “APIs and accounts”.
          </p>
        </div>
      </Panel>
      <Panel title="Account deletion">
        <div className="space-y-3 px-5 pb-5">
          <p className="guide">
            Save any results or monthly summaries you still need before requesting deletion. DataSite may
            ask you to verify your identity.
          </p>
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <a href="/legal/data-requests" className="btn btn-outline">
              Request account deletion
            </a>
            <a href="/legal/export" className="underline">
              How to export your data
            </a>
          </div>
        </div>
      </Panel>
    </div>
  )
}
