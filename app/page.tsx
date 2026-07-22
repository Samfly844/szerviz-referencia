import { redirect } from 'next/navigation'

// REFERENCIA / DEMO BUILD
// A publikus marketing/landing oldal (árazással, csomagokkal) el lett távolítva.
// A gyökér közvetlenül a bejelentkezésre irányít — a referencia-verzió a terméket
// mutatja be, nem az értékesítési oldalt.
export default function RootPage() {
  redirect('/login')
}
