import { z } from 'zod'

// Egységes erős jelszó policy: min 12 karakter + kis/nagybetű + szám + speciális.
// Korábban: register min 6 (gyenge); accept-invite min 8; reset/change min 12 — inkonzisztens.
// Az auth/reset-password (és /api/auth/password) szigorúbb policy-t használ — most ehhez igazítjuk.
export const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]+$/
export const STRONG_PASSWORD_MIN_LEN = 12
export const STRONG_PASSWORD_MESSAGE = 'Szükséges: min 12 karakter, kisbetű, nagybetű, szám, speciális karakter (@$!%*?&)'

export const StrongPassword = z
  .string()
  .min(STRONG_PASSWORD_MIN_LEN, STRONG_PASSWORD_MESSAGE)
  .regex(STRONG_PASSWORD_REGEX, STRONG_PASSWORD_MESSAGE)

export const UserRegistrationSchema = z.object({
  email: z.string().email('Érvénytelen email formátum').toLowerCase(),
  password: StrongPassword,
  name: z.string().min(2, 'Minimum 2 karakter').optional(),
  company: z.string().optional(),
  phone: z.string().optional(),
  deviceFingerprint: z.string().length(64).optional(),
  mfaOptIn: z.boolean().optional(),
})

export const LoginSchema = z.object({
  email: z.string().email('Érvénytelen email formátum').toLowerCase(),
  password: z.string().min(1, 'Jelszó megadása kötelező'),
  // MFA 2. lépés: a beküldött kód + a választott módszer.
  // backup kód formátuma XXXX-XXXX → max 16 (kötőjellel/szóközzel is beférjen).
  mfaCode: z.string().max(16).optional(),
  mfaMethod: z.enum(['totp', 'sms', 'backup']).optional(),
  // Legacy kompatibilitás: a régi kliens `totpCode`-ot küld (TOTP-only).
  totpCode: z.string().max(8).optional(),
})

export const FELVETEL_KATEGORIAK = ['kulso', 'belso', 'motor', 'alvaz', 'egyeb'] as const
export type FelvetelKategoria = typeof FELVETEL_KATEGORIAK[number]
export const FELVETEL_KATEGORIA_LABEL: Record<FelvetelKategoria, string> = {
  kulso: 'Külső',
  belso: 'Belső',
  motor: 'Motor',
  alvaz: 'Alváz',
  egyeb: 'Egyéb',
}

export const FelvetelSchema = z.object({
  rendszam: z.string().min(1, 'Rendszám kötelező').transform(v => v.toUpperCase()),
  alvazsszam: z.string().optional(),
  ugyfelNev: z.string().optional(),
  ugyfelEmail: z.string().email().optional().or(z.literal('')),
  keszito: z.string().optional(),
  kesziteTelefon: z.string().optional(),
  megjegyzes: z.string().optional(),
  kategoria: z.enum(FELVETEL_KATEGORIAK).optional(),
  autoId: z.string().uuid().optional().or(z.literal('')),
})

export const FelvetelUpdateSchema = z.object({
  rendszam: z.string().min(1).transform(v => v.toUpperCase()).optional(),
  alvazsszam: z.string().optional(),
  ugyfelNev: z.string().optional(),
  ugyfelEmail: z.string().email().optional().or(z.literal('')),
  ugyfelTelefon: z.string().optional(),
  keszito: z.string().optional(),
  kesziteTelefon: z.string().optional(),
  megjegyzes: z.string().optional(),
  belsoMegjegyzes: z.string().optional(),
  kategoria: z.enum(FELVETEL_KATEGORIAK).optional().nullable(),
  seruelesek: z.string().optional(),
  statusz: z.enum(['uj', 'beerkezett', 'diagnosztika', 'alkatreszre_var', 'javitas', 'teszt', 'atveheto', 'elemzett', 'kikulve', 'elfogadva', 'elutasitva', 'szamlazott']).optional(),
  ugyfelValasz: z.string().optional(),
  ertekeles: z.string().optional(),
  // null = ajánlat szándékos törlése (a kliens explicit nullt küld, ha nincs aktív ajánlat)
  ajanlat: z.string().nullable().optional(),
  isMajorWork: z.boolean().optional(),
})

export const AutoSchema = z.object({
  rendszam: z.string().min(1, 'Rendszám kötelező').transform(v => v.toUpperCase()),
  marka: z.string().min(1, 'Márka kötelező'),
  tipus: z.string().min(1, 'Típus kötelező'),
  evjarat: z.number().int().min(1900).max(2030).optional(),
  muszakiLejarat: z.string().optional().or(z.literal('')),
  alvazsszam: z.string().optional(),
  motorkod: z.string().optional(),
  kmOra: z.number().int().min(0).optional(),
  ugyfelNev: z.string().optional(),
  ugyfelEmail: z.string().email().optional().or(z.literal('')),
  ugyfelTelefon: z.string().optional(),
  megjegyzes: z.string().optional(),
})

