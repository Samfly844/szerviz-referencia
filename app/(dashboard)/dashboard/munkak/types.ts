export interface MunkaItem {
  id: string
  rendszam: string
  ugyfelNev: string | null
  ugyfelEmail: string | null
  ugyfelTelefon: string | null
  statusz: string
  createdAt: string
  fajlokCount: number
  checklistProgress: { kesz: number; osszes: number } | null
  ajanlatOsszeg: number | null
  tipus: string
  kategoria: string | null
  megjegyzes: string | null
  keszito: string | null
}

export interface TemplateItem {
  id: string
  nev: string
  tetelek: { id: string; szoveg: string; kotolezo?: boolean }[]
}

export type ViewMode = 'pipeline' | 'split' | 'karton'

export interface AjanlatTetel {
  id: string
  leiras: string
  osszeg: string
}

export interface WizardData {
  // Step 1
  rendszam: string
  alvazsszam: string
  ugyfelNev: string
  ugyfelEmail: string
  ugyfelTelefon: string
  keszito: string
  megjegyzes: string
  kategoria: string
  // Step 2
  fajlok: WizardFile[]
  // Step 3
  checklist: ChecklistResult | null
  // Step 4 — ajánlat tételek + opcionális összeg override
  ajanlatTetelek: AjanlatTetel[]
  ajanlatOsszegOverride: string  // ha üres, automatikusan számítódik a tételekből
  ajanlatLeiras: string
}

export interface WizardFile {
  file?: File
  url?: string
  public_id?: string
  tipus: 'video' | 'kep'
  name: string
  size: number
  uploading?: boolean
  error?: string
}

export interface ChecklistResult {
  templateId?: string
  templateNev?: string
  tetelek: ChecklistTetel[]
}

export interface ChecklistTetel {
  id: string
  szoveg: string
  allapot: 'ok' | 'hiba' | 'na' | null
  megjegyzes?: string
  kotolezo?: boolean
}
