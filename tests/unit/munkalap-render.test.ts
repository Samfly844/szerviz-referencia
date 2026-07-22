import { describe, test, expect } from 'vitest'
import { defaultLayout } from '../../lib/munkalap/presets'
import { renderMunkalap, renderMunkalapDocument } from '../../lib/munkalap/render'
import { sampleMunkalapData } from '../../lib/munkalap/data'

describe('renderMunkalap', () => {
  const data = sampleMunkalapData()

  test('tartalmazza a fő markereket', () => {
    const { css, bodyHtml } = renderMunkalap(defaultLayout(), data)
    expect(css).toContain('@page')
    expect(bodyHtml).toContain('MUNKALAP')
    expect(bodyHtml).toContain('Gépjármű adatai')
    expect(bodyHtml).toContain('Megnevezés')
    expect(bodyHtml).toContain('Adatvédelmi nyilatkozat')
  })

  test('accent szín bekerül a CSS-be', () => {
    const layout = defaultLayout()
    layout.style.accentSzin = '#ef8e4e'
    const { css } = renderMunkalap(layout, data)
    expect(css).toContain('#ef8e4e')
  })

  test('XSS védelem: a szerviznév escapelve', () => {
    const evil = { ...data, szerviz: { ...data.szerviz, nev: '<script>x</script>' } }
    const { bodyHtml } = renderMunkalap(defaultLayout(), evil)
    expect(bodyHtml).not.toContain('<script>x</script>')
    expect(bodyHtml).toContain('&lt;script&gt;')
  })

  test('kikapcsolt szekció nem renderelődik', () => {
    const layout = defaultLayout()
    const checklist = layout.sections.find((s: { id: string }) => s.id === 'checklist')
    if (checklist) checklist.enabled = false
    const { bodyHtml } = renderMunkalap(layout, data)
    expect(bodyHtml).not.toContain('Kötelező ellenőrzési lista')
  })

  test('GDPR {szerviz} token behelyettesítve', () => {
    const { bodyHtml } = renderMunkalap(defaultLayout(), data)
    expect(bodyHtml).not.toContain('{szerviz}')
  })

  test('renderMunkalapDocument: teljes HTML doc + print script', () => {
    const html = renderMunkalapDocument(defaultLayout(), data)
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true)
    expect(html).toContain('window.print()')
  })
})
