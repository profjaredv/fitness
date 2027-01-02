// Encrypts Tonal and Google refresh tokens, and the key for notifications, with AES-256-GCM. The member ID is authenticated along with the token,
// so a token copied onto another member's row cannot be opened.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

/** Raise this when the key changes, and keep the old key available until every token is encrypted again. */
export const KEY_VERSION = 1

function key() {
  const bytes = Buffer.from(process.env.TOKEN_ENCRYPTION_KEY ?? '', 'base64')
  if (bytes.length !== 32) throw new Error('TOKEN_ENCRYPTION_KEY must be 32 bytes in base64')
  return bytes
}

export function hasTokenKey() {
  try {
    return Boolean(key())
  } catch {
    return false
  }
}

type Service = 'tonal' | 'google' | 'push'
const context = (memberId: string, version: number, service: Service) =>
  Buffer.from(`${service}-refresh-token:v${version}:${memberId}`)

export function sealToken(token: string, memberId: string, service: Service = 'tonal') {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(), iv, { authTagLength: 16 })
  cipher.setAAD(context(memberId, KEY_VERSION, service))
  const body = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()])
  return { sealed: Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64'), keyVersion: KEY_VERSION }
}

export function openToken(sealed: string, keyVersion: number, memberId: string, service: Service = 'tonal') {
  if (keyVersion !== KEY_VERSION) throw new Error('No key for this token version')
  const bytes = Buffer.from(sealed, 'base64')
  const decipher = createDecipheriv('aes-256-gcm', key(), bytes.subarray(0, 12), { authTagLength: 16 })
  decipher.setAAD(context(memberId, keyVersion, service))
  decipher.setAuthTag(bytes.subarray(12, 28))
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8')
}
