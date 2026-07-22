import type { MunkalapLayout, VehicleFieldId, WorkColId } from './schema'
import { VEHICLE_FIELD_LABELS, WORK_COL_LABELS } from './schema'
import type { MunkalapData } from './data'

function esc(s: string | null | undefined): string {
  if (!s) return ''
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

interface Tokens { fs: number; secColor: string; rule: string; thBorder: string; rowBorder: string; titleColor: string; blockGap: number; cellPad: string }

// Csak valid hex-szín kerülhet a CSS-be — védelem a `<style>` breakout XSS ellen,
// akkor is, ha a renderert validálatlan layouttal hívnák (defense-in-depth a Zod mellé).
function safeAccent(v: string | undefined): string {
  return v && /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v) ? v : '#111111'
}

function tokensFor(layout: MunkalapLayout): Tokens {
  const accent = safeAccent(layout.style.accentSzin)
  const dens = layout.style.surusege
  const fs = dens === 'tomor' ? 9 : dens === 'laza' ? 10.5 : 10
  const blockGap = dens === 'tomor' ? 6 : dens === 'laza' ? 12 : 9
  const cellPad = dens === 'tomor' ? '3px 5px' : '4px 6px'
  return { fs, secColor: accent, rule: '#e5e7eb', thBorder: accent, rowBorder: '#f1f1f1', titleColor: accent, blockGap, cellPad }
}

function buildCss(t: Tokens): string {
  return `
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
@page { size: A4; margin: 14mm; }
:root { color-scheme: light; }
body { font-family: 'Segoe UI', Arial, Helvetica, sans-serif; color: #111; background: #fff; font-size: ${t.fs}px; line-height: 1.45; }
.doc { max-width: 780px; margin: 0 auto; }
.header { display: grid; grid-template-columns: 1fr auto 1fr; align-items: flex-start; gap: 12px; padding-bottom: 10px; border-bottom: 2px solid ${t.titleColor}; margin-bottom: 10px; }
.header-left { font-size: 8px; line-height: 1.55; }
.header-left .szerviz-nev { font-size: 10.5px; font-weight: 800; letter-spacing: .3px; margin-bottom: 2px; }
.header-left img.logo { max-height: 36px; max-width: 100px; object-fit: contain; margin-bottom: 4px; display: block; }
.header-center { text-align: center; }
.header-center .title { font-size: 15px; font-weight: 900; letter-spacing: 2px; color: ${t.titleColor}; line-height: 1; }
.header-center .title-line { width: 100%; height: 1.5px; background: ${t.titleColor}; margin-top: 3px; display: block; }
.header-right { text-align: right; font-size: 8px; line-height: 1.7; }
.header-right .sorszam { font-size: 9.5px; font-weight: 800; }
.header-right .ugyfelnev { font-size: 9px; font-weight: 700; margin-top: 4px; }
.sec { font-size: 7.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 1.2px; color: ${t.secColor}; margin-bottom: 5px; padding-bottom: 2px; border-bottom: 1px solid ${t.rule}; }
.block { margin-bottom: ${t.blockGap}px; }
.data-grid { display: grid; gap: 3px 14px; grid-template-columns: 1fr 1fr 1fr; }
.data-row { display: flex; gap: 4px; align-items: baseline; }
.data-label { font-size: 8px; color: #777; white-space: nowrap; min-width: 72px; }
.data-value { font-size: 9.5px; color: #111; font-weight: 600; border-bottom: 1px dotted #ccc; flex: 1; min-height: 11px; }
.data-value.empty { color: #bbb; font-weight: 400; }
table { width: 100%; border-collapse: collapse; }
th { font-size: 8px; font-weight: 700; text-transform: uppercase; letter-spacing: .8px; color: #444; border-top: 1.5px solid ${t.thBorder}; border-bottom: 1.5px solid ${t.thBorder}; padding: ${t.cellPad}; text-align: left; }
th.num, td.num { text-align: right; }
td { padding: ${t.cellPad}; font-size: 9.5px; border-bottom: 1px solid ${t.rowBorder}; color: #111; }
td.idx { color: #aaa; font-size: 8.5px; }
tr:last-child td { border-bottom: 1.5px solid ${t.thBorder}; }
.checklist-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 3px 14px; }
.check-item { display: flex; align-items: flex-start; gap: 5px; font-size: 9px; }
.checkbox { width: 10px; height: 10px; border: 1.5px solid #888; border-radius: 2px; flex-shrink: 0; margin-top: 1px; display: inline-flex; align-items: center; justify-content: center; }
.checkbox.ok::after { content: '✓'; font-size: 8px; color: #16a34a; font-weight: 800; }
.checkbox.hiba::after { content: '✗'; font-size: 8px; color: #dc2626; font-weight: 800; }
.check-kotelezo { color: #dc2626; font-size: 7.5px; font-weight: 700; margin-left: 2px; }
.check-megjegyzes { font-size: 8px; color: #888; margin-top: 1px; }
.bottom-grid { display: grid; grid-template-columns: 1fr 180px; gap: 16px; margin-top: 8px; }
.sig-box { text-align: center; }
.sig-line { border-bottom: 1px solid #999; margin: 20px 0 3px; }
.sig-label { font-size: 7.5px; color: #888; }
.sig-row { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.total-row { display: flex; justify-content: space-between; padding: 3px 0; font-size: 9px; border-bottom: 1px solid #eee; }
.total-row.brutto { font-size: 12px; font-weight: 800; border-top: 2px solid ${t.titleColor}; border-bottom: none; padding-top: 5px; margin-top: 2px; }
.divider { border-top: 1px solid ${t.rule}; margin: 8px 0; }
.lablap { font-size: 7.5px; color: #777; line-height: 1.55; }
.gdpr-title { font-size: 7.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 1px; color: ${t.secColor}; margin-bottom: 3px; }
.gdpr-text { font-size: 7.5px; color: #888; line-height: 1.6; }
.gdpr-sig { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-top: 8px; }
@media print { body { background: #fff !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
`.trim()
}

