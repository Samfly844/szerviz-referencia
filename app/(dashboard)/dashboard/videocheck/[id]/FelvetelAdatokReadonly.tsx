import Icon from '@/app/_components/Icon'
import { KATEGORIA_LABELS } from '@/lib/felvetelKategoria'

export interface FelvetelAdatok {
  rendszam: string
  kategoria?: string | null
  alvazsszam?: string | null
  ugyfelNev?: string | null
  ugyfelEmail?: string | null
  ugyfelTelefon?: string | null
  keszito?: string | null
  kesziteTelefon?: string | null
  createdAt: string
  updatedAt: string
  megjegyzes?: string | null
}


export default function FelvetelAdatokReadonly({ f, showMegjegyzes = true }: { f: FelvetelAdatok; showMegjegyzes?: boolean }) {
  const rows: Array<{ l: string; v: string }> = [
    { l: 'Rendszám', v: f.rendszam },
    { l: 'Kategória', v: (f.kategoria && KATEGORIA_LABELS[f.kategoria]) || '–' },
    { l: 'Alvázszám', v: f.alvazsszam || '–' },
    { l: 'Ügyfél', v: f.ugyfelNev || '–' },
    { l: 'Ügyfél email', v: f.ugyfelEmail || '–' },
    { l: 'Ügyfél tel.', v: f.ugyfelTelefon || '–' },
    { l: 'Készítő', v: f.keszito || '–' },
    { l: 'Tel.', v: f.kesziteTelefon || '–' },
    { l: 'Létrehozva', v: new Date(f.createdAt).toLocaleString('hu-HU') },
    { l: 'Módosítva', v: new Date(f.updatedAt).toLocaleString('hu-HU') },
  ]
  return (
    <div>
      {rows.map(row => (
        <div key={row.l} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0', borderBottom: '1px solid var(--border)', fontSize: '0.875rem' }}>
          <span style={{ color: 'var(--text2)' }}>{row.l}</span>
          <span style={{ fontWeight: 500 }}>{row.v}</span>
        </div>
      ))}
      {showMegjegyzes && f.megjegyzes && (
        <div style={{ marginTop: '0.75rem', fontSize: '0.875rem', color: 'var(--text2)', lineHeight: 1.6, display: 'flex', gap: 6, alignItems: 'flex-start' }}>
          <Icon name="message" size={12} />
          <span>{f.megjegyzes}</span>
        </div>
      )}
    </div>
  )
}
