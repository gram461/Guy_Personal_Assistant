import { createHash, timingSafeEqual } from 'node:crypto'
import { decryptSecret, encryptSecret } from './tokenCrypto'

// Hands a Google sign-in from Apple's secure sheet back to the phone app. See components/synergy/nativeGoogle.ts.
// The code is encrypted, so it can't be read or forged, expires quickly, and only works with the app's own secret.

const CONTEXT = 'app-auth-code'
export const CODE_LIFETIME_MS = 60 * 1000
// How recent the Google sign-in has to be. Stops an older sign-in left in the browser from being handed out silently.
export const FRESH_SIGN_IN_MS = 5 * 60 * 1000
export const APP_CALLBACK = 'synergy://auth'

export type AppUser = { sub: string; name?: string | null; email?: string | null; picture?: string | null }

export const isChallenge = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value)

export function issueCode(user: AppUser, challenge: string, now = Date.now()): string {
  const { sub, name, email, picture } = user
  return encryptSecret(JSON.stringify({ user: { sub, name, email, picture }, challenge, expires: now + CODE_LIFETIME_MS }), CONTEXT)
}

// The person the code was issued for, or null if it is forged, expired, or the secret doesn't match.
export function redeemCode(code: unknown, verifier: unknown, now = Date.now()): AppUser | null {
  if (typeof code !== 'string' || typeof verifier !== 'string' || code.length > 8192 || verifier.length > 128) return null
  try {
    const { user, challenge, expires } = JSON.parse(decryptSecret(code, CONTEXT)) as { user: AppUser; challenge: string; expires: number }
    const given = Buffer.from(createHash('sha256').update(verifier).digest('base64url'))
    const wanted = Buffer.from(challenge)
    if (now > expires || given.length !== wanted.length || !timingSafeEqual(given, wanted)) return null
    return user
  } catch {
    return null
  }
}
