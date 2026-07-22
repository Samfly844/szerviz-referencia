// Billingo számlázó API adapter (F5)
// Dokumentáció: https://billingo.hu/api-docs/
// Env: BILLINGO_API_KEY (fly secrets set BILLINGO_API_KEY=...)
//
// A számlázó választó (szamlazz.hu vs Billingo) a User.szamlazzApiKey és
// a BILLINGO_API_KEY env alapján dől el, vagy a beállítások oldalon választható.

const BILLINGO_BASE = 'https://api.billingo.hu/v3'

export interface BillingoTetel {
  megnevezes: string
  mennyiseg: number
  egyseg: string
  nettoEgysegAr: number
  afaKulcs: number // 0 | 5 | 18 | 27
}

export interface BillingoSzamlaAdatok {
  apiKey: string
  ugyfelNev: string
  ugyfelCim: string
  ugyfelAdoszam?: string
  ugyfelEmail?: string
  tetelek: BillingoTetel[]
  fizetesiHatarido?: Date
  megjegyzes?: string
}

export interface BillingoResult {
  szamlaszam: string
  brutto: number
  pdfUrl?: string
  billingoId?: number
}

export function isBillingoConfigured(): boolean {
  return !!process.env.BILLINGO_API_KEY
}

// Billingo ÁFA kulcs kód mapping (a Billingo API %->kód konvenciója)
function afaKod(kulcs: number): string {
  const map: Record<number, string> = { 0: '0', 5: '5', 18: '18', 27: '27' }
  return map[kulcs] ?? '27'
}

function headers(apiKey: string) {
  return {
    'X-API-KEY': apiKey,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  }
}

// Ügyfél keresése vagy létrehozása Billingóban (upsert by name+email)
async function ensurePartner(apiKey: string, adatok: BillingoSzamlaAdatok): Promise<number> {
  // Először megpróbáljuk megkeresni email alapján
  if (adatok.ugyfelEmail) {
    const res = await fetch(`${BILLINGO_BASE}/partners?query=${encodeURIComponent(adatok.ugyfelEmail)}`, {
      headers: headers(apiKey),
    })
    if (res.ok) {
      const data = await res.json()
      const hit = data.data?.[0]
      if (hit?.id) return hit.id
    }
  }

  // Ha nem találjuk, létrehozzuk
  const body: Record<string, unknown> = {
    name: adatok.ugyfelNev,
    emails: adatok.ugyfelEmail ? [adatok.ugyfelEmail] : [],
    billing_address: {
      country_code: 'HU',
      city: '',
      address: adatok.ugyfelCim,
    },
  }
  if (adatok.ugyfelAdoszam) body.taxcode = adatok.ugyfelAdoszam

  const res = await fetch(`${BILLINGO_BASE}/partners`, {
    method: 'POST',
    headers: headers(apiKey),
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const err = await res.text()
    throw new Error(`Billingo partner létrehozás sikertelen: ${err}`)
  }
  const partner = await res.json()
  return partner.id
}

export async function createBillingoSzamla(adatok: BillingoSzamlaAdatok): Promise<BillingoResult> {
  const apiKey = adatok.apiKey || process.env.BILLINGO_API_KEY || ''
  if (!apiKey) throw new Error('BILLINGO_API_KEY nincs megadva')

  const partnerId = await ensurePartner(apiKey, adatok)

  const ma = new Date()
  const formatDate = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const hatarido = adatok.fizetesiHatarido
    ? formatDate(adatok.fizetesiHatarido)
    : formatDate(new Date(ma.getTime() + 8 * 24 * 60 * 60 * 1000))

  const items = adatok.tetelek.map((t) => ({
    product_name: t.megnevezes,
    quantity: t.mennyiseg,
    unit: t.egyseg,
    unit_price: t.nettoEgysegAr,
    vat: afaKod(t.afaKulcs),
    comment: '',
  }))

  const invoice = {
    partner_id: partnerId,
    block_id: 0,
    bank_account_id: 0,
    type: 'invoice',
    fulfillment_date: formatDate(ma),
    due_date: hatarido,
    payment_method: 'transfer',
    language: 'hu',
    currency: 'HUF',
    conversion_rate: 1,
    comment: adatok.megjegyzes || '',
    items,
    electronic: true,
    paid: false,
  }

  const res = await fetch(`${BILLINGO_BASE}/documents`, {
    method: 'POST',
    headers: headers(apiKey),
    body: JSON.stringify(invoice),
  })
  if (!res.ok) {
    const err = await res.text()
    throw new Error(`Billingo számla létrehozás sikertelen: ${err}`)
  }
  const doc = await res.json()

  const brutto = adatok.tetelek.reduce(
    (s, t) => s + Math.round(t.nettoEgysegAr * t.mennyiseg * (1 + t.afaKulcs / 100)),
    0,
  )

  return {
    szamlaszam: doc.invoice_number || String(doc.id),
    brutto,
    billingoId: doc.id,
    pdfUrl: doc.pdf_url,
  }
}

// Már kiállított Billingo-számla PDF-jének újra-lekérése a Billingo belső document ID-ja alapján
// (nem a szamlaszam — azt a Szamla.externalId mezőben tároljuk kiállításkor).
export async function getBillingoPdf(billingoId: string, apiKey?: string): Promise<Buffer> {
  const key = apiKey || process.env.BILLINGO_API_KEY || ''
  if (!key) throw new Error('BILLINGO_API_KEY nincs megadva')

  const res = await fetch(`${BILLINGO_BASE}/documents/${billingoId}/download`, {
    headers: headers(key),
  })
  if (!res.ok) {
    const err = await res.text()
    throw new Error(`Billingo PDF letöltés sikertelen: ${err}`)
  }
  return Buffer.from(await res.arrayBuffer())
}
