import { redirect } from 'next/navigation'

// A régi önálló Felvételek-lista teljesen beépült a Munkák panelbe
// (keresés + státusz + "Videós" szűrő) — ez a route csak visszafelé kompatibilis link.
export default function VideoCheckPage() {
  redirect('/dashboard/munkak')
}
