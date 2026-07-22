import { randomBytes, scryptSync, timingSafeEqual } from 'crypto';

const SALT_BYTES = 16;
const KEY_BYTES = 64;

export function hashPassword(plain: string): string {
  const salt = randomBytes(SALT_BYTES);
  const key = scryptSync(plain, salt, KEY_BYTES);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

export function verifyPassword(plain: string, stored: string): boolean {
  const [saltHex, keyHex] = stored.split(':');
  if (!saltHex || !keyHex) return false;
  const salt = Buffer.from(saltHex, 'hex');
  const expected = Buffer.from(keyHex, 'hex');
  const derived = scryptSync(plain, salt, KEY_BYTES);
  return expected.length === derived.length && timingSafeEqual(expected, derived);
}

// Egy fix dummy hash, amit a `verifyPasswordSafe` ellen használunk, ha a user nem létezik.
// A scryptSync költsége így mindig lefut, megakadályozva a timing-oracle alapú email enumerációt.
const DUMMY_HASH = hashPassword('__dummy_password_for_timing_safety__');

// Konstans-időben végrehajtott jelszó-ellenőrzés. Ha a `stored` null (nincs ilyen user),
// akkor a `DUMMY_HASH` ellen fut le a scrypt — a válaszidő emiatt azonos a két ágon.
export function verifyPasswordSafe(plain: string, stored: string | null | undefined): boolean {
  const target = stored ?? DUMMY_HASH;
  const ok = verifyPassword(plain, target);
  return stored ? ok : false;
}
