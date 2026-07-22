import prisma from '@/lib/prisma'
import { grossToNet } from '@/lib/grossToNet'

export { grossToNet }

export interface AjanlatPrefillItem {
  megnevezes: string
  mennyiseg: number
  egyseg: string
  nettoAr: number
  afaKulcs: number
}

export interface AjanlatPrefill {
  ugyfelNev: string
  ugyfelEmail: string
  ugyfelTelefon: string
  rendszam: string
  afaKulcs: number
  tetelek: AjanlatPrefillItem[]
}

export interface PrefillFelvetel {
  ugyfelNev: string | null
  ugyfelEmail: string | null
  ugyfelTelefon: string | null
  rendszam: string
  ajanlat: string | null
  alkatreszek: Array<{
    mennyiseg: number
    egysegarar: unknown
    alkatresz: { nev: string; egyseg: string } | null
  }>
}

function parseLegacyAjanlat(raw: string | null): {
  osszeg?: number
  leiras?: string
  afaKulcs?: number
  tetelek?: { leiras: string; mennyiseg?: number; egyseg?: string; nettoAr?: number; osszeg: number }[]
} | null {
  if (!raw) return null
  try {
    const o = JSON.parse(raw)
    return o && typeof o === 'object' ? o : null
  } catch {
    return null
  }
}

export function felvetelToInitialData(f: PrefillFelvetel): AjanlatPrefill {
  const base = {
    ugyfelNev: f.ugyfelNev ?? '',
    ugyfelEmail: f.ugyfelEmail ?? '',
    ugyfelTelefon: f.ugyfelTelefon ?? '',
    rendszam: f.rendszam ?? '',
    afaKulcs: 27,
  }

  // A gyors ajánlat doboz (VideoCheck-oldal) tétel-bontása (alkatrész+munkadíj sorok) a
  // legpontosabb forrás, ha létezik — ezt vesszük előre, mielőtt az alkatrészek relációra
  // vagy a régi, tétel nélküli flat összegre esnénk vissza.
  const legacy = parseLegacyAjanlat(f.ajanlat)
  if (legacy?.tetelek && legacy.tetelek.length > 0) {
    const afaKulcs = legacy.afaKulcs ?? 27
    const tetelek: AjanlatPrefillItem[] = legacy.tetelek.map(t => ({
      megnevezes: t.leiras,
      mennyiseg: t.mennyiseg ?? 1,
      egyseg: t.egyseg ?? 'db',
      nettoAr: t.nettoAr ?? grossToNet(t.osszeg, afaKulcs),
      afaKulcs,
    }))
    return { ...base, afaKulcs, tetelek }
  }

  if (f.alkatreszek && f.alkatreszek.length > 0) {
    const tetelek: AjanlatPrefillItem[] = f.alkatreszek.map(a => ({
      megnevezes: a.alkatresz?.nev ?? '',
      mennyiseg: Number(a.mennyiseg) || 1,
      egyseg: a.alkatresz?.egyseg ?? 'db',
      nettoAr: grossToNet(Number(a.egysegarar)),
      afaKulcs: 27,
    }))
    return { ...base, tetelek }
  }

  if (legacy && Number(legacy.osszeg) > 0) {
    return {
      ...base,
      tetelek: [{
        megnevezes: legacy.leiras?.trim() || 'Árajánlat',
        mennyiseg: 1,
        egyseg: 'db',
        nettoAr: grossToNet(Number(legacy.osszeg)),
        afaKulcs: 27,
      }],
    }
  }

  return { ...base, tetelek: [] }
}

export async function getAjanlatPrefill(felvetelId: string, userId: string): Promise<AjanlatPrefill | null> {
  const f = await prisma.felvetel.findFirst({
    where: { id: felvetelId, userId },
    select: {
      ugyfelNev: true,
      ugyfelEmail: true,
      ugyfelTelefon: true,
      rendszam: true,
      ajanlat: true,
      alkatreszek: {
        select: {
          mennyiseg: true,
          egysegarar: true,
          alkatresz: { select: { nev: true, egyseg: true } },
        },
      },
    },
  })
  if (!f) return null
  return felvetelToInitialData(f as unknown as PrefillFelvetel)
}
