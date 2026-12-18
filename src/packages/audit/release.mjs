export function releaseAudit(run, { actor, requestId, version, reason }) {
  return (action) => {
    if (!['sponsorship_publish_requested', 'sponsorship_publish_failed'].includes(action))
      throw Error('Unknown release action')
    return run('INSERT INTO audit(user_id,action,subject,details) VALUES(?,?,?,?)', [
      actor,
      action,
      requestId,
      JSON.stringify({ version, reason }),
    ])
  }
}
