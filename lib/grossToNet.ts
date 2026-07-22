// Kliens-oldalon is biztonságosan importálható (nincs Prisma-függősége) — a
// felvetelToAjanlat.ts-ben lévő verzió Prisma-t importál, ami 'use client'
// komponensekbe bundlelve build-hibát okozna.
//
// A kódbázis az alkatrész-egységárat és a legacy ajánlat-összeget BRUTTÓként tárolja
// (lásd munkalap-print/route.ts: netto = brutto / 1,27). Az AjanlatForm viszont nettót
// vár, ezért itt visszabontjuk az ÁFÁ-t.
export function grossToNet(gross: number, afaKulcs = 27): number {
  if (!Number.isFinite(gross) || gross <= 0) return 0
  return Math.round(gross / (1 + afaKulcs / 100))
}