function renderHeader(layout: MunkalapLayout, d: MunkalapData): string {
  const s = d.szerviz
  let logo = ''
  if (s.logoUrl) {
    logo = `<img class="logo" src="${esc(s.logoUrl)}" alt="logó" />`
  } else if (s.logoScanUrl && s.logoCrop) {
    const c = s.logoCrop
    logo = `<div style="width:80px;height:28px;overflow:hidden;position:relative;margin-bottom:4px">
      <img src="${esc(s.logoScanUrl)}" alt="logó" style="position:absolute;width:${100 / (c.w / 100) * 100}%;left:-${c.x / c.w * 100}%;top:-${c.y / c.h * 100}%;max-width:none" /></div>`
  }
  const left = `<div class="header-left">${logo}
    <div class="szerviz-nev">${esc(s.nev)}</div>
    ${layout.header.mutatCim && s.cim ? `<div>${esc(s.cim)}</div>` : ''}
    <div>${[s.tel, s.email].filter(Boolean).map(esc).join(' &nbsp;·&nbsp; ')}</div>
    ${layout.header.mutatAdoszam && s.adoszam ? `<div style="color:#888">Adószám: ${esc(s.adoszam)}</div>` : ''}
    ${layout.header.mutatWeb && s.web ? `<div style="color:#888">${esc(s.web)}</div>` : ''}
  </div>`
  const center = `<div class="header-center"><div class="title">MUNKALAP</div><span class="title-line"></span></div>`
  const right = `<div class="header-right">
    <div class="sorszam">№ ${esc(d.doc.sorszam)}</div>
    <div>Kelt: ${esc(d.doc.kelt)}</div>
    ${d.doc.ugyfelNev ? `<div class="ugyfelnev">${esc(d.doc.ugyfelNev)}</div>` : ''}
    ${d.doc.ugyfelTel ? `<div>${esc(d.doc.ugyfelTel)}</div>` : ''}
    ${d.doc.ugyfelEmail ? `<div>${esc(d.doc.ugyfelEmail)}</div>` : ''}
  </div>`
  return `<div class="header">${left}${center}${right}</div>`
}

