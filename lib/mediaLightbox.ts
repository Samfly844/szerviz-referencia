// Tiszta segédfüggvények a média-lightboxhoz (DOM-mentes, unit-tesztelhető).

export interface MediaFajl {
  url: string
  tipus: string
  public_id?: string
  // Tartós (snapshot) per-fájl rögzítő — ki töltötte fel ezt a képet/videót.
  uploadedById?: string
  uploadedByName?: string
}

/** Következő index körkörösen. `length >= 1` elvárt (a lightbox csak nyitott állapotban hívja). */
export function nextIndex(current: number, length: number): number {
  return (current + 1) % length
}

/** Előző index körkörösen. */
export function prevIndex(current: number, length: number): number {
  return (current - 1 + length) % length
}

/**
 * A letöltéshez használt R2 objektum-kulcs kinyerése.
 * Elsőbbség: public_id; különben az `.r2.dev/` utáni rész; ha egyik sem, null (fallback a nyers URL-re a hívónál).
 */
export function extractR2Key(fajl: Pick<MediaFajl, 'url' | 'public_id'>): string | null {
  if (fajl.public_id) return fajl.public_id
  if (fajl.url?.includes('.r2.dev/')) return fajl.url.split('.r2.dev/')[1] ?? null
  return null
}
