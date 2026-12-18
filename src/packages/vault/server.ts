import { randomBytes } from 'node:crypto'
import { Buffer } from 'node:buffer'
async function aesKey(env: Env) {
  return crypto.subtle.importKey('raw', Buffer.from(env.DATA_KEY, 'base64url'), 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ])
}
async function seal(env: Env, context: string, value: string) {
  const iv = randomBytes(12)
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: Buffer.from(context) },
    await aesKey(env),
    Buffer.from(value),
  )
  return iv.toString('base64url') + '.' + Buffer.from(encrypted).toString('base64url')
}
async function open(env: Env, context: string, sealed: string) {
  const [nonce, ciphertext] = sealed.split('.')
  const raw = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: Buffer.from(nonce, 'base64url'), additionalData: Buffer.from(context) },
    await aesKey(env),
    Buffer.from(ciphertext, 'base64url'),
  )
  return Buffer.from(raw).toString()
}

function scoped(purpose: 'call' | 'source' | 'contact' | 'billing') {
  return {
    save: (env: Env, id: string, plain: string) => seal(env, purpose + ':' + id, plain),
    read: (env: Env, id: string, cipher: string) => open(env, purpose + ':' + id, cipher),
  }
}
export const receipts = scoped('call')
export const credentials = scoped('source')
export const messages = scoped('contact')
export const billingProfiles = scoped('billing')