function renderJarmu(mezok: VehicleFieldId[], d: MunkalapData): string {
  const rows = mezok.map(m => {
    const v = d.jarmu[m] ?? ''
    return `<div class="data-row"><span class="data-label">${esc(VEHICLE_FIELD_LABELS[m])}:</span>
      <span class="data-value ${v ? '' : 'empty'}">${esc(v) || '&nbsp;'}</span></div>`
  }).join('')
  return `<div class="block"><div class="sec">Gépjármű adatai</div><div class="data-grid">${rows}</div></div>`
}

function renderMunkak(oszlopok: WorkColId[], d: MunkalapData): string {
  const cols = oszlopok.length ? oszlopok : ['idx', 'megnevezes', 'mennyiseg', 'egysegar', 'osszeg'] as WorkColId[]
  const isNum = (c: WorkColId) => c === 'egysegar' || c === 'osszeg' || c === 'afa'
  const th = cols.map(c => `<th class="${isNum(c) ? 'num' : ''}"${c === 'idx' ? ' style="width:24px"' : ''}>${esc(WORK_COL_LABELS[c])}</th>`).join('')
  const body = d.rows.length
    ? d.rows.map((r, i) => `<tr>${cols.map(c => {
        if (c === 'idx') return `<td class="idx">${i + 1}.</td>`
        if (c === 'megnevezes') return `<td>${esc(r.megnevezes)}</td>`
        if (c === 'mennyiseg') return `<td>${esc(r.mennyiseg)}</td>`
        if (c === 'egysegar') return `<td class="num">${esc(r.egysegar)}</td>`
        if (c === 'afa') return `<td class="num">${esc(r.afa)}</td>`
        return `<td class="num">${esc(r.osszeg)}</td>`
      }).join('')}</tr>`).join('')
    : [1, 2, 3].map(i => `<tr>${cols.map(c => c === 'idx' ? `<td class="idx">${i}.</td>` : '<td>&nbsp;</td>').join('')}</tr>`).join('')
  return `<div class="block"><div class="sec">Elvégzett munkák / Felhasznált anyagok</div>
    <table><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></div>`
}

function renderChecklist(d: MunkalapData): string {
  if (!d.checklist.length) return ''
  const items = d.checklist.map(t => {
    const cb = t.allapot === 'ok' ? 'ok' : t.allapot === 'hiba' ? 'hiba' : ''
    return `<div class="check-item"><span class="checkbox ${cb}"></span><div>
      <span class="check-label">${esc(t.szoveg)}</span>${t.kotelezo ? '<span class="check-kotelezo">*kötelező</span>' : ''}
      ${t.megjegyzes ? `<div class="check-megjegyzes">${esc(t.megjegyzes)}</div>` : ''}</div></div>`
  }).join('')
  const star = d.checklist.some(t => t.kotelezo) ? `<div style="font-size:7.5px;color:#dc2626;margin-top:5px">* A csillaggal jelölt tételek kötelező ellenőrzési pontok.</div>` : ''
  return `<div class="block"><div class="sec">Kötelező ellenőrzési lista${d.checklistNev ? ` &mdash; ${esc(d.checklistNev)}` : ''}</div>
    <div class="checklist-grid">${items}</div>${star}</div>`
}

