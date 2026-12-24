import { createHash, randomBytes } from 'node:crypto'
import { decode, encode } from 'next-auth/jwt'
import { NextRequest } from 'next/server'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { GET as finish } from '@/app/api/app-auth/finish/route'
import { POST as exchange } from '@/app/api/app-auth/exchange/route'
import { GET as start } from '@/app/api/app-auth/start/route'
import { CODE_LIFETIME_MS, issueCode, redeemCode } from '@/lib/appAuth'

vi.mock('@/lib/users', () => ({ userExists: vi.fn(async (id: string) => id === 'user-1') }))

const SITE = 'https://synergy.example'
const verifier = 'v'.repeat(43)
const challenge = createHash('sha256').update(verifier).digest('base64url')

beforeAll(() => {
  process.env.TOKEN_ENCRYPTION_KEY = randomBytes(32).toString('base64')
  process.env.NEXTAUTH_SECRET = 'test-secret'
  process.env.NEXTAUTH_URL = SITE
})

const post = (body: unknown, type = 'application/json') =>
  exchange(new NextRequest(`${SITE}/api/app-auth/exchange`, { method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify(body) }))

async function finishWith(signedInAt: number) {
  const session = await encode({ token: { sub: 'user-1', signedInAt }, secret: 'test-secret' })
  const res = await finish(new NextRequest(`${SITE}/api/app-auth/finish?challenge=${challenge}`, { headers: { cookie: `__Secure-next-auth.session-token=${session}` } }))
  return new URL(res.headers.get('location')!)
}

describe('the code', () => {
  it('works only with the right secret, before it expires, and unaltered', () => {
    const code = issueCode({ sub: 'user-1' }, challenge, 1000)
    expect(redeemCode(code, verifier, 1000)).toMatchObject({ sub: 'user-1' })
    expect(redeemCode(code, 'w'.repeat(43), 1000)).toBeNull()
    expect(redeemCode(code, verifier, 1001 + CODE_LIFETIME_MS)).toBeNull()
    expect(redeemCode(code.slice(0, -4) + 'AAAA', verifier, 1000)).toBeNull()
    expect(redeemCode(undefined, verifier)).toBeNull()
  })
})

describe('the routes', () => {
  it('start passes a good request on and refuses a bad one', async () => {
    const good = await start(new NextRequest(`${SITE}/api/app-auth/start?challenge=${challenge}`))
    expect(good.headers.get('location')).toBe(`${SITE}/app-auth?challenge=${challenge}`)
    expect((await start(new NextRequest(`${SITE}/api/app-auth/start?challenge=short`))).status).toBe(400)
  })

  it('finish gives a code only for a sign-in that just happened', async () => {
    expect((await finishWith(Date.now())).searchParams.get('code')).toBeTruthy()
    expect((await finishWith(Date.now() - 60 * 60 * 1000)).searchParams.get('error')).toBe('signin')
  })

  it('exchange sets the website sign-in cookie', async () => {
    const code = (await finishWith(Date.now())).searchParams.get('code')
    const res = await post({ code, verifier })
    expect(res.status).toBe(200)
    const cookie = res.cookies.get('__Secure-next-auth.session-token')!
    expect(cookie).toMatchObject({ httpOnly: true, secure: true })
    expect(await decode({ token: cookie.value, secret: 'test-secret' })).toMatchObject({ sub: 'user-1' })
  })

  it('exchange refuses a wrong secret, a deleted account, and form posts', async () => {
    const code = issueCode({ sub: 'user-1' }, challenge)
    expect((await post({ code, verifier: 'x'.repeat(43) })).status).toBe(400)
    expect((await post({ code: issueCode({ sub: 'gone' }, challenge), verifier })).status).toBe(400)
    expect((await post({ code, verifier }, 'text/plain')).status).toBe(415)
  })
})
