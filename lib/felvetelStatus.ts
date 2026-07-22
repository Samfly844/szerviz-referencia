// Központi Felvetel státusz-definíciók — egyetlen forrás a teljes munkalap-workflow-hoz.
// Korábban a státuszok 4-5 helyen (API enum, VideoCheckList, dashboard badge map) duplikálva
// voltak; minden új fázis hozzáadása több fájlt érintett. Innentől CSAK ezt kell bővíteni.
//
// A régi (legacy) státuszok megmaradnak a visszafelé kompatibilitásért:
//   uj | elemzett | kikulve | elfogadva | elutasitva
// Az új műhely-workflow fázisok beékelődnek a természetes sorrendbe.

export type FelvetelStatus =
  | 'uj'
  | 'beerkezett'
  | 'diagnosztika'
  | 'alkatreszre_var'
  | 'javitas'
  | 'teszt'
  | 'atveheto'
  | 'elemzett'
  | 'kikulve'
  | 'elfogadva'
  | 'elutasitva'
  | 'szamlazott'

export interface StatusDef {
  key: FelvetelStatus
  label: string
  // Tailwind/CSS badge osztály (globals.css)
  badgeClass: string
  // Kanban oszlop accent szín (CSS változó vagy hex)
  color: string
  // Lucide ikon név (app/_components/Icon)
  icon: string
  // Megjelenjen-e a Kanban tábla saját oszlopaként
  kanbanColumn: boolean
  // Rövid leírás a műhelynek (tooltip / üres oszlop hint)
  hint: string
}

// A megjelenítési + workflow sorrend. A Kanban balról jobbra ezt követi.
export const STATUS_ORDER: FelvetelStatus[] = [
  'uj',
  'beerkezett',
  'diagnosztika',
  'alkatreszre_var',
  'javitas',
  'teszt',
  'atveheto',
  'kikulve',
  'elfogadva',
  'elutasitva',
  'szamlazott',
]

// Az egyszerűsített munkafolyamat 5 aktív státusza
export const SIMPLIFIED_STATUSES: FelvetelStatus[] = [
  'beerkezett',
  'alkatreszre_var',
  'javitas',
  'atveheto',
  'szamlazott',
]

export const STATUS_DEFS: Record<FelvetelStatus, StatusDef> = {
  // ─── Aktív munkafolyamat (5 egyszerűsített státusz) ───
  beerkezett: {
    key: 'beerkezett', label: 'Beérkezett', badgeClass: 'badge-beerkezett', color: '#6366f1',
    icon: 'car', kanbanColumn: true, hint: 'Az autó megérkezett a műhelybe',
  },
  alkatreszre_var: {
    key: 'alkatreszre_var', label: 'Alkatrészre vár', badgeClass: 'badge-alkatreszre_var', color: '#f59e0b',
    icon: 'briefcase', kanbanColumn: true, hint: 'Alkatrész megrendelve / beszállításra vár',
  },
  javitas: {
    key: 'javitas', label: 'Javítás alatt', badgeClass: 'badge-javitas', color: '#8b5cf6',
    icon: 'wrench', kanbanColumn: true, hint: 'Aktív szerelés folyik',
  },
  atveheto: {
    key: 'atveheto', label: 'Kész / Átadható', badgeClass: 'badge-atveheto', color: '#22c55e',
    icon: 'check-circle', kanbanColumn: true, hint: 'Javítás kész, ügyfél értesítve',
  },
  szamlazott: {
    key: 'szamlazott', label: 'Számlázott', badgeClass: 'badge-szamlazott', color: '#10b981',
    icon: 'receipt', kanbanColumn: true, hint: 'Számla kiállítva, lezárva',
  },
  // ─── Legacy státuszok (visszafelé kompatibilitás, nem jelennek meg a kanbanban) ───
  uj: {
    key: 'uj', label: 'Új', badgeClass: 'badge-uj', color: '#3b82f6',
    icon: 'clipboard', kanbanColumn: false, hint: 'Frissen rögzített',
  },
  diagnosztika: {
    key: 'diagnosztika', label: 'Diagnosztika', badgeClass: 'badge-diagnosztika', color: '#06b6d4',
    icon: 'eye', kanbanColumn: false, hint: 'Hibakeresés folyamatban',
  },
  teszt: {
    key: 'teszt', label: 'Tesztkör', badgeClass: 'badge-teszt', color: '#14b8a6',
    icon: 'play', kanbanColumn: false, hint: 'Próbaút',
  },
  elemzett: {
    key: 'elemzett', label: 'Elemzett', badgeClass: 'badge-elemzett', color: '#a78bfa',
    icon: 'clipboard', kanbanColumn: false, hint: 'Kiértékelve',
  },
  kikulve: {
    key: 'kikulve', label: 'Kiküldve', badgeClass: 'badge-kikulve', color: '#a78bfa',
    icon: 'mail', kanbanColumn: false, hint: 'Ajánlat kiküldve',
  },
  elfogadva: {
    key: 'elfogadva', label: 'Elfogadva', badgeClass: 'badge-elfogadva', color: '#22c55e',
    icon: 'check', kanbanColumn: false, hint: 'Ügyfél elfogadta',
  },
  elutasitva: {
    key: 'elutasitva', label: 'Elutasítva', badgeClass: 'badge-elutasitva', color: '#ef4444',
    icon: 'x', kanbanColumn: false, hint: 'Ügyfél elutasította',
  },
}

