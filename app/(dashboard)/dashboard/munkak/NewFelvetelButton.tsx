'use client'

import Link from 'next/link'
import { usePermissions } from '@/app/_hooks/usePermissions'

export default function NewFelvetelButton() {
  const { can } = usePermissions()
  if (!can('felvetel:write')) return null
  return (
    <Link href="/dashboard/felvetelek/new" className="btn btn-primary btn-sm">
      + Új felvétel
    </Link>
  )
}
