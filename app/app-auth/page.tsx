'use client'

import { signIn } from 'next-auth/react'
import { useEffect } from 'react'

// Shown for a moment inside the phone app's sign-in sheet, on the way to Google.
export default function AppAuthPage() {
  useEffect(() => {
    const challenge = new URLSearchParams(window.location.search).get('challenge') ?? ''
    void signIn('google', { callbackUrl: `/api/app-auth/finish?challenge=${encodeURIComponent(challenge)}` })
  }, [])

  return <p style={{ padding: 24, textAlign: 'center' }}>Opening Google sign-in…</p>
}
