import { describe, test, expect } from 'vitest'
import { parseLayout, KLASSZIKUS_DEFAULT_TEXTS } from '../../lib/munkalap/schema'
import { defaultLayout, klasszikusFromConfig } from '../../lib/munkalap/presets'

describe('parseLayout', () => {
  test('érvénytelen JSON → default fallback', () => {
    const l = parseLayout('nem json')
    expect(l.version).toBe(1)
    expect(l.style.accentSzin).toBe('#111111')
    expect(l.sections.length).toBeGreaterThan(0)
  })

  test('XSS védelem: nem-hex accentSzin → default fallback (style breakout kizárva)', () => {
    const evil = parseLayout(JSON.stringify({ version: 1, style: { accentSzin: '</style><script>alert(1)</script>' } }))
    expect(evil.style.accentSzin).toBe('#111111')
    const ok = parseLayout(JSON.stringify({ version: 1, style: { accentSzin: '#ef8e4e' } }))
    expect(ok.style.accentSzin).toBe('#ef8e4e')
  })

  test('hiányzó mezők → defaultokkal kiegészül', () => {
    const l = parseLayout(JSON.stringify({ version: 1, style: { accentSzin: '#ef8e4e' } }))
    expect(l.style.accentSzin).toBe('#ef8e4e')
    expect(l.texts.gdpr).toBe(KLASSZIKUS_DEFAULT_TEXTS.gdpr)
    expect(l.sections.find(s => s.id === 'jarmu')).toBeTruthy()
  })

  test('régi, preset-et tartalmazó JSON betöltődik (preset figyelmen kívül)', () => {
    const l = parseLayout(JSON.stringify({ version: 1, style: { preset: 'modern', accentSzin: '#ef8e4e' } }))
    expect(l.style.accentSzin).toBe('#ef8e4e')
    expect((l.style as Record<string, unknown>).preset).toBeUndefined()
  })

  test('objektumot is elfogad (nem csak stringet)', () => {
    const l = parseLayout({ version: 1, style: { accentSzin: '#222222' } })
    expect(l.style.accentSzin).toBe('#222222')
  })
})

describe('defaultLayout', () => {
  test('valid layout, 5 szekció', () => {
    const l = defaultLayout()
    expect(l.version).toBe(1)
    expect(l.sections.length).toBe(5)
    expect(l.style.accentSzin).toBe('#111111')
  })

  test('klasszikusFromConfig: printFields → jarmu mezők szűrése', () => {
    const l = klasszikusFromConfig({
      printFields: { evjarat: false, km_ora: true, alvaz: false, uzemanyag: true, szin: false },
      labljegyzet: 'Jótállás 6 hó', adoszam: '', szamlaszam: '', cim: '', web: '',
    })
    const jarmu = l.sections.find(s => s.id === 'jarmu') as { mezok: string[] }
    expect(jarmu.mezok).toContain('km_ora')
    expect(jarmu.mezok).toContain('uzemanyag')
    expect(jarmu.mezok).not.toContain('evjarat')
    expect(jarmu.mezok).not.toContain('alvaz')
    expect(jarmu.mezok).toContain('rendszam')
    expect(jarmu.mezok).toContain('marka_tipus')
    expect(l.texts.lablec).toBe('Jótállás 6 hó')
  })

  test('klasszikusFromConfig: üres szamlaszam → header.mutatSzamlaszam false', () => {
    const l = klasszikusFromConfig({ printFields: {}, labljegyzet: '', adoszam: '12', szamlaszam: '', cim: '', web: '' })
    expect(l.header.mutatSzamlaszam).toBe(false)
    expect(l.header.mutatAdoszam).toBe(true)
  })
})
