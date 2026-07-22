// Tiszta segédfüggvények az ügyfél tételenkénti ajánlat-választásához
// (DOM-mentes, unit-tesztelhető). A publikus oldal és a POST API is ezt használja.

export interface AjanlatTetel {
  megnevezes: string
  mennyiseg: number
  egyseg: string
  nettoAr: number
  afaKulcs: number
}

/** Egy tétel nettó sorösszege. */
export function tetelNetto(t: Pick<AjanlatTetel, 'nettoAr' | 'mennyiseg'>): number {
  return t.nettoAr * t.mennyiseg
}

/**
 * Nyers index-lista validálása/normalizálása: csak a [0, total) tartományba eső
 * egész indexek maradnak, duplikátumok kiszűrve, növekvő sorrendben.
 * Bármi más (nem tömb, lebegőpontos, tartományon kívüli) eldobva.
 */
export function normalizeIndices(raw: unknown, total: number): number[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<number>()
  for (const v of raw) {
    if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < total) seen.add(v)
  }
  return [...seen].sort((a, b) => a - b)
}

/**
 * A kiválasztott tételek nettó/bruttó összege. A bruttó kerekítés MEGEGYEZIK
 * az ajánlat létrehozásakori számítással (Math.round(netto*(1+afa/100))),
 * hogy a részösszegek konzisztensek legyenek a teljes ajánlattal.
 */
export function computeSelectedTotals(
  tetelek: AjanlatTetel[],
  selected: number[],
  afaKulcs: number,
): { netto: number; brutto: number } {
  const netto = selected.reduce((sum, i) => {
    const t = tetelek[i]
    return t ? sum + tetelNetto(t) : sum
  }, 0)
  const brutto = Math.round(netto * (1 + afaKulcs / 100))
  return { netto, brutto }
}

/**
 * Elfogadási státusz a kiválasztott darabszám alapján (csak az "accept" ágon,
 * ahol legalább 1 tétel ki van választva). Minden tétel → ELFOGADVA, részhalmaz → RESZBEN_ELFOGADVA.
 */
export function selectionStatus(selectedCount: number, total: number): 'ELFOGADVA' | 'RESZBEN_ELFOGADVA' {
  return selectedCount >= total ? 'ELFOGADVA' : 'RESZBEN_ELFOGADVA'
}
