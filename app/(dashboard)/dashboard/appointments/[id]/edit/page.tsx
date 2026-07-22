'use client'

import { useState, useEffect, FormEvent } from 'react'
import { useRouter, useParams } from 'next/navigation'
import Link from 'next/link'
import Icon from '@/app/_components/Icon'
import { sanitizePhone } from '@/lib/inputSanitize'

export default function EditAppointmentPage() {
  const router = useRouter()
  const { id } = useParams<{ id: string }>()

  const [loading, setLoading] = useState(true)
  const [date, setDate] = useState('')
  const [slots, setSlots] = useState<string[]>([])
  const [slotPerc, setSlotPerc] = useState(60)
  const [loadingSlots, setLoadingSlots] = useState(false)
  const [selectedSlot, setSelectedSlot] = useState('')
  const [noWorkingHours, setNoWorkingHours] = useState(false)

  const [form, setForm] = useState({
    ugyfelNev: '',
    ugyfelEmail: '',
    ugyfelTelefon: '',
    rendszam: '',
    megjegyzes: '',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetch(`/api/appointments/${id}`)
      .then(r => r.json())
      .then(d => {
        const iso = d.datum as string
        setDate(iso.slice(0, 10))
        setSelectedSlot(iso.slice(11, 16))
        setSlotPerc(d.idotartamPerc || 60)
        setForm({
          ugyfelNev: d.ugyfelNev ?? '',
          ugyfelEmail: d.ugyfelEmail ?? '',
          ugyfelTelefon: d.ugyfelTelefon ?? '',
          rendszam: d.rendszam ?? '',
          megjegyzes: d.megjegyzes ?? '',
        })
        setLoading(false)
      })
      .catch(() => { setError('Betöltési hiba'); setLoading(false) })
  }, [id])

  useEffect(() => {
    if (!date || loading) return
    setLoadingSlots(true)
    setNoWorkingHours(false)

    fetch(`/api/appointments/slots?date=${date}&excludeId=${id}`)
      .then(r => r.json())
      .then(data => {
        if (data.noWorkingHours) {
          setNoWorkingHours(true)
          setSlots([])
        } else {
          // Include current slot even if not in available list
          const available: string[] = data.slots || []
          if (selectedSlot && !available.includes(selectedSlot)) {
            available.unshift(selectedSlot)
          }
          setSlots(available)
          setSlotPerc(data.slotPerc || slotPerc)
        }
      })
      .catch(() => setSlots([]))
      .finally(() => setLoadingSlots(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date])

  function v(name: keyof typeof form) {
    return {
      value: form[name],
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        setForm(f => ({ ...f, [name]: e.target.value })),
    }
  }

  // Telefon-mezők: csak számjegyek és formázó karakterek engedélyezettek
  function vPhone(name: keyof typeof form) {
    return {
      value: form[name],
      inputMode: 'tel' as const,
      onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
        setForm(f => ({ ...f, [name]: sanitizePhone(e.target.value) })),
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!date || !selectedSlot) { setError('Dátum és időpont megadása kötelező'); return }
    if (!form.ugyfelNev.trim()) { setError('Ügyfél neve kötelező'); return }

    setSaving(true)
    setError(null)
    try {
      const res = await fetch(`/api/appointments/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          rendszam: form.rendszam ? form.rendszam.toUpperCase() : undefined,
          datum: `${date}T${selectedSlot}:00.000Z`,
          idotartamPerc: slotPerc,
        }),
      })
      if (!res.ok) {
        const d = await res.json()
        setError(d.error || 'Mentési hiba')
        return
      }
      router.push(`/dashboard/appointments`)
    } catch {
      setError('Hálózati hiba')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <div className="page-body">Betöltés...</div>

  return (
    <>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <Link href={`/dashboard/appointments`} className="btn btn-ghost btn-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Icon name="arrow-left" size={14} />
            Vissza
          </Link>
          <div className="page-title">Időpont szerkesztése</div>
        </div>
      </div>

      <div className="page-body">
        <form onSubmit={handleSubmit} style={{ maxWidth: 640 }}>
          {error && <div className="alert alert-error" style={{ marginBottom: '1rem' }}>{error}</div>}

          <div className="card" style={{ marginBottom: '1rem' }}>
            <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: '1rem' }}>
              Dátum és időpont
            </div>
            <div className="form-group">
              <label className="label">Dátum *</label>
              <input
                type="date"
                className="input"
                value={date}
                onChange={e => setDate(e.target.value)}
              />
            </div>

            {date && (
              <div style={{ marginTop: '1rem' }}>
                {loadingSlots ? (
                  <div style={{ color: 'var(--text2)', fontSize: '0.875rem' }}>Betöltés...</div>
                ) : noWorkingHours ? (
                  <div className="alert alert-warning">
                    Erre a napra nincs munkaidő.{' '}
                    <Link href="/dashboard/appointments/munkarend" style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      Munkarend
                      <Icon name="arrow-right" size={12} />
                    </Link>
                  </div>
                ) : slots.length === 0 ? (
                  <div style={{
                    color: 'var(--text2)', fontSize: '0.875rem', padding: '0.75rem',
                    background: 'var(--bg2)', borderRadius: 8, textAlign: 'center',
                  }}>
                    Nincs szabad időpont
                  </div>
                ) : (
                  <>
                    <label className="label" style={{ marginBottom: '0.5rem', display: 'block' }}>Időpont *</label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                      {slots.map(slot => (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => setSelectedSlot(slot)}
                          className={`btn btn-sm ${selectedSlot === slot ? 'btn-primary' : 'btn-ghost'}`}
                        >
                          {slot}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="card" style={{ marginBottom: '1rem' }}>
            <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: '1rem' }}>Ügyfél adatok</div>
            <div className="form-grid-2-tight">
              <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                <label className="label">Ügyfél neve *</label>
                <input type="text" className="input" {...v('ugyfelNev')} />
              </div>
              <div className="form-group">
                <label className="label">Email</label>
                <input type="email" className="input" {...v('ugyfelEmail')} />
              </div>
              <div className="form-group">
                <label className="label">Telefon</label>
                <input type="tel" className="input" {...vPhone('ugyfelTelefon')} />
              </div>
            </div>
          </div>

          <div className="card" style={{ marginBottom: '1.5rem' }}>
            <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: '1rem' }}>Jármű és megjegyzés</div>
            <div className="form-group" style={{ marginBottom: '0.875rem' }}>
              <label className="label">Rendszám</label>
              <input type="text" className="input" style={{ textTransform: 'uppercase' }} {...v('rendszam')} />
            </div>
            <div className="form-group">
              <label className="label">Megjegyzés</label>
              <textarea className="input" rows={3} {...v('megjegyzes')} />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button type="submit" className="btn btn-primary" disabled={saving || !selectedSlot}>
              {saving ? 'Mentés...' : 'Mentés'}
            </button>
            <Link href={`/dashboard/appointments`} className="btn btn-ghost">Mégse</Link>
          </div>
        </form>
      </div>
    </>
  )
}
