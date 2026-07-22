// Központi upload-konstansok: MIME allowlist, méret-limit, ext map.
// Korábban 4+ helyen volt duplikálva (upload-url, mobile/upload, mobile/upload-stream,
// felvetelek, felvetelek/new). Egy forrás → konzisztens MIME/limit-szabályok mindenhol.

export const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif',
  'video/mp4', 'video/quicktime', 'video/x-msvideo', 'video/webm', 'video/x-matroska',
])

export const ALLOWED_EXTENSIONS = new Set([
  'mp4', 'mov', 'avi', 'webm', 'mkv',
  'jpg', 'jpeg', 'png', 'webp', 'gif',
])

export const VIDEO_EXTENSIONS = new Set(['mp4', 'mov', 'avi', 'webm', 'mkv'])
export const VIDEO_MIME_TYPES = new Set([
  'video/mp4', 'video/quicktime', 'video/x-msvideo', 'video/webm', 'video/x-matroska',
])

export const MAX_UPLOAD_BYTES = 500 * 1024 * 1024 // 500 MB
export const MAX_UPLOAD_MB = 500

export type FelvetelTipus = 'video' | 'kep'

export function normalizeContentType(raw: string | null | undefined): string {
  return (raw ?? '').split(';')[0].trim().toLowerCase()
}

export function isAllowedMime(raw: string | null | undefined): boolean {
  return ALLOWED_MIME_TYPES.has(normalizeContentType(raw))
}

export function isAllowedExt(ext: string): boolean {
  return ALLOWED_EXTENSIONS.has(ext.toLowerCase())
}

// "image/jpeg" → "jpeg", "video/x-matroska" → "xmatroska" (csak az alfanumerikus rész, max 10 char).
export function mimeToExt(mime: string): string {
  const sub = mime.split('/')[1]?.split(';')[0] ?? 'bin'
  return sub.replace(/[^a-z0-9]/gi, '').slice(0, 10)
}

export function extToTipus(ext: string): FelvetelTipus {
  return VIDEO_EXTENSIONS.has(ext.toLowerCase()) ? 'video' : 'kep'
}

export function mimeToTipus(mime: string): FelvetelTipus {
  return VIDEO_MIME_TYPES.has(normalizeContentType(mime)) ? 'video' : 'kep'
}

// ── Magic-byte (file-signature) ellenőrzés (audit M2) ───────────────────────
// A bejelentett Content-Type/file.type hamisítható (átnevezett fájl). A fájl első
// bájtjaiból megállapítjuk a tényleges kategóriát, és elutasítjuk, ha ellentmond.

export type MediaCategory = 'image' | 'video'

/** A bejelentett MIME nagy kategóriája (image/video). */
export function mimeCategory(mime: string): MediaCategory | null {
  const m = normalizeContentType(mime)
  if (m.startsWith('image/')) return 'image'
  if (m.startsWith('video/')) return 'video'
  return null
}

/** A tényleges kategória a fájl első bájtjaiból (legalább 16 bájt ajánlott). null = ismeretlen. */
export function sniffMediaCategory(head: Uint8Array): MediaCategory | null {
  const at = (i: number) => head[i]
  const eq = (sig: number[], off = 0) => sig.every((v, i) => head[off + i] === v)

  // Képek
  if (eq([0xff, 0xd8, 0xff])) return 'image'                         // JPEG
  if (eq([0x89, 0x50, 0x4e, 0x47])) return 'image'                  // PNG
  if (eq([0x47, 0x49, 0x46, 0x38])) return 'image'                  // GIF8
  if (eq([0x52, 0x49, 0x46, 0x46]) && eq([0x57, 0x45, 0x42, 0x50], 8)) return 'image' // RIFF…WEBP

  // Videók
  if (at(4) === 0x66 && at(5) === 0x74 && at(6) === 0x79 && at(7) === 0x70) return 'video' // ISO-BMFF 'ftyp' → mp4/mov
  if (eq([0x1a, 0x45, 0xdf, 0xa3])) return 'video'                 // EBML → webm/mkv
  if (eq([0x52, 0x49, 0x46, 0x46]) && eq([0x41, 0x56, 0x49, 0x20], 8)) return 'video' // RIFF…AVI

  return null
}

/**
 * Igaz, ha a fájl tartalma POZITÍVAN ellentmond a bejelentett MIME-nek
 * (pl. .jpg-nek hazudott videó/bináris). Ismeretlen aláírásnál NEM utasítunk el
 * (false), hogy a ritka, de érvényes konténer-variánsok ne törjenek.
 */
export function isMimeSpoofed(declaredMime: string, head: Uint8Array): boolean {
  const declared = mimeCategory(declaredMime)
  const actual = sniffMediaCategory(head)
  return actual !== null && declared !== null && actual !== declared
}
