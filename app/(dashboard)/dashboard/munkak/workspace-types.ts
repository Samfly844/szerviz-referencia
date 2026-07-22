export interface WorkspaceDetail {
  id: string
  rendszam: string
  alvazsszam: string | null
  ugyfelNev: string | null
  ugyfelEmail: string | null
  ugyfelTelefon: string | null
  keszito: string | null
  megjegyzes: string | null
  belsoMegjegyzes: string | null
  kategoria: string | null
  statusz: string
  createdAt: string
  updatedAt: string
  fajlok: WsFajl[]
  checklist: WsChecklist | null
  ajanlat: WsAjanlat | null
  ertekeles: { csillag?: number; szoveg?: string } | null
  ugyfelValasz: string | null
  megtekintetteDatum: string | null
  auto: WsAuto | null
}

export interface WsFajl {
  url: string
  tipus: 'video' | 'kep'
  public_id?: string
  size?: number
}

export interface WsChecklist {
  templateId?: string
  templateNev?: string
  tetelek: WsChecklistTetel[]
}

export interface WsChecklistTetel {
  id: string
  szoveg: string
  allapot: 'ok' | 'hiba' | 'na' | null
  megjegyzes?: string
}

export interface WsAjanlat {
  osszeg: number
  leiras?: string
  tetelek?: { leiras: string; osszeg: number }[]
}

export interface WsAuto {
  id: string
  rendszam: string
  marka: string
  tipus: string
  evjarat: number | null
  alvazsszam: string | null
  motorkod: string | null
  kmOra: number | null
  muszakiLejarat: string | null
  ugyfelNev: string | null
  ugyfelEmail: string | null
  ugyfelTelefon: string | null
}

export type WorkspaceTab = 'attekintes' | 'fajlok' | 'uzenetek' | 'elozmenyek'