function renderOsszesitesEsAlairas(layout: MunkalapLayout, d: MunkalapData, sectionIds: Set<string>): string {
  const mutatAfa = (() => {
    const s = layout.sections.find(x => x.id === 'osszesites')
    return s && s.id === 'osszesites' ? s.mutatAfa : true
  })()
  const totals = sectionIds.has('osszesites') ? `<div class="totals">
    ${d.totals && mutatAfa ? `<div class="total-row"><span>Nettó:</span><b>${esc(d.totals.netto)}</b></div>
    <div class="total-row"><span>ÁFA (27%):</span><b>${esc(d.totals.afa)}</b></div>` : ''}
    <div class="total-row brutto"><span>Fizetendő:</span><span>${d.totals ? esc(d.totals.brutto) : '____________ Ft'}</span></div></div>` : '<div></div>'
  const sig = sectionIds.has('alairas') ? `<div class="sig-row">
    <div class="sig-box"><div class="sig-line"></div><div class="sig-label">${esc(layout.texts.szervizAlairasCimke)} &nbsp;&nbsp; (dátum, aláírás)</div></div>
    <div class="sig-box"><div class="sig-line"></div><div class="sig-label">${esc(layout.texts.ugyfelAlairasCimke)} &nbsp;&nbsp; (dátum, aláírás)</div></div></div>` : '<div></div>'
  if (!sectionIds.has('osszesites') && !sectionIds.has('alairas')) return ''
  return `<div class="bottom-grid"><div>${sig}</div>${totals}</div>`
}

/** Layout + adat → { css, bodyHtml }. Tiszta, izomorf (kliens és szerver oldalon is fut). */
export function renderMunkalap(layout: MunkalapLayout, d: MunkalapData): { css: string; bodyHtml: string } {
  const t = tokensFor(layout)
  const enabled = layout.sections.filter(s => s.enabled)
  const sectionIds = new Set(enabled.map(s => s.id))
  let body = renderHeader(layout, d)
  for (const s of enabled) {
    if (s.id === 'jarmu') body += renderJarmu(s.mezok, d)
    else if (s.id === 'munkak') body += renderMunkak(s.oszlopok, d)
    else if (s.id === 'checklist') body += renderChecklist(d)
    // osszesites + alairas alább, egy közös bottom-grid blokkban
  }
  body += renderOsszesitesEsAlairas(layout, d, sectionIds)
  if (layout.texts.lablec) body += `<div class="divider"></div><div class="lablap">${esc(layout.texts.lablec)}</div>`
  if (layout.texts.jotallas) body += `<div class="lablap" style="margin-top:3px">${esc(layout.texts.jotallas)}</div>`
  if (d.szerviz.szamlaszam && layout.header.mutatSzamlaszam) body += `<div style="font-size:7.5px;color:#aaa;margin-top:3px">Bankszámlaszám: ${esc(d.szerviz.szamlaszam)}</div>`
  const gdpr = layout.texts.gdpr.replace(/\{szerviz\}/g, d.szerviz.nev || 'szerviz')
  body += `<div class="divider"></div><div class="gdpr"><div class="gdpr-title">Adatvédelmi nyilatkozat (GDPR)</div>
    <div class="gdpr-text">${esc(gdpr)}</div>
    <div class="gdpr-sig"><div class="sig-box"><div class="sig-line"></div><div class="sig-label">Ügyfél aláírása &nbsp;&nbsp; (dátum)</div></div><div></div></div></div>`
  return { css: buildCss(t), bodyHtml: `<div class="doc">${body}</div>` }
}

/** Teljes, nyomtatható HTML dokumentum (a print route ezt adja vissza). */
export function renderMunkalapDocument(layout: MunkalapLayout, d: MunkalapData): string {
  const { css, bodyHtml } = renderMunkalap(layout, d)
  return `<!DOCTYPE html>
<html lang="hu"><head><meta charset="UTF-8" /><meta name="color-scheme" content="light" />
<title>Munkalap ${esc(d.doc.sorszam)}</title><style>${css}</style></head>
<body onload="window.focus(); setTimeout(function(){ window.print(); }, 250);">${bodyHtml}</body></html>`
}
