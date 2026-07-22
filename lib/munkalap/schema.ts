import { z } from 'zod'

export type VehicleFieldId = 'rendszam' | 'marka_tipus' | 'evjarat' | 'km_ora' | 'alvaz' | 'uzemanyag' | 'szin'
export type WorkColId = 'idx' | 'megnevezes' | 'mennyiseg' | 'egysegar' | 'afa' | 'osszeg'
export type SectionId = 'jarmu' | 'munkak' | 'checklist' | 'osszesites' | 'alairas'

export const VEHICLE_FIELD_LABELS: Record<VehicleFieldId, string> = {
  rendszam: 'Rendszám', marka_tipus: 'Gyártmány / Típus', evjarat: 'Évjárat',
  km_ora: 'Km óra', alvaz: 'Alvázszám', uzemanyag: 'Üzemanyag', szin: 'Szín',
}
export const WORK_COL_LABELS: Record<WorkColId, string> = {
  idx: '#', megnevezes: 'Megnevezés', mennyiseg: 'Mennyiség',
  egysegar: 'Egységár', afa: 'ÁFA', osszeg: 'Összeg',
}
export const SECTION_LABELS: Record<SectionId, string> = {
  jarmu: 'Gépjármű adatai', munkak: 'Elvégzett munkák / Felhasznált anyagok',
  checklist: 'Kötelező ellenőrzési lista', osszesites: 'Összesítő', alairas: 'Aláírás',
}

export type SectionConfig =
  | { id: 'jarmu'; enabled: boolean; mezok: VehicleFieldId[] }
  | { id: 'munkak'; enabled: boolean; oszlopok: WorkColId[] }
  | { id: 'checklist'; enabled: boolean }
  | { id: 'osszesites'; enabled: boolean; mutatAfa: boolean }
  | { id: 'alairas'; enabled: boolean }

export interface MunkalapLayout {
  version: 1
  style: { accentSzin: string; surusege: 'laza' | 'normal' | 'tomor' }
  header: { cegnevPozicio: 'bal' | 'kozep'; mutatCim: boolean; mutatAdoszam: boolean; mutatSzamlaszam: boolean; mutatWeb: boolean }
  sections: SectionConfig[]
  texts: { gdpr: string; jotallas: string; lablec: string; ugyfelAlairasCimke: string; szervizAlairasCimke: string }
}

export const KLASSZIKUS_DEFAULT_TEXTS: MunkalapLayout['texts'] = {
  gdpr: 'Alulírott tudomásul veszem, hogy a {szerviz} az általam megadott személyes adataimat (név, telefonszám, e-mail cím, gépjármű adatok) az elvégzett javítási munkák dokumentálása és az ezzel kapcsolatos kapcsolattartás céljából kezeli, a GDPR (EU) 2016/679 rendelet rendelkezéseivel összhangban. Az adatkezelés időtartama a jogszabályi megőrzési kötelezettség lejártáig tart. Az adatokhoz harmadik fél nem fér hozzá. Jogosult vagyok az adataim megismerésére, helyesbítésére, törlésére, és tiltakozásra.',
  jotallas: '',
  lablec: '',
  ugyfelAlairasCimke: 'Ügyfél átvette',
  szervizAlairasCimke: 'Javítást elvégezte',
}

const DEFAULT_SECTIONS: SectionConfig[] = [
  { id: 'jarmu', enabled: true, mezok: ['rendszam', 'marka_tipus', 'evjarat', 'km_ora', 'alvaz'] },
  { id: 'munkak', enabled: true, oszlopok: ['idx', 'megnevezes', 'mennyiseg', 'egysegar', 'osszeg'] },
  { id: 'checklist', enabled: true },
  { id: 'osszesites', enabled: true, mutatAfa: true },
  { id: 'alairas', enabled: true },
]

const sectionSchema = z.discriminatedUnion('id', [
  z.object({ id: z.literal('jarmu'), enabled: z.boolean(),
    mezok: z.array(z.enum(['rendszam', 'marka_tipus', 'evjarat', 'km_ora', 'alvaz', 'uzemanyag', 'szin'])) }),
  z.object({ id: z.literal('munkak'), enabled: z.boolean(),
    oszlopok: z.array(z.enum(['idx', 'megnevezes', 'mennyiseg', 'egysegar', 'afa', 'osszeg'])) }),
  z.object({ id: z.literal('checklist'), enabled: z.boolean() }),
  z.object({ id: z.literal('osszesites'), enabled: z.boolean(), mutatAfa: z.boolean() }),
  z.object({ id: z.literal('alairas'), enabled: z.boolean() }),
])

const layoutSchema = z.object({
  version: z.literal(1).default(1),
  style: z.object({
    // Szigorú hex-szín validáció: megakadályozza a CSS/`<style>` breakout XSS-t,
    // mert az accentSzin nyersen a renderelt CSS-be (és a kiszolgált print-HTML-be) kerül.
    accentSzin: z.string().regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/).catch('#111111').default('#111111'),
    surusege: z.enum(['laza', 'normal', 'tomor']).catch('normal').default('normal'),
  }).default({ accentSzin: '#111111', surusege: 'normal' }),
  header: z.object({
    cegnevPozicio: z.enum(['bal', 'kozep']).catch('bal').default('bal'),
    mutatCim: z.boolean().default(true),
    mutatAdoszam: z.boolean().default(true),
    mutatSzamlaszam: z.boolean().default(true),
    mutatWeb: z.boolean().default(true),
  }).default({ cegnevPozicio: 'bal', mutatCim: true, mutatAdoszam: true, mutatSzamlaszam: true, mutatWeb: true }),
  sections: z.array(sectionSchema).default(DEFAULT_SECTIONS),
  texts: z.object({
    gdpr: z.string().default(KLASSZIKUS_DEFAULT_TEXTS.gdpr),
    jotallas: z.string().default(''),
    lablec: z.string().default(''),
    ugyfelAlairasCimke: z.string().default(KLASSZIKUS_DEFAULT_TEXTS.ugyfelAlairasCimke),
    szervizAlairasCimke: z.string().default(KLASSZIKUS_DEFAULT_TEXTS.szervizAlairasCimke),
  }).default(KLASSZIKUS_DEFAULT_TEXTS),
})

/** Bármilyen bemenetből (string vagy objektum) valid MunkalapLayout; hiba esetén klasszikus default. */
export function parseLayout(input: unknown): MunkalapLayout {
  let raw: unknown = input
  if (typeof input === 'string') {
    try { raw = JSON.parse(input) } catch { raw = {} }
  }
  const parsed = layoutSchema.safeParse(raw ?? {})
  if (parsed.success) {
    const l = parsed.data as MunkalapLayout
    if (!l.sections.length) l.sections = DEFAULT_SECTIONS
    return l
  }
  return layoutSchema.parse({})
}

export { DEFAULT_SECTIONS }
