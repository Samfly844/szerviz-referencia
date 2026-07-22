'use client'

import { useState, useRef, FormEvent, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Icon from '@/app/_components/Icon'
import { sanitizePhone } from '@/lib/inputSanitize'
import HistorySuggestionPanel from '@/app/(dashboard)/dashboard/_components/HistorySuggestionPanel'

// Rendszám-alapú auto-fill (F1): a rendszám-mező blur-jén meghívjuk a lookup API-t,
// és ha talál adatot, felkínáljuk az autóadatok kitöltését (nem felülírja automatikusan).
async function lookupRendszam(rendszam: string) {
  if (rendszam.replace(/[^A-Z0-9]/gi, '').length < 3) return null
  try {
    const res = await fetch(`/api/autok/lookup?rendszam=${encodeURIComponent(rendszam)}`)
    if (!res.ok) return null
    const d = await res.json()
    return d.forras !== 'nincs' ? d : null
  } catch {
    return null
  }
}

const VIDEO_EXTENSIONS = new Set(['mp4', 'mov', 'avi', 'webm', 'mkv'])
const MAX_FILE_SIZE = 500 * 1024 * 1024 // 500MB
const MAX_VIDEO_SEC = 270 // 4:30 limit – konzisztens a mobilappal
const MAX_KEP_DIM = 1920
const KEP_JPEG_Q = 0.82

async function tomoritKep(file: File, maxDim = MAX_KEP_DIM, quality = KEP_JPEG_Q): Promise<File> {
  return new Promise((resolve) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const { width: w, height: h } = img
      const scale = Math.min(1, maxDim / Math.max(w, h))
      if (scale === 1 && file.size < 1_500_000) {
        URL.revokeObjectURL(url)
        resolve(file)
        return
      }
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(w * scale)
      canvas.height = Math.round(h * scale)
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
      canvas.toBlob((blob) => {
        URL.revokeObjectURL(url)
        if (!blob || blob.size >= file.size) {
          resolve(file)
          return
        }
        const ujNev = (file.name || `kep_${Date.now()}.jpg`).replace(/\.(jpe?g|png|webp|heic|heif)$/i, '.jpg')
        resolve(new File([blob], ujNev, { type: 'image/jpeg' }))
      }, 'image/jpeg', quality)
    }
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file) }
    img.src = url
  })
}

async function videoHosszSec(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const vid = document.createElement('video')
    vid.preload = 'metadata'
    vid.onloadedmetadata = () => { URL.revokeObjectURL(url); resolve(vid.duration || 0) }
    vid.onerror = () => { URL.revokeObjectURL(url); resolve(0) }
    vid.src = url
  })
}

interface LookupResult {
  marka?: string | null
  tipus?: string | null
  evjarat?: number | null
  alvazsszam?: string | null
  ugyfelNev?: string | null
  ugyfelEmail?: string | null
  ugyfelTelefon?: string | null
  forras: 'sajat_db' | 'kulso' | 'nincs'
}

