'use client'

import Link from 'next/link'
import Icon from '@/app/_components/Icon'
import { usePermissions } from '@/app/_hooks/usePermissions'

export default function NewAjanlatButton() {
  const { can } = usePermissions()
  if (!can('ajanlat:write')) return null
  return (
    <Link href="/dashboard/ajanlatok/new" className="btn btn-primary btn-sm">
      <Icon name="plus" size={14} /> Új ajánlat
    </Link>
  )
}
