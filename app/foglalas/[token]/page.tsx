import type { Metadata } from 'next'
import PublicBookingClient from './PublicBookingClient'

export const metadata: Metadata = {
  title: 'Időpontfoglalás',
  robots: { index: false, follow: false },
}

export default async function PublicBookingPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  return <PublicBookingClient token={token} />
}
