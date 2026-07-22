import type { VehicleFieldId } from './schema'

export interface MunkalapRow { megnevezes: string; mennyiseg: string; egysegar: string; afa: string; osszeg: string }
export interface MunkalapChecklistItem { szoveg: string; kotelezo: boolean; allapot: '' | 'ok' | 'hiba'; megjegyzes: string }

export interface MunkalapData {
  szerviz: {
    nev: string; cim: string; tel: string; email: string; adoszam: string; szamlaszam: string; web: string
    logoUrl?: string; logoScanUrl?: string; logoCrop?: { x: number; y: number; w: number; h: number }
  }
  doc: { sorszam: string; kelt: string; ugyfelNev: string; ugyfelTel: string; ugyfelEmail: string }
  jarmu: Record<VehicleFieldId, string>
  rows: MunkalapRow[]
  checklistNev: string
  checklist: MunkalapChecklistItem[]
  totals: { netto: string; afa: string; brutto: string } | null
}

/** Minta-adat a szerkesztő előnézetéhez (a valós adat a felvételből jön nyomtatáskor). */
export function sampleMunkalapData(): MunkalapData {
  const ev = new Date().getFullYear()
  return {
    szerviz: { nev: 'Szerviz neve', cim: '1234 Budapest, Példa u. 1.', tel: '+36 30 123 4567',
      email: 'info@szerviz.hu', adoszam: '12345678-1-23', szamlaszam: '12345678-12345678', web: 'szerviz.hu' },
    doc: { sorszam: `${ev}/001`, kelt: new Date().toLocaleDateString('hu-HU'),
      ugyfelNev: 'Ügyfél neve', ugyfelTel: '+36 xx xxx xxxx', ugyfelEmail: 'ugyfel@email.hu' },
    jarmu: { rendszam: 'ABC-123', marka_tipus: 'Opel Astra', evjarat: '', km_ora: '', alvaz: '', uzemanyag: '', szin: '' },
    rows: [],
    checklistNev: 'Általános átvizsgálás',
    checklist: [
      { szoveg: 'Fékrendszer ellenőrzése', kotelezo: true, allapot: '', megjegyzes: '' },
      { szoveg: 'Olajszint', kotelezo: false, allapot: '', megjegyzes: '' },
    ],
    totals: null,
  }
}
