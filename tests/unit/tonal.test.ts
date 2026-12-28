import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getUserId, signIn, TonalError } from '@/lib/tonal/client'
import { hasTokenKey, openToken, sealToken } from '@/lib/tonal/token-box'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})
const answer = (status: number, body: unknown) => {
  const fake = vi.fn<typeof fetch>(async () => Response.json(body, { status }))
  vi.stubGlobal('fetch', fake)
  return fake
}
const problem = async (work: Promise<unknown>) => {
  const error = await work.catch(e => e)
  expect(error).toBeInstanceOf(TonalError)
  return error as TonalError
}

describe('Tonal client', () => {
  it.each([
    [403, { error: 'invalid_grant' }, 'rejected'],
    [403, { error: 'access_denied' }, 'blocked'],
    [403, '<html>', 'blocked'],
    [429, { error: 'too_many_attempts' }, 'blocked'],
    [500, {}, 'unavailable'],
    [200, { id_token: 'x' }, 'changed'],
    [200, { hello: 1 }, 'changed'],
  ])('reads a %i sign-in answer %j as %s', async (status, body, expected) => {
    answer(status, body)
    expect((await problem(signIn('a@example.com', 'pw'))).problem).toBe(expected)
  })

  it('never puts the password, a token, or Tonal\'s own text in an error', async () => {
    answer(400, { error: 'Bad hunter2', error_description: 'hunter2 secret-token' })
    const error = await problem(signIn('a@example.com', 'hunter2'))
    expect(`${error.stack} ${JSON.stringify(error)}`).not.toMatch(/hunter2|secret-token|a@example/)
  })

  it('reads only the ID from the profile, with GET', async () => {
    const fake = answer(200, { id: 'abc-123', weightPounds: 150 })
    expect(await getUserId('t')).toBe('abc-123')
    expect(fake.mock.calls[0]).toMatchObject(['https://api.tonal.com/v6/users/userinfo', { method: 'GET' }])
  })

  it('rejects an ID that could change a path', async () => {
    answer(200, { id: '../admin' })
    expect((await problem(getUserId('t'))).problem).toBe('changed')
  })

  it('treats a network failure as unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('secret') }))
    expect((await problem(getUserId('t'))).summary).toBe('profile: no answer')
  })
})

describe('token encryption', () => {
  beforeEach(() => vi.stubEnv('TOKEN_ENCRYPTION_KEY', Buffer.alloc(32, 7).toString('base64')))

  it('opens only for the member it was sealed for', () => {
    const { sealed, keyVersion } = sealToken('refresh-me', 'nadia')
    expect(Buffer.from(sealed, 'base64').toString('latin1')).not.toContain('refresh-me')
    expect(openToken(sealed, keyVersion, 'nadia')).toBe('refresh-me')
    expect(() => openToken(sealed, keyVersion, 'otis')).toThrow()
    expect(sealToken('refresh-me', 'nadia').sealed).not.toBe(sealed)
  })

  it('refuses a changed token or another key', () => {
    const { sealed, keyVersion } = sealToken('refresh-me', 'nadia')
    const bytes = Buffer.from(sealed, 'base64')
    bytes[bytes.length - 1]! ^= 1
    expect(() => openToken(bytes.toString('base64'), keyVersion, 'nadia')).toThrow()
    vi.stubEnv('TOKEN_ENCRYPTION_KEY', Buffer.alloc(32, 8).toString('base64'))
    expect(() => openToken(sealed, keyVersion, 'nadia')).toThrow()
  })

  it('needs a 32-byte key', () => {
    vi.stubEnv('TOKEN_ENCRYPTION_KEY', 'short')
    expect(hasTokenKey()).toBe(false)
  })
})
