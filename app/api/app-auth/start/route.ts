import { NextRequest, NextResponse } from 'next/server'
import { isChallenge } from '@/lib/appAuth'

// Where the phone app's sign-in sheet opens. Starting Google sign-in needs a page, so this checks the request and passes it on.
export async function GET(req: NextRequest) {
  const challenge = req.nextUrl.searchParams.get('challenge')
  if (!isChallenge(challenge)) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  return NextResponse.redirect(new URL(`/app-auth?challenge=${challenge}`, req.url))
}
