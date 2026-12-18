import { sql, type Ctx } from '../http/server'
type Changes = {
  from: string | boolean
  to: string | boolean
  reason?: string | null
  role?: string
  scope?: string
}
type Action =
  | 'legal_save'
  | 'legal_publish'
  | 'legal_withdraw'
  | 'access_changed'
  | 'role_changed'
  | 'email_prepared'
  | 'trial_paused'
  | 'trial_resumed'
  | 'funding_enabled'
  | 'funding_disabled'
  | 'published_rights_confirmed'
  | 'unpublished'
  | 'contact_claim'
  | 'contact_close'
  | 'contact_reopen'
  | 'payment_approved'
  | 'payment_rejected'
export function audit(
  c: Ctx,
  ...[action, id, change]:
    [Action, string, Changes?] | ['source_created' | 'product_created', string, string]
) {
  const details =
    typeof change === 'string'
      ? change
      : change
        ? JSON.stringify({
            from: change.from,
            to: change.to,
            reason: change.reason,
            role: change.role,
            scope: change.scope,
          })
        : null
  return sql(
    c.env.DB,
    `INSERT INTO audit(user_id,action,subject,details) SELECT ?,?,?,? WHERE changes()>0`,
    c.var.member.id,
    action,
    id,
    details,
  )
}

export function recoveryAudit(
  db: D1Database,
  operatorId: string,
  now: number | null,
  { holds, results, sessions: expiredSessions }: { holds: string; results: string; sessions: string },
) {
  return sql(
    db,
    `INSERT INTO audit(user_id,action,subject,details)
      VALUES(?2,'recovery','calls',json_object(
        'released',(SELECT count(*) FROM (${holds})),
        'pruned',(SELECT count(*) FROM (${results})),
        'sessions',(SELECT count(*) FROM (${expiredSessions}))))`,
    now,
    operatorId,
  )
}
