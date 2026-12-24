// The phone app's Google sign-in. Google refuses to sign people in inside an app's own window, so it happens in Apple's secure
// sign-in sheet. The sheet doesn't share cookies with the app, so the website hands the sign-in back:
//
//   1. The app makes a secret and opens  /api/app-auth/start?challenge=<SHA-256 of the secret>  in the sheet.
//   2. After Google, the website redirects to  synergy://auth?code=<short-lived code>  (or ?error=...).
//   3. The app posts the code and the secret to  /api/app-auth/exchange,  which sets the sign-in cookie in the app.
//
// The code alone is useless to anyone else, because only this app holds the secret.

export const CALLBACK_SCHEME = 'synergy'

export type SecureSignInLike = {
  start: (options: { url: string; callbackScheme: string }) => Promise<{ url: string }>
}

export type GoogleSignInDeps = {
  secureSignIn: SecureSignInLike
  siteOrigin: string
  fetchFn?: typeof fetch
}

export type GoogleSignInResult = { ok: true } | { ok: false; message: string }

const NOT_FINISHED = "Google sign-in wasn't finished, so nothing was changed."
const FAILED = "Google sign-in didn't work. Please try again."

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export function newVerifier(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)))
}

export async function challengeFor(verifier: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
}

// The code from the address the sheet came back with, or null if it isn't a successful answer to us.
export function codeFromCallback(url: string): string | null {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== `${CALLBACK_SCHEME}:` || parsed.host !== 'auth') return null
    return parsed.searchParams.get('code') || null
  } catch {
    return null
  }
}

export async function signInWithGoogle({ secureSignIn, siteOrigin, fetchFn = fetch }: GoogleSignInDeps): Promise<GoogleSignInResult> {
  const verifier = newVerifier()

  let callback: string
  try {
    const url = `${siteOrigin}/api/app-auth/start?challenge=${await challengeFor(verifier)}`
    callback = (await secureSignIn.start({ url, callbackScheme: CALLBACK_SCHEME })).url
  } catch {
    // Closing the sheet lands here too.
    return { ok: false, message: NOT_FINISHED }
  }

  const code = codeFromCallback(callback)
  if (!code) return { ok: false, message: FAILED }

  try {
    const res = await fetchFn('/api/app-auth/exchange', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, verifier }),
    })
    return res.ok ? { ok: true } : { ok: false, message: FAILED }
  } catch {
    return { ok: false, message: 'The server could not be reached. Check your internet connection and try again.' }
  }
}
