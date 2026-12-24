import { NextRequest } from 'next/server'
import { getToken } from 'next-auth/jwt'
import { APP_CALLBACK, FRESH_SIGN_IN_MS, isChallenge, issueCode } from '@/lib/appAuth'

const back = (query: string) => new Response(null, { status: 302, headers: { Location: `${APP_CALLBACK}?${query}`, 'Cache-Control': 'no-store' } })

// Google has signed the person in within the sheet. Send the app a one-time code for that sign-in.
export async function GET(req: NextRequest) {
  const challenge = req.nextUrl.searchParams.get('challenge')
  const token = await getToken({ req })
  const fresh = typeof token?.signedInAt === 'number' && Date.now() - token.signedInAt < FRESH_SIGN_IN_MS
  if (!isChallenge(challenge) || !token?.sub || !fresh) return back('error=signin')

  return back(`code=${encodeURIComponent(issueCode({ ...token, sub: token.sub }, challenge))}`)
}
