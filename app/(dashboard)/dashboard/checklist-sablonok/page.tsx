import { redirect } from 'next/navigation'

// A checklist sablonok a Beállítások → Checklist fülre költöztek
export default function ChecklistSablonokPage() {
  redirect('/dashboard/beallitasok')
}
