import { useState } from 'react'
import { api, ServerError } from '@/packages/http/client'
import { str, when } from '@/packages/presentation/index'
import type { Profile } from '@/packages/profile/model'
import type { TeamAction, TeamView } from '@/packages/profile/team'
import { Field, Form, Panel, Modal } from './shared'
import { useRecords } from './useRecords'

const path = '/api/me/team'

export default function CustomerTeam({
  profile,
  refresh,
}: {
  profile: Profile
  refresh: () => Promise<void>
}) {
  if (!profile.member.emailVerified)
    return (
      <Panel title="Verify your email to use teams">
        <div className="space-y-4 px-5 pb-5">
          <p className="guide">
            Verify {profile.member.email} to see invitations, join a team or create your own.
          </p>
          <div className="flex flex-wrap gap-3">
            <a href="/#dashboard/account" className="btn btn-primary">
              Verify email
            </a>
            <button className="btn btn-outline" onClick={() => void refresh()}>
              Check verification
            </button>
          </div>
        </div>
      </Panel>
    )
  return <Team key={profile.member.id} />
}

function Team() {
  const { data, status, reload } = useRecords<TeamView>(path)
  const [notice, tell] = useState('')
  const [confirm, setConfirm] = useState<{ request: TeamAction; title: string; description: string }>()
  async function change(request: TeamAction, message: string) {
    tell('')
    try {
      await api(path, request)
    } catch (e) {
      if (e instanceof ServerError && e.status === 409)
        throw new Error(
          'This invitation or membership has changed. Refresh the team and check for a pending invitation.',
        )
      throw e
    }
    setConfirm(undefined)
    tell(message)
    reload()
  }
  const owner = data?.members.find((m) => m.owner)
  const me = data?.members.find((m) => m.me)
  const row =
    'flex flex-wrap items-center justify-between gap-3 border-t px-5 py-4 text-sm wrap-anywhere'
  return (
    <div className="space-y-5 wrap-anywhere">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="guide max-w-xl">
          Join one team at a time. Members share display names and a combined call count. API keys,
          queries, results, permissions and billing stay separate.
        </p>
        <button className="btn btn-outline" onClick={reload}>
          Refresh team
        </button>
      </div>
      {notice && (
        <p role="status" className="text-sm text-success">
          {notice}
        </p>
      )}
      {status}
      {data && (
        <>
          {data.incoming.length > 0 && (
            <Panel title="Invitations">
              {me && <p className="guide px-5 pb-4">Leave your current team before joining another.</p>}
              {data.incoming.map((i) => (
                <div className={row} key={i.id}>
                  <div>
                    <p className="font-medium">{i.teamName}</p>
                    <p className="text-muted">
                      From {i.sender} · Expires {when(i.expiresAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {!me && (
                      <Form
                        caption="Accept"
                        submit={() => change({ action: 'accept', id: i.id }, 'You joined the team.')}
                      />
                    )}
                    <Form
                      caption="Decline"
                      submit={() => change({ action: 'decline', id: i.id }, 'Invitation declined.')}
                    />
                  </div>
                </div>
              ))}
            </Panel>
          )}
          {!owner || !me ? (
            <Panel title="Create a team">
              <Form
                className="max-w-lg px-5 pb-5"
                caption="Create team"
                submit={(f) => change({ action: 'create', name: str(f, 'name') }, 'Team created.')}
              >
                <Field name="name" title="Team name" maxLength={60} />
              </Form>
            </Panel>
          ) : (
            <>
              <Panel title={owner.teamName!}>
                <div className="space-y-1 px-5 pb-5">
                  <p className="text-2xl font-medium tabular-nums">
                    {data.calls.toLocaleString('en-US')} accepted calls
                  </p>
                  <p className="guide">
                    Last 30 days, including failed and pending calls. Counts cover only current members
                    while you and they were both on this team.
                  </p>
                </div>
                {data.members.map((m) => (
                  <div className={row} key={m.id}>
                    <p>
                      {m.name}
                      {m.me ? ' (you)' : ''} · {m.owner ? 'Owner' : 'Member'}
                    </p>
                    {!!owner.me && !m.me && (
                      <button
                        className="btn btn-outline"
                        onClick={() =>
                          setConfirm({
                            request: { action: 'remove', id: m.id },
                            title: 'Remove member',
                            description: 'Remove ' + m.name + ' from this team and its call count?',
                          })
                        }
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </Panel>
              {!!owner.me && (
                <Panel title="Invite a member">
                  <Form
                    className="max-w-lg px-5 pb-5"
                    caption="Create invitation"
                    submit={(f) =>
                      change(
                        { action: 'invite', id: owner.id, email: str(f, 'email') },
                        'Invitation created. Ask the recipient to open Team in their Dashboard.',
                      )
                    }
                  >
                    <Field
                      name="email"
                      title="Member email"
                      type="email"
                      maxLength={200}
                      hint="Invitations appear in DataSite for seven days. Recipients see your verified email and team name. No email is sent."
                    />
                  </Form>
                  {data.outgoing.map((i) => (
                    <div className={row} key={i.id}>
                      <p>
                        {i.email} · Expires {when(i.expiresAt)}
                      </p>
                      <Form
                        caption="Revoke invitation"
                        submit={() => change({ action: 'revoke', id: i.id }, 'Invitation revoked.')}
                      />
                    </div>
                  ))}
                </Panel>
              )}
              <button
                className="btn btn-outline"
                onClick={() =>
                  setConfirm(
                    owner.me
                      ? {
                          request: { action: 'close', id: owner.id },
                          title: 'Delete team',
                          description:
                            'Remove all memberships and invitations for ' +
                            owner.teamName +
                            '? Individual accounts remain active.',
                        }
                      : {
                          request: { action: 'leave', id: me.id },
                          title: 'Leave team',
                          description:
                            'Leave ' + owner.teamName + '? You will need a new invitation to return.',
                        },
                  )
                }
              >
                {owner.me ? 'Delete team' : 'Leave team'}
              </button>
            </>
          )}
        </>
      )}
      {confirm && (
        <Modal
          confirm
          title={confirm.title}
          description={confirm.description}
          onClose={() => setConfirm(undefined)}
        >
          <Form
            destructive
            caption={confirm.title}
            submit={() => change(confirm.request, 'Team updated.')}
          />
        </Modal>
      )}
    </div>
  )
}
