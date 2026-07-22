import { TRACKER_STEPS, trackerStateFor, STATUS_DEFS, type FelvetelStatus, type StatusDef } from '@/lib/felvetelStatus'

// A műhely részletes státuszát 4 fő állomásra vetítő vizuális folyamatjelző
// (pizza-tracker) a publikus ügyfél-portálra. Tisztán prezentációs.
export default function PizzaTracker({ statusz }: { statusz: string }) {
  const state = trackerStateFor(statusz)

  if (state.rejected) {
    return (
      <div style={{
        background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)',
        borderRadius: 'var(--radius-sm)', padding: '12px 16px',
        color: '#dc2626', fontWeight: 700, fontSize: 14,
      }}>
        Az ajánlat elutasítva — a javítás nem indult el.
      </div>
    )
  }

  const def: StatusDef | undefined = STATUS_DEFS[statusz as FelvetelStatus]

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'flex-start' }}>
        {TRACKER_STEPS.map((label, i) => {
          const idx = (i + 1) as 1 | 2 | 3 | 4
          const kesz = state.done || idx < state.step
          const aktiv = !state.done && idx === state.step
          const szin = kesz ? '#16a34a' : aktiv ? 'var(--accent)' : 'var(--border)'
          return (
            <div key={label} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative' }}>
              {i > 0 && (
                <div style={{
                  position: 'absolute', top: 11, right: '50%', width: '100%', height: 3,
                  background: kesz || aktiv ? '#16a34a' : 'var(--border)', zIndex: 0,
                }} />
              )}
              <div style={{
                width: 22, height: 22, borderRadius: '50%',
                background: kesz ? szin : 'var(--surface)',
                border: `3px solid ${szin}`, zIndex: 1,
                boxShadow: aktiv ? '0 0 0 4px var(--accent-glow)' : undefined,
              }} />
              <div style={{
                marginTop: 6, fontSize: 11, fontWeight: aktiv ? 800 : 600,
                color: aktiv ? 'var(--text)' : 'var(--text3)', textAlign: 'center', lineHeight: 1.2,
              }}>{label}</div>
            </div>
          )
        })}
      </div>
      {state.done ? (
        <div style={{ marginTop: 10, textAlign: 'center', fontSize: 13, fontWeight: 700, color: '#16a34a' }}>
          Lezárva — köszönjük!
        </div>
      ) : def ? (
        <div style={{ marginTop: 10, textAlign: 'center' }}>
          <span style={{
            fontSize: 13, fontWeight: 700, color: 'var(--text)',
            background: `${def.color}20`, borderRadius: 6, padding: '4px 10px',
          }}>{def.label}</span>
          <div style={{ marginTop: 4, fontSize: 12, color: 'var(--text2)' }}>{def.hint}</div>
        </div>
      ) : null}
    </div>
  )
}
