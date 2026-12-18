import { z } from 'zod'
import { body, type Ctx, fail, label, sql, uuid } from '../http/server'
import type { TeamAction } from './team'

const command = z.union([
  z.strictObject({ action: z.literal('create'), name: label(60) }),
  z.strictObject({ action: z.literal('invite'), id: z.uuid(), email: z.email().max(200) }),
  z.strictObject({
    action: z.enum(['accept', 'decline', 'revoke', 'remove', 'leave', 'close']),
    id: z.uuid(),
  }),
])

async function change(c: Ctx, form: TeamAction) {
  const { id: user, email } = c.var.member
  const db = c.env.DB
  const id = form.action === 'create' ? uuid() : form.id
  // A membership ID identifies a single tenure. Stale actions cannot affect a later rejoin.
  switch (form.action) {
    case 'create':
      return sql(
        db,
        'INSERT INTO team_members(id,team_id,user_id,team_name) VALUES(?1,?1,?2,?3) ON CONFLICT(user_id) DO NOTHING',
        id,
        user,
        form.name,
      ).run()
    case 'invite': {
      const target = form.email.toLowerCase()
      if (target === email) fail(400, 'invalid_input')
      return sql(
        db,
        `INSERT INTO team_invitations(id,team_id,email)
    SELECT ?,id,? FROM team_members WHERE id=? AND team_id=id AND user_id=?
    ON CONFLICT(team_id,email) DO UPDATE SET id=excluded.id,expires_at=excluded.expires_at
    WHERE team_invitations.expires_at<=unixepoch()`,
        uuid(),
        target,
        id,
        user,
      ).run()
    }
    case 'accept': {
      // The invitation and the membership change together, even if another tab declines.
      const [added] = await db.batch([
        sql(
          db,
          `INSERT INTO team_members(id,team_id,user_id)
    SELECT id,team_id,? FROM team_invitations WHERE id=? AND email=? AND expires_at>unixepoch()
    ON CONFLICT(user_id) DO NOTHING`,
          user,
          id,
          email,
        ),
        sql(db, 'DELETE FROM team_invitations WHERE id=? AND changes()=1', id),
      ])
      return added
    }
    case 'decline':
      return sql(db, 'DELETE FROM team_invitations WHERE id=? AND email=?', id, email).run()
    case 'revoke':
      return sql(
        db,
        'DELETE FROM team_invitations WHERE id=? AND team_id IN (SELECT id FROM team_members WHERE id=team_id AND user_id=?)',
        id,
        user,
      ).run()
    case 'remove':
      return sql(
        db,
        'DELETE FROM team_members WHERE id=? AND id<>team_id AND team_id IN (SELECT id FROM team_members WHERE id=team_id AND user_id=?)',
        id,
        user,
      ).run()
    case 'leave':
      return sql(db, 'DELETE FROM team_members WHERE id=? AND id<>team_id AND user_id=?', id, user).run()
    case 'close':
      return sql(db, 'DELETE FROM team_members WHERE id=? AND id=team_id AND user_id=?', id, user).run()
  }
}

export async function customerTeam(c: Ctx) {
  const { id, email, emailVerified } = c.var.member
  if (!emailVerified) fail(403, 'team_verification_required')
  if (c.req.method === 'POST') {
    const result = await change(c, await body(c, command))
    if (!result.meta.changes) fail(409, 'team_changed')
    return c.json({ ok: true })
  }
  const db = c.env.DB
  const [roster, usage, received, sent] = await db.batch<Record<string, unknown>>([
    sql(
      db,
      `SELECT m.id,u.name,m.id=m.team_id AS owner,m.user_id=?1 AS me,m.team_name AS teamName
    FROM team_members m JOIN user u ON u.id=m.user_id
    WHERE m.team_id=(SELECT team_id FROM team_members WHERE user_id=?1)
    ORDER BY owner DESC,m.joined_at,m.id`,
      id,
    ),
    sql(
      db,
      `SELECT count(*) AS calls FROM team_members viewer
    JOIN team_members m ON m.team_id=viewer.team_id
    JOIN calls c ON c.user_id=m.user_id AND c.created_at>max(m.joined_at,viewer.joined_at,unixepoch()-2592000)
    WHERE viewer.user_id=?`,
      id,
    ),
    sql(
      db,
      `SELECT i.id,m.team_name AS teamName,u.email AS sender,i.expires_at AS expiresAt FROM team_invitations i
    JOIN team_members m ON m.id=i.team_id JOIN user u ON u.id=m.user_id
    WHERE i.email=? AND i.expires_at>unixepoch() ORDER BY i.expires_at DESC`,
      email,
    ),
    sql(
      db,
      `SELECT id,email,expires_at AS expiresAt FROM team_invitations
    WHERE team_id=(SELECT id FROM team_members WHERE user_id=? AND team_id=id)
    AND expires_at>unixepoch() ORDER BY expires_at DESC`,
      id,
    ),
  ])
  return c.json({
    members: roster.results,
    calls: usage.results[0].calls,
    incoming: received.results,
    outgoing: sent.results,
  })
}
