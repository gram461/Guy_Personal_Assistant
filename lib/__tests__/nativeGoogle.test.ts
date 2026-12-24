import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import type { Synergy } from '@/Guy-Scraper/desktop/ui/bridge'
import { createAppBridge } from '@/components/synergy/appBridge'
import { challengeFor, codeFromCallback, signInWithGoogle } from '@/components/synergy/nativeGoogle'
import type { InAppBrowserLike } from '@/components/synergy/nativeSignIn'

const SITE = 'https://synergy.example'
const sheet = (url = 'synergy://auth?code=abc') => ({ start: vi.fn(async () => ({ url })) })
const server = (status = 200) => vi.fn(async () => new Response('{}', { status }))

describe('codeFromCallback', () => {
  it('accepts only our own callback address', () => {
    expect(codeFromCallback('synergy://auth?code=abc')).toBe('abc')
    for (const url of ['synergy://auth?error=denied', 'synergy://other?code=abc', 'https://auth?code=abc', 'nonsense']) expect(codeFromCallback(url)).toBeNull()
  })
})

describe('signInWithGoogle', () => {
  it('sends the hash in the address and the secret only in the exchange', async () => {
    const secureSignIn = sheet()
    const fetchFn = server()
    expect(await signInWithGoogle({ secureSignIn, siteOrigin: SITE, fetchFn })).toEqual({ ok: true })

    const [{ url, callbackScheme }] = secureSignIn.start.mock.calls[0] as unknown as [{ url: string; callbackScheme: string }]
    const [path, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    const { code, verifier } = JSON.parse(init.body as string)
    expect(callbackScheme).toBe('synergy')
    expect(path).toBe('/api/app-auth/exchange')
    expect(code).toBe('abc')
    expect(url).toBe(`${SITE}/api/app-auth/start?challenge=${createHash('sha256').update(verifier).digest('base64url')}`)
    expect(url).not.toContain(verifier)
    expect(await challengeFor(verifier)).toHaveLength(43)
  })

  it('changes nothing when the sheet is closed or comes back with an error', async () => {
    const fetchFn = server()
    const closed = { start: vi.fn(async () => { throw new Error('cancelled') }) }
    expect(await signInWithGoogle({ secureSignIn: closed, siteOrigin: SITE, fetchFn })).toMatchObject({ ok: false, message: expect.stringContaining("wasn't finished") })
    expect((await signInWithGoogle({ secureSignIn: sheet('synergy://auth?error=denied'), siteOrigin: SITE, fetchFn })).ok).toBe(false)
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('reports a refused exchange', async () => {
    expect((await signInWithGoogle({ secureSignIn: sheet(), siteOrigin: SITE, fetchFn: server(400) })).ok).toBe(false)
  })
})

describe('the phone app bridge and Google', () => {
  const schoology = { plugin: {} as InAppBrowserLike, loadHelperCode: async () => '', schoologyOrigin: 'https://school.example' }
  const base = () => ({ googleStatus: vi.fn(async () => ({ ok: true, configured: true, connected: true, email: 'a@b.c' })) }) as unknown as Synergy

  it('keeps Google hidden in an app without the sign-in sheet', async () => {
    expect(await createAppBridge(base(), schoology).googleStatus()).toMatchObject({ configured: false })
  })

  it('offers Google when the app has the sheet, and reports the account after signing in', async () => {
    vi.stubGlobal('fetch', server())
    const bridge = createAppBridge(base(), schoology, { secureSignIn: sheet(), siteOrigin: SITE })
    expect(await bridge.googleStatus()).toMatchObject({ configured: true })
    expect(await bridge.googleConnect()).toMatchObject({ ok: true, connected: true, email: 'a@b.c' })
    vi.unstubAllGlobals()
  })
})
