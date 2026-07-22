import { NextResponse } from 'next/server'

// REFERENCIA / DEMO BUILD
// Az upsell (csomag-upgrade marketing) email-sorozat a fizetési/csomag-rendszerhez
// tartozott — el lett távolítva. A cron no-op: sikeres, de nem küld semmit.
export async function POST() {
  return NextResponse.json({ ok: true, skipped: true, reason: 'upsell disabled in reference build' })
}
