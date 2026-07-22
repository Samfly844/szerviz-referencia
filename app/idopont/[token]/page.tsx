import type { Metadata } from 'next'
import ManageAppointmentClient from './ManageAppointmentClient'

export const metadata: Metadata = {
  title: 'Időpont kezelése',
  robots: { index: false, follow: false },
}

export default async function ManageAppointmentPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  return <ManageAppointmentClient token={token} />
}
