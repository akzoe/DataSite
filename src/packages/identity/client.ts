import { api } from '../http/client'
export type Prepared = { loginKey: string; proof: string }
export function beginRegistration(name: string, email: string) {
  return api<Prepared>('/api/auth/register', { email, name, step: 'prepare' })
}
export function confirmRegistration(saved: { name: string; email: string; step: Prepared }) {
  return api('/api/auth/register', saved)
}

export type Step = { key: string; until: number; proof: string }
type Target = { email: string; recovery: string } | { credential: string }
function change(target: Target, step: Step | 'prepare') {
  const rotate = 'credential' in target
  return api<Step>(
    rotate ? '/api/me/keys/' + target.credential + '/rotate' : '/api/auth/restore',
    rotate ? { step } : { email: target.email, recovery: target.recovery, step },
  )
}
export function prepareChange(target: Target) {
  return change(target, 'prepare')
}
export async function confirmChange(target: Target, step: Step) {
  await change(target, step)
}

export const signInMember = (email: string, loginKey: string) =>
  api('/api/auth/login', { email, loginKey })
export const endSession = () => api('/api/auth/logout', {})
