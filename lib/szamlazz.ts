export interface SzamlazzTetel {
  megnevezes: string
  mennyiseg: number
  egyseg: string
  nettoEgysegAr: number
  afaKulcs: number
}

export interface SzamlazzSzamlaAdatok {
  apiKey: string
  ugyfelNev: string
  ugyfelCim: string
  ugyfelAdoszam?: string
  ugyfelEmail?: string
  tetelek: SzamlazzTetel[]
  fizetesiHatarido?: Date
  megjegyzes?: string
  teljesitesDatum?: Date
}

export interface SzamlazzResult {
  szamlaszam: string
  brutto: number
  pdfUrl?: string
}

function buildXml(adatok: SzamlazzSzamlaAdatok): string {
  const ma = new Date()
  const formatDate = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

  const hatarido = adatok.fizetesiHatarido
    ? formatDate(adatok.fizetesiHatarido)
    : formatDate(new Date(ma.getTime() + 8 * 24 * 60 * 60 * 1000))

  const tetelek = adatok.tetelek.map(t => `
    <tetel>
      <megnevezes>${escXml(t.megnevezes)}</megnevezes>
      <mennyiseg>${t.mennyiseg}</mennyiseg>
      <mennyisegiEgyseg>${escXml(t.egyseg)}</mennyisegiEgyseg>
      <nettoEgysegAr>${t.nettoEgysegAr.toFixed(2)}</nettoEgysegAr>
      <afaKulcs>${t.afaKulcs}</afaKulcs>
    </tetel>`).join('')

  return `<?xml version="1.0" encoding="UTF-8"?>
<xmlszamla xmlns="http://www.szamlazz.hu/xmlszamla" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://www.szamlazz.hu/xmlszamla http://www.szamlazz.hu/szamla/docs/xsds/agent/xmlszamla.xsd">
  <beallitasok>
    <szamlaagentkulcs>${escXml(adatok.apiKey)}</szamlaagentkulcs>
    <eszamla>true</eszamla>
    <szamlaSzam/>
    <valaszVerzio>1</valaszVerzio>
    <aggregator/>
  </beallitasok>
  <fejlec>
    <keltDatum>${formatDate(ma)}</keltDatum>
    <teljesitesDatum>${formatDate(adatok.teljesitesDatum ?? ma)}</teljesitesDatum>
    <fizetesiHataridoDatum>${hatarido}</fizetesiHataridoDatum>
    <fizmod>Átutalás</fizmod>
    <penznem>HUF</penznem>
    <szamlaNyelve>hu</szamlaNyelve>
    <megjegyzes>${escXml(adatok.megjegyzes ?? '')}</megjegyzes>
    <arfolyamBank/>
    <arfolyam>0</arfolyam>
    <rendelesSzam/>
    <dijbekeroSzamlaszam/>
    <elolegSzamla>false</elolegSzamla>
    <vegSzamla>false</vegSzamla>
    <helyesbitoSzamla>false</helyesbitoSzamla>
    <dijbekero>false</dijbekero>
    <szamlakiallitoo/>
    <logoExtra/>
    <kifizetettOsszeg>0</kifizetettOsszeg>
  </fejlec>
  <elado>
    <bank/>
    <bankszamlaszam/>
    <emailReplyto/>
    <emailTargy/>
    <emailSzoveg/>
    <alairoNeve/>
  </elado>
  <vevo>
    <nev>${escXml(adatok.ugyfelNev)}</nev>
    <orszag/>
    <irsz/>
    <telepules/>
    <cim>${escXml(adatok.ugyfelCim)}</cim>
    <email>${escXml(adatok.ugyfelEmail ?? '')}</email>
    <sendEmail>false</sendEmail>
    <adoszam>${escXml(adatok.ugyfelAdoszam ?? '')}</adoszam>
    <csoportosAfa>false</csoportosAfa>
    <postazasiNev/>
    <postazasiIrsz/>
    <postazasiTelepules/>
    <postazasiCim/>
    <azonosito/>
    <telefonszam/>
    <megjegyzes/>
  </vevo>
  <tetelek>${tetelek}
  </tetelek>
</xmlszamla>`
}

function escXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

// Már kiállított számla PDF-jének újra-lekérése számlaszám alapján (Számlázz.hu Agent XML API,
// action-szamla_agent_pdf). A kiállításkor kapott pdfUrl csak az adott válaszban él — ez teszi
// lehetővé, hogy a felhasználó később is le tudja tölteni a NAV-kompatibilis bizonylatát.
// MEGJEGYZÉS: az XML séma a Számlázz.hu Agent dokumentációja alapján készült — élesítés előtt
// egy valódi API kulccsal érdemes egyszer manuálisan visszaellenőrizni.
export async function getSzamlazzPdf(szamlaszam: string, apiKey: string): Promise<Buffer> {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<xmlszamlapdf xmlns="http://www.szamlazz.hu/xmlszamlapdf" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://www.szamlazz.hu/xmlszamlapdf http://www.szamlazz.hu/szamla/docs/xsds/agentpdf/xmlszamlapdf.xsd">
  <szamlaagentkulcs>${escXml(apiKey)}</szamlaagentkulcs>
  <szamlaszam>${escXml(szamlaszam)}</szamlaszam>
  <valaszVerzio>2</valaszVerzio>
</xmlszamlapdf>`

  const formData = new FormData()
  formData.append('action-szamla_agent_pdf', new Blob([xml], { type: 'text/xml' }), 'szamla_agent_pdf.xml')

  const response = await fetch('https://www.szamlazz.hu/szamla/', {
    method: 'POST',
    body: formData,
  })

  if (!response.ok) {
    throw new Error(`Számlázz.hu PDF letöltés HTTP hiba: ${response.status}`)
  }

  const contentType = response.headers.get('content-type') || ''
  if (!contentType.includes('pdf')) {
    const body = await response.text()
    throw new Error(`Számlázz.hu PDF letöltés hiba: ${body.slice(0, 200)}`)
  }

  return Buffer.from(await response.arrayBuffer())
}

export async function kiallitSzamla(adatok: SzamlazzSzamlaAdatok): Promise<SzamlazzResult> {
  const xml = buildXml(adatok)

  const formData = new FormData()
  formData.append('action-xmlagentxmlfile', new Blob([xml], { type: 'text/xml' }), 'szamla.xml')

  const response = await fetch('https://www.szamlazz.hu/szamla/', {
    method: 'POST',
    body: formData,
  })

  if (!response.ok) {
    throw new Error(`Számlázz.hu HTTP hiba: ${response.status}`)
  }

  const szamlaszam = response.headers.get('szlahu-szamlaszam') ?? ''
  const brutto = Number(response.headers.get('szlahu-bruttovegosszeg') ?? '0')
  const pdfBase64 = response.headers.get('szlahu-pdf-base64')

  if (!szamlaszam) {
    const body = await response.text()
    throw new Error(`Számlázz.hu hiba: ${body.slice(0, 200)}`)
  }

  let pdfUrl: string | undefined
  if (pdfBase64) {
    pdfUrl = `data:application/pdf;base64,${pdfBase64}`
  }

  return { szamlaszam, brutto, pdfUrl }
}