export const ALL_STATUSES = Object.keys(STATUS_DEFS) as FelvetelStatus[]

// A Kanban tábla oszlopai (sorrendben)
export const KANBAN_COLUMNS: StatusDef[] = STATUS_ORDER
  .map((s) => STATUS_DEFS[s])
  .filter((d) => d.kanbanColumn)

export function statusLabel(s: string): string {
  return STATUS_DEFS[s as FelvetelStatus]?.label ?? s
}

export function statusBadgeClass(s: string): string {
  return STATUS_DEFS[s as FelvetelStatus]?.badgeClass ?? 'badge-uj'
}

export function statusColor(s: string): string {
  return STATUS_DEFS[s as FelvetelStatus]?.color ?? '#3b82f6'
}

export function isValidStatus(s: string): s is FelvetelStatus {
  return s in STATUS_DEFS
}

// ─── Ugyfel-portal pizza-tracker (Enterprise) ───────────────────────────────
// A publikus portal a reszletes muhely-workflow-t 4 fo allomasra vetiti.

export const TRACKER_STEPS = ['Beérkezett', 'Diagnosztika', 'Javítás', 'Átvehető'] as const

export interface TrackerState {
  // Aktiv fo allomas (1-alapu index a TRACKER_STEPS-ben)
  step: 1 | 2 | 3 | 4
  // szamlazott: a javitas lezarult, minden allomas kesz
  done: boolean
  // elutasitva: tracker helyett elutasitva-jelzest mutatunk
  rejected: boolean
}

// Az ajanlat-eletciklus statusai (elemzett, kikulve, elfogadva) az 1. allomason
// maradnak — a portalon ott az ajanlat-CTA a hangsulyos elem, nem a tracker.
const TRACKER_STEP_FOR_STATUS: Record<FelvetelStatus, 1 | 2 | 3 | 4> = {
  uj: 1, beerkezett: 1, elemzett: 1, kikulve: 1, elfogadva: 1,
  diagnosztika: 2, alkatreszre_var: 2,
  javitas: 3, teszt: 3,
  atveheto: 4, szamlazott: 4,
  elutasitva: 1,
}

export function trackerStateFor(statusz: string): TrackerState {
  if (statusz === 'elutasitva') return { step: 1, done: false, rejected: true }
  if (statusz === 'szamlazott') return { step: 4, done: true, rejected: false }
  const step = TRACKER_STEP_FOR_STATUS[statusz as FelvetelStatus] ?? 1
  return { step, done: false, rejected: false }
}

// Lezart felvetel: mar nem "aktiv javitas" — a portal kiemelt kartyaja nem mutatja.
export const CLOSED_STATUSES: readonly FelvetelStatus[] = ['szamlazott', 'elutasitva']

export function isClosedStatus(s: string): boolean {
  return (CLOSED_STATUSES as readonly string[]).includes(s)
}

// A portál kiemelt kártyájának felvétele: a legfrissebb, még le nem zárt.
// A bemenet createdAt szerint csökkenően rendezett (a portál-query így kéri le).
export function pickActiveFelvetel<T extends { statusz: string }>(felvetelek: T[]): T | null {
  return felvetelek.find((f) => !isClosedStatus(f.statusz)) ?? null
}

// ─── Statusz-valtas ertesites (Enterprise) ─────────────────────────────────
// Kulcsallomasok, amelyek beleptekor ugyfel-ertesites (email+SMS) megy.
// JELENLEG csak az 'atveheto' megerositett — bovitese kulon dontes (lasd brief 2/14. szakasz).
export const NOTIFIABLE_STATUSES: readonly FelvetelStatus[] = ['atveheto']

export function isNotifiableStatusTransition(from: string, to: string): boolean {
  if (from === to) return false
  return (NOTIFIABLE_STATUSES as readonly string[]).includes(to)
}
