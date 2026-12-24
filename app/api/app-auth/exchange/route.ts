import { NextRequest, NextResponse } from 'next/server'
import { encode } from 'next-auth/jwt'
import { redeemCode } from '@/lib/appAuth'
import { userExists } from '@/lib/users'

const SESSION_SECONDS = 30 * 24 * 60 * 60 // NextAuth's own default

const refuse = (status: number) => NextResponse.json({ ok: false }, { status })

// The app trades its code and secret for the same sign-in cookie the website uses.
export async function POST(req: NextRequest) {
  // A form on another site can't send JSON, so it can't sign someone into an account that isn't theirs.
  if (!req.headers.get('content-type')?.startsWith('application/json')) return refuse(415)

  const body = (await req.json().catch(() => null)) as { code?: unknown; verifier?: unknown } | null
  const user = redeemCode(body?.code, body?.verifier)
  if (!user || !(await userExists(user.sub))) return refuse(400)

  const value = await encode({ token: { ...user, signedInAt: Date.now() }, secret: process.env.NEXTAUTH_SECRET!, maxAge: SESSION_SECONDS })
  // The same rule NextAuth uses to name its cookie, so it finds this one.
  const secure = process.env.NEXTAUTH_URL?.startsWith('https://') ?? !!process.env.VERCEL
  const res = NextResponse.json({ ok: true })
  res.cookies.set(secure ? '__Secure-next-auth.session-token' : 'next-auth.session-token', value, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: SESSION_SECONDS,
  })
  return res
}
