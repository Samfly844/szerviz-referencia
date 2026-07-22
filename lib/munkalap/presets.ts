import type { MunkalapLayout, VehicleFieldId } from './schema'
import { DEFAULT_SECTIONS, KLASSZIKUS_DEFAULT_TEXTS } from './schema'

/** Egyetlen alapértelmezett munkalap-layout (accent-színt alkalmazó egységes stílus). */
export function defaultLayout(): MunkalapLayout {
  return {
    version: 1,
    style: { accentSzin: '#111111', surusege: 'normal' },
    header: { cegnevPozicio: 'bal', mutatCim: true, mutatAdoszam: true, mutatSzamlaszam: true, mutatWeb: true },
    sections: JSON.parse(JSON.stringify(DEFAULT_SECTIONS)),
    texts: { ...KLASSZIKUS_DEFAULT_TEXTS },
  }
}

/** A jelenlegi workshopConfig-alapú viselkedés reprodukálása klasszikus layoutként (visszafelé kompatibilitás). */
export function klasszikusFromConfig(cfg: {
  printFields?: { evjarat?: boolean; km_ora?: boolean; alvaz?: boolean; uzemanyag?: boolean; szin?: boolean }
  labljegyzet?: string; adoszam?: string; szamlaszam?: string; cim?: string; web?: string
}): MunkalapLayout {
  const l = defaultLayout()
  const pf = cfg.printFields ?? {}
  const mezok: VehicleFieldId[] = ['rendszam', 'marka_tipus']
  if (pf.evjarat !== false) mezok.push('evjarat')
  if (pf.km_ora !== false) mezok.push('km_ora')
  if (pf.alvaz !== false) mezok.push('alvaz')
  if (pf.uzemanyag === true) mezok.push('uzemanyag')
  if (pf.szin === true) mezok.push('szin')
  const jarmu = l.sections.find(s => s.id === 'jarmu')
  if (jarmu && jarmu.id === 'jarmu') jarmu.mezok = mezok
  l.header.mutatCim = !!cfg.cim
  l.header.mutatAdoszam = !!cfg.adoszam
  l.header.mutatSzamlaszam = !!cfg.szamlaszam
  l.header.mutatWeb = !!cfg.web
  l.texts.lablec = cfg.labljegyzet ?? ''
  return l
}
