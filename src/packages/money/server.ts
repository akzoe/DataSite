import { fail } from '../http/server'
export function liveEnabled(env: Env) {
  return env.LIVE_CAPABLE === 'yes'
}
export function prelaunch(env: Env) {
  return env.LIVE_CAPABLE === 'no'
}
type Capability = 'issue' | 'rotate' | 'call' | 'deposit' | 'approve' | 'activate' | 'reject' | 'pause'
export function requireEnabled(env: Env, action: Capability, unit: string) {
  if (action === 'reject' || action === 'pause') return
  if (unit !== 'TST' && !liveEnabled(env)) fail(409, 'live_locked')
}