export const CheckoutSchema = z.object({
  plan: z.enum(['VIDEOCHECK', 'PROFESSIONAL', 'PREMIUM']),
  interval: z.enum(['monthly', 'semiannual', 'annual']).optional().default('monthly'),
})

// A change-plan a CheckoutSchema-nál bővebb csomaghalmazon (bármely PLANS kulcs)
// dolgozhat, ezért itt csak a formátumot ellenőrizzük — a PLANS[planId] lookup a
// route-ban dobja el az ismeretlen csomagot.
export const ChangePlanSchema = z.object({
  plan: z.string().min(1, 'Csomag megadása kötelező'),
  interval: z.enum(['monthly', 'semiannual', 'annual']).optional().default('monthly'),
})

export const AddonPurchaseSchema = z.object({
  type: z.string().min(1, 'Add-on típus megadása kötelező'),
  method: z.enum(['simplepay', 'card']).optional().default('card'),
})

// Enterprise "Kapcsolatfelvétel" űrlap — publikus lead capture a pricing oldalról.
export const SalesContactSchema = z.object({
  name: z.string().min(2, 'Név megadása kötelező').max(120),
  email: z.string().email('Érvénytelen email formátum').toLowerCase(),
  phone: z.string().max(40).optional().or(z.literal('')),
  company: z.string().max(160).optional().or(z.literal('')),
  message: z.string().max(2000).optional().or(z.literal('')),
})

export const AddonSchema = z.object({
  type: z.enum([
    'sms', 'storage_100', 'ai_pro', 'white_label',
    'users_1', 'users_2', 'users_3', 'users_4', 'users_5',
    'videos_500', 'location_1', 'priority_support',
  ]),
})

export const AppointmentSchema = z.object({
  ugyfelNev: z.string().min(1, 'Név kötelező'),
  ugyfelEmail: z.string().email().optional().or(z.literal('')),
  ugyfelTelefon: z.string().optional(),
  rendszam: z.string().optional(),
  datum: z.string().datetime(),
  idotartamPerc: z.number().int().min(15).max(480).optional(),
  megjegyzes: z.string().optional(),
  liftId: z.string().uuid().optional().nullable(),
  serviceTypeId: z.string().uuid().optional().nullable(),
  autoId: z.string().uuid().optional().nullable(),
})

export const ServiceTypeSchema = z.object({
  nev: z.string().min(1, 'Név kötelező'),
  idotartamPerc: z.number().int().min(15).max(480),
  szin: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().or(z.literal('')),
  aktiv: z.boolean().optional(),
  sorrend: z.number().int().optional(),
})

export const ServiceTypeUpdateSchema = ServiceTypeSchema.partial()

export const AppointmentUpdateSchema = z.object({
  ugyfelNev: z.string().min(1).optional(),
  ugyfelEmail: z.string().email().optional().or(z.literal('')),
  ugyfelTelefon: z.string().optional(),
  rendszam: z.string().optional(),
  datum: z.string().datetime().optional(),
  idotartamPerc: z.number().int().min(15).max(480).optional(),
  statusz: z.enum(['foglalt', 'elvegzett', 'lemondott', 'meg_nem_jelent']).optional(),
  megjegyzes: z.string().optional(),
  liftId: z.string().uuid().optional().nullable(),
  serviceTypeId: z.string().uuid().optional().nullable(),
  autoId: z.string().uuid().optional().nullable(),
  felvetelId: z.string().uuid().optional().nullable(),
})

export const LiftSchema = z.object({
  nev: z.string().min(1, 'Név kötelező'),
  aktiv: z.boolean().optional(),
  sorrend: z.number().int().optional(),
})

export const WorkingHoursSchema = z.array(z.object({
  nap: z.number().int().min(0).max(6),
  kezdes: z.string().regex(/^\d{2}:\d{2}$/),
  vege: z.string().regex(/^\d{2}:\d{2}$/),
  aktiv: z.boolean(),
  slotPerc: z.number().int().min(15).max(480),
}))

// ── Checklist sablonok (VID-P7) ──
export const ChecklistItemSchema = z.object({
  id: z.string().min(1),
  szoveg: z.string().min(1, 'A tétel szövege kötelező').max(300),
  kotelezo: z.boolean().optional().default(false),
})

export const ChecklistTemplateSchema = z.object({
  nev: z.string().min(1, 'A sablon neve kötelező').max(120),
  leiras: z.string().max(500).optional().or(z.literal('')),
  tetelek: z.array(ChecklistItemSchema).max(100).default([]),
  aktiv: z.boolean().optional().default(true),
  sorrend: z.number().int().min(0).optional().default(0),
})

// Kitöltött checklist a felvételen
export const ChecklistResultSchema = z.object({
  templateId: z.string().optional(),
  templateNev: z.string().max(120).optional(),
  tetelek: z.array(z.object({
    id: z.string(),
    szoveg: z.string().max(300),
    allapot: z.enum(['ok', 'hiba', 'na']),
    megjegyzes: z.string().max(500).optional(),
  })).max(100),
})
