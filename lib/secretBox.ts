// Szimmetrikus titkosítás nyugalomban tárolt titkokhoz (pl. TOTP secret, szamlazzApiKey).
// AES-256-GCM, véletlen IV, auth-tag. Elsődleges kulcs a TOTP_ENC_KEY env-ből (base64,
// 32 bájt); a JWT_SECRET-ből derivált (sha256) kulcs LEGACY fallback a visszafejtésnél,
// hogy a kulcsváltás (TOTP_ENC_KEY bevezetése) leállás és kizárás nélkül történhessen:
// a régi ciphertextek olvashatók maradnak, és lazy-rotációval (needsRotation) írhatók át.

import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto'

// Prioritási sorrendben: [0] = elsődleges (ezzel titkosítunk), a többi csak visszafejtéshez.
function getKeys(): Buffer[] {
  const keys: Buffer[] = []
  const raw = process.env.TOTP_ENC_KEY
  if (raw) {
    const buf = Buffer.from(raw, 'base64')
    if (buf.length === 32) keys.push(buf)
  }
  const secret = process.env.JWT_SECRET
  if (secret) keys.push(createHash('sha256').update(secret).digest())
  if (keys.length === 0) throw new Error('TOTP_ENC_KEY vagy JWT_SECRET szükséges a titkosításhoz')
  return keys
}

function decryptWithKey(stored: string, key: Buffer): string | null {
  try {
    const [ivB64, tagB64, ctB64] = stored.split('.')
    if (!ivB64 || !tagB64 || !ctB64) return null
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'))
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'))
    const pt = Buffer.concat([decipher.update(Buffer.from(ctB64, 'base64')), decipher.final()])
    return pt.toString('utf8')
  } catch {
    return null
  }
}

// Formátum: base64(iv).base64(tag).base64(ciphertext)
export function encryptSecret(plain: string): string {
  const key = getKeys()[0]
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${iv.toString('base64')}.${tag.toString('base64')}.${ct.toString('base64')}`
}

export function decryptSecret(stored: string | null | undefined): string | null {
  if (!stored) return null
  for (const key of getKeys()) {
    const plain = decryptWithKey(stored, key)
    if (plain !== null) return plain
  }
  return null
}

// True, ha a tárolt érték NEM az elsődleges kulccsal van titkosítva — vagyis legacy
// kulcsú ciphertext vagy legacy plaintext. A hívó dolga sikeres visszafejtés után
// encryptSecret()-tel újraírni (lazy rotáció).
export function needsRotation(stored: string | null | undefined): boolean {
  if (!stored) return false
  return decryptWithKey(stored, getKeys()[0]) === null
}

// Migrációs kompatibilitás: a korábban plaintextként mentett titkok (pl. szamlazzApiKey)
// visszaolvasása. Ha a tárolt érték nem érvényes ciphertext, magát az értéket adja vissza
// (legacy plaintext) — a következő mentés már titkosítva írja felül.
export function decryptSecretOrLegacy(stored: string | null | undefined): string | null {
  if (!stored) return null
  return decryptSecret(stored) ?? stored
}