export default function NewFelvetelPage() {
  const router = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)
  const [form, setForm] = useState({
    rendszam: '', alvazsszam: '', ugyfelNev: '', ugyfelEmail: '',
    keszito: '', kesziteTelefon: '', megjegyzes: '', kategoria: '',
  })
  // A rendszám, amelyre lefutott a lookup (suggestion trigger)
  const [confirmedRendszam, setConfirmedRendszam] = useState('')
  // Audit: suggestion forrás felvetel ID
  const [suggestionForrasId, setSuggestionForrasId] = useState('')
  const [fajlok, setFajlok] = useState<File[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [progressLabel, setProgressLabel] = useState('')
  const [lookupResult, setLookupResult] = useState<LookupResult | null>(null)
  const [lookupLoading, setLookupLoading] = useState(false)

  const handleRendszamBlur = useCallback(async () => {
    const plate = form.rendszam.trim()
    if (!plate) return
    setLookupLoading(true)
    setLookupResult(null)
    const result = await lookupRendszam(plate)
    setLookupLoading(false)
    if (result) {
      setLookupResult(result)
      setConfirmedRendszam(plate.toUpperCase())
    } else if (plate.replace(/[^A-Z0-9]/gi, '').length >= 3) {
      // Ismeretlen rendszám esetén is engedélyezzük a javaslatkeresést
      setConfirmedRendszam(plate.toUpperCase())
    }
  }, [form.rendszam])

  function applyLookup() {
    if (!lookupResult) return
    setForm((prev) => ({
      ...prev,
      alvazsszam: lookupResult.alvazsszam || prev.alvazsszam,
      ugyfelNev: lookupResult.ugyfelNev || prev.ugyfelNev,
      ugyfelEmail: lookupResult.ugyfelEmail || prev.ugyfelEmail,
    }))
    setLookupResult(null)
  }

  function v(name: keyof typeof form) {
    return {
      value: form[name],
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        setForm({ ...form, [name]: e.target.value }),
      className: `input${errors[name] ? ' input-error' : ''}`,
    }
  }

  // Telefon-mezők: csak számjegyek és formázó karakterek engedélyezettek
  function vPhone(name: keyof typeof form) {
    return {
      value: form[name],
      inputMode: 'tel' as const,
      onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
        setForm({ ...form, [name]: sanitizePhone(e.target.value) }),
      className: `input${errors[name] ? ' input-error' : ''}`,
    }
  }

  async function uploadFile(file: File, index: number, total: number): Promise<{ url: string; public_id: string; tipus: string; size: number } | null> {
    if (file.size > MAX_FILE_SIZE) return null

    // 1. Presigned URL lekérése (size kötelező — a presigned URL aláírja a Content-Length-et)
    const sigRes = await fetch(`/api/upload-url?content_type=${encodeURIComponent(file.type || 'application/octet-stream')}&size=${file.size}`)
    if (!sigRes.ok) return null
    const { uploadUrl, publicUrl, key } = await sigRes.json()

    // 2. Közvetlen feltöltés R2-re XHR-rel (progress tracking)
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('PUT', uploadUrl)
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream')
      xhr.upload.onprogress = e => {
        if (e.lengthComputable) {
          const fileProgress = e.loaded / e.total
          const overall = Math.round(((index + fileProgress) / total) * 100)
          setProgress(overall)
          setProgressLabel(`${index + 1}/${total} fájl: ${Math.round(fileProgress * 100)}%`)
        }
      }
      xhr.onload = () => xhr.status < 400 ? resolve() : reject(new Error(`Upload failed: ${xhr.status}`))
      xhr.onerror = () => reject(new Error('Network error'))
      xhr.send(file)
    })

    const ext = (file.name.split('.').pop() ?? '').toLowerCase()
    const tipus = VIDEO_EXTENSIONS.has(ext) ? 'video' : 'kep'
    return { url: publicUrl, public_id: key, tipus, size: file.size }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (!form.rendszam) errs.rendszam = 'Rendszám megadása kötelező'
    setErrors(errs)
    if (Object.keys(errs).length > 0) return

    setLoading(true)
    setProgress(0)
    setProgressLabel('')

    try {
      // Fájlok feltöltése közvetlenül R2-re
      const savedFiles: Array<{ url: string; public_id: string; tipus: string; size: number }> = []
      for (let i = 0; i < fajlok.length; i++) {
        const result = await uploadFile(fajlok[i], i, fajlok.length || 1)
        if (result) savedFiles.push(result)
      }

      setProgressLabel('Mentés...')
      setProgress(100)

      // Csak metaadatot küldünk a szervernek
      const payload: Record<string, unknown> = { ...form, fajlok: savedFiles }
      if (suggestionForrasId) {
        payload.belsoMegjegyzes = `[JAVASLATBÓL: ${suggestionForrasId}]`
      }
      const res = await fetch('/api/felvetelek', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) {
        setErrors({ form: data.error || 'Hiba a mentés során' })
        return
      }

      router.push('/dashboard/munkak')
    } catch {
      setErrors({ form: 'Hálózati hiba. Kérjük próbálja újra.' })
    } finally {
      setLoading(false)
      setProgressLabel('')
    }
  }

  return (
    <>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <Link href="/dashboard/munkak" className="btn btn-ghost btn-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Icon name="arrow-left" size={14} />
            Vissza
          </Link>
          <div>
            <div className="page-title"><Icon name="plus" size={22} /> Új munkafelvétel</div>
            <div className="page-subtitle">Videó és fotók feltöltése</div>
          </div>
        </div>
      </div>

      <div className="page-body">
        <form onSubmit={handleSubmit} style={{ maxWidth: 680 }}>
          {errors.form && <div className="alert alert-error mb-4">{errors.form}</div>}

          <div className="card mb-4">
            <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: '1rem' }}>
              Média feltöltés
            </div>
            <div
              className={`drop-zone${fajlok.length > 0 ? ' active' : ''}`}
              onClick={() => fileRef.current?.click()}
            >
              <div style={{ marginBottom: '0.5rem', display: 'flex', justifyContent: 'center', color: fajlok.length > 0 ? 'var(--success)' : 'var(--accent)' }}>
                <Icon name={fajlok.length > 0 ? 'check-circle' : 'video'} size={40} strokeWidth={1.5} />
              </div>
              <div style={{ fontWeight: 600, marginBottom: '0.25rem' }}>
                {fajlok.length > 0
                  ? `${fajlok.length} fájl kiválasztva`
                  : 'Kattints a fájlok kiválasztásához'}
              </div>
              <div style={{ fontSize: '0.8125rem', color: 'var(--text3)' }}>
                Videó max 4:30 perc · fotók automatikus tömörítéssel
              </div>
              <input
                ref={fileRef}
                type="file"
                multiple
                accept="image/*,video/*"
                onChange={async e => {
                  const inputFiles = Array.from(e.target.files || [])
                  e.target.value = ''
                  const elfogadott: File[] = []
                  const hibak: string[] = []
                  for (const f of inputFiles) {
                    if (f.type.startsWith('video/')) {
                      const sec = await videoHosszSec(f)
                      if (sec > MAX_VIDEO_SEC) {
                        hibak.push(`${f.name}: ${Math.round(sec)} mp (max ${MAX_VIDEO_SEC} mp)`)
                        continue
                      }
                      elfogadott.push(f)
                    } else if (f.type.startsWith('image/')) {
                      elfogadott.push(await tomoritKep(f))
                    } else {
                      elfogadott.push(f)
                    }
                  }
                  setFajlok(prev => [...prev, ...elfogadott])
                  if (hibak.length) {
                    setErrors(prev => ({ ...prev, form: `Túl hosszú videó(k) – max 4:30 engedélyezett: ${hibak.join(', ')}` }))
                  } else {
                    setErrors(prev => { const { form: _f, ...rest } = prev; return rest })
                  }
                }}
                style={{ display: 'none' }}
              />
            </div>

            {fajlok.length > 0 && (
              <div style={{ marginTop: '0.75rem', display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                {fajlok.map((f, i) => (
                  <span key={i} style={{
                    background: 'var(--bg2)', border: '1px solid var(--border)',
                    borderRadius: 6, padding: '0.2rem 0.6rem', fontSize: '0.75rem', color: 'var(--text2)',
                  }}>
                    {f.name.length > 30 ? f.name.substring(0, 30) + '…' : f.name}
                  </span>
                ))}
              </div>
            )}

            {loading && (
              <div style={{ marginTop: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem', marginBottom: '0.25rem' }}>
                  <span>{progressLabel || 'Feltöltés...'}</span>
                  <span>{progress}%</span>
                </div>
                <div style={{ height: 6, background: 'var(--bg2)', borderRadius: 3, overflow: 'hidden' }}>
                  <div style={{
                    height: '100%', width: `${progress}%`,
                    background: 'linear-gradient(90deg, var(--accent), var(--accent2))',
                    borderRadius: 3, transition: 'width 0.3s',
                  }} />
                </div>
              </div>
            )}
          </div>

          <div className="card mb-4">
            <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: '1rem' }}>
              Autó adatok
            </div>
            <div className="form-grid-2-tight">
              <div className="form-group">
                <label className="label">
                  Rendszám *
                  {lookupLoading && <span style={{ marginLeft: 8, fontSize: '0.75rem', color: 'var(--accent)' }}>Keresés…</span>}
                </label>
                <input
                  type="text"
                  placeholder="ABC-123"
                  {...v('rendszam')}
                  style={{ textTransform: 'uppercase' }}
                  onBlur={handleRendszamBlur}
                />
                {errors.rendszam && <div className="field-error">{errors.rendszam}</div>}
              </div>
              <div className="form-group">
                <label className="label">Alvázszám</label>
                <input type="text" placeholder="WBA12345..." {...v('alvazsszam')} />
              </div>
            </div>
            {lookupResult && (
              <div style={{
                marginTop: '0.75rem', padding: '0.75rem 1rem',
                background: 'var(--accent-soft)', border: '1px solid var(--border2)',
                borderRadius: 10, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12,
              }}>
                <div>
                  <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--accent)', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Icon name="car" size={14} />
                    {lookupResult.forras === 'sajat_db' ? 'Korábbi rögzítésből:' : 'Lekérdezésből:'}
                  </div>
                  <div style={{ fontSize: '0.8125rem', color: 'var(--text2)' }}>
                    {[lookupResult.marka, lookupResult.tipus, lookupResult.evjarat].filter(Boolean).join(' ')}
                    {lookupResult.ugyfelNev ? ` · ${lookupResult.ugyfelNev}` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={applyLookup}>
                    Adatok átvétele
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLookupResult(null)}>
                    <Icon name="x" size={14} />
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="card mb-4">
            <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: '1rem' }}>
              Ügyfél adatok
            </div>
            <div className="form-grid-2-tight">
              <div className="form-group">
                <label className="label">Ügyfél neve</label>
                <input type="text" placeholder="Kovács János" {...v('ugyfelNev')} />
              </div>
              <div className="form-group">
                <label className="label">Ügyfél email</label>
                <input type="email" placeholder="kovacs@email.hu" {...v('ugyfelEmail')} />
              </div>
            </div>
          </div>

          <div className="card mb-4">
            <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: '1rem' }}>
              Készítő adatok
            </div>
            <div className="form-grid-2-tight">
              <div className="form-group">
                <label className="label">Készítő neve</label>
                <input type="text" placeholder="Szabó Péter" {...v('keszito')} />
              </div>
              <div className="form-group">
                <label className="label">Telefon</label>
                <input type="tel" placeholder="+36 30 123 4567" {...vPhone('kesziteTelefon')} />
              </div>
            </div>
          </div>

          <div className="card mb-4">
            <div className="form-group mb-3">
              <label className="label">Kategória</label>
              <select className="input" value={form.kategoria} onChange={e => setForm(f => ({ ...f, kategoria: e.target.value }))}>
                <option value="">– Nincs kategória –</option>
                <option value="kulso">Külső</option>
                <option value="belso">Belső</option>
                <option value="motor">Motor</option>
                <option value="alvaz">Alváz</option>
                <option value="egyeb">Egyéb</option>
              </select>
            </div>

            {/* Előzmény-alapú javaslatok – megjelenik ha rendszám + kategória is ki van töltve */}
            {confirmedRendszam && form.kategoria && (
              <div className="mb-3">
                <HistorySuggestionPanel
                  rendszam={confirmedRendszam}
                  kategoria={form.kategoria}
                  onAccept={({ megjegyzes, forrasId }) => {
                    setForm((f) => ({
                      ...f,
                      megjegyzes: f.megjegyzes ? `${f.megjegyzes}\n\n${megjegyzes}` : megjegyzes,
                    }))
                    setSuggestionForrasId(forrasId)
                  }}
                />
              </div>
            )}

            <div className="form-group">
              <label className="label">Megjegyzés</label>
              <textarea placeholder="Sérülések, egyéb megjegyzések..." {...v('megjegyzes')} />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? `${progressLabel || `Feltöltés... ${progress}%`}` : 'Felvétel rögzítése'}
            </button>
            <Link href="/dashboard/munkak" className="btn btn-ghost">Mégse</Link>
          </div>
        </form>
      </div>
    </>
  )
}
