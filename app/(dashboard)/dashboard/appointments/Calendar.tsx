'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import Icon from '@/app/_components/Icon'

interface Props {
  year: number
  month: number // 1-12
  appointmentDates: string[] // YYYY-MM-DD strings (can contain duplicates)
  selectedDate?: string
}

const MONTHS = ['Január', 'Február', 'Március', 'Április', 'Május', 'Június',
  'Július', 'Augusztus', 'Szeptember', 'Október', 'November', 'December']
const DAY_NAMES = ['H', 'K', 'Sze', 'Cs', 'P', 'Szo', 'V']

export default function AppointmentCalendar({ year, month, appointmentDates, selectedDate }: Props) {
  const router = useRouter()
  const searchParams = useSearchParams()

  function navigate(y: number, m: number) {
    const p = new URLSearchParams(searchParams.toString())
    p.set('ev', String(y))
    p.set('ho', String(m))
    p.delete('datum')
    router.push(`/dashboard/appointments?${p.toString()}`)
  }

  function prevMonth() {
    if (month === 1) navigate(year - 1, 12)
    else navigate(year, month - 1)
  }

  function nextMonth() {
    if (month === 12) navigate(year + 1, 1)
    else navigate(year, month + 1)
  }

  function selectDate(dateStr: string) {
    const p = new URLSearchParams(searchParams.toString())
    if (p.get('datum') === dateStr) {
      p.delete('datum')
    } else {
      p.set('datum', dateStr)
    }
    router.push(`/dashboard/appointments?${p.toString()}`)
  }

  const firstDay = new Date(Date.UTC(year, month - 1, 1))
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const startDayOfWeek = (firstDay.getUTCDay() + 6) % 7 // 0=Mon

  const countByDate = new Map<string, number>()
  appointmentDates.forEach(d => {
    countByDate.set(d, (countByDate.get(d) || 0) + 1)
  })

  const cells: (number | null)[] = []
  for (let i = 0; i < startDayOfWeek; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(d)
  while (cells.length % 7 !== 0) cells.push(null)

  const now = new Date()
  const todayStr = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`

  return (
    <div className="card">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
        <button onClick={prevMonth} className="btn btn-ghost btn-sm" aria-label="Előző hónap"><Icon name="arrow-left" size={14} /></button>
        <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '0.9rem' }}>
          {MONTHS[month - 1]} {year}
        </div>
        <button onClick={nextMonth} className="btn btn-ghost btn-sm" aria-label="Következő hónap"><Icon name="arrow-right" size={14} /></button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px', marginBottom: '4px' }}>
        {DAY_NAMES.map(d => (
          <div key={d} style={{ textAlign: 'center', fontSize: '0.7rem', color: 'var(--text2)', fontWeight: 600, padding: '2px 0' }}>
            {d}
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px' }}>
        {cells.map((day, i) => {
          if (day === null) return <div key={`e-${i}`} style={{ padding: '6px 0' }} />
          const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
          const count = countByDate.get(dateStr) || 0
          const isToday = dateStr === todayStr
          const isSelected = dateStr === selectedDate

          return (
            <button
              key={dateStr}
              onClick={() => selectDate(dateStr)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '5px 2px',
                borderRadius: 6,
                border: 'none',
                cursor: 'pointer',
                background: isSelected
                  ? 'var(--primary)'
                  : isToday
                    ? 'rgba(212,163,115,0.15)'
                    : 'transparent',
                color: isSelected ? '#fff' : 'var(--text)',
                minHeight: 38,
                transition: 'background 0.15s',
              }}
            >
              <span style={{ fontSize: '0.8rem', fontWeight: isToday || isSelected ? 700 : 400, lineHeight: 1 }}>
                {day}
              </span>
              {count > 0 && (
                <span style={{
                  width: 5, height: 5, borderRadius: '50%',
                  background: isSelected ? 'rgba(255,255,255,0.8)' : 'var(--primary)',
                  marginTop: 3,
                  display: 'block',
                }} />
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
