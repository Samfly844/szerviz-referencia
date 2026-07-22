import { describe, test, expect } from 'vitest'
import {
  trackerStateFor,
  isClosedStatus,
  CLOSED_STATUSES,
  TRACKER_STEPS,
  pickActiveFelvetel,
  isNotifiableStatusTransition,
  NOTIFIABLE_STATUSES,
} from '@/lib/felvetelStatus'
// A buildFelvetelReadySms dedikalt tartalmi tesztje SZANDEKOSAN itt van, nem a
// tests/unit/felvetelek-status-notification.test.ts-ben: az utobbi globalisan
// mockolja a '@/lib/sms' modult (buildFelvetelReadySms -> fix 'uzenet' stub),
// igy ott a VALODI builder-fuggveny visszaterteset nem lehetne mockolatlanul
// asszertalni. Ez a fajl nem mockol semmit, tiszta pure-function tesztekhez.
import { buildFelvetelReadySms } from '@/lib/sms'

describe('TRACKER_STEPS', () => {
  test('4 fo allomas, sorrendben', () => {
    expect(TRACKER_STEPS).toEqual(['Beérkezett', 'Diagnosztika', 'Javítás', 'Átvehető'])
  })
})

describe('trackerStateFor', () => {
  test.each([
    ['uj', 1],
    ['beerkezett', 1],
    ['elemzett', 1],
    ['kikulve', 1],
    ['elfogadva', 1],
    ['diagnosztika', 2],
    ['alkatreszre_var', 2],
    ['javitas', 3],
    ['teszt', 3],
    ['atveheto', 4],
  ] as const)('%s -> %i. allomas, nem kesz, nem elutasitott', (statusz, step) => {
    expect(trackerStateFor(statusz)).toEqual({ step, done: false, rejected: false })
  })

  test('szamlazott -> minden allomas kesz', () => {
    expect(trackerStateFor('szamlazott')).toEqual({ step: 4, done: true, rejected: false })
  })

  test('elutasitva -> rejected, tracker helyett jelzes', () => {
    expect(trackerStateFor('elutasitva')).toEqual({ step: 1, done: false, rejected: true })
  })

  test('ismeretlen statusz -> biztonsagos alapertek (1. allomas)', () => {
    expect(trackerStateFor('barmi_mas')).toEqual({ step: 1, done: false, rejected: false })
  })
})

describe('isClosedStatus', () => {
  test('szamlazott es elutasitva lezart', () => {
    expect(isClosedStatus('szamlazott')).toBe(true)
    expect(isClosedStatus('elutasitva')).toBe(true)
  })

  test('aktiv statuszok nem lezartak', () => {
    for (const s of ['uj', 'beerkezett', 'diagnosztika', 'javitas', 'teszt', 'atveheto', 'kikulve', 'elfogadva']) {
      expect(isClosedStatus(s)).toBe(false)
    }
  })

  test('CLOSED_STATUSES konzisztens az isClosedStatus-szal', () => {
    for (const s of CLOSED_STATUSES) expect(isClosedStatus(s)).toBe(true)
  })
})

describe('pickActiveFelvetel', () => {
  test('ures tomb -> null', () => {
    expect(pickActiveFelvetel([])).toBeNull()
  })

  test('mind lezart (szamlazott/elutasitva) -> null', () => {
    const felvetelek = [{ id: '1', statusz: 'szamlazott' }, { id: '2', statusz: 'elutasitva' }]
    expect(pickActiveFelvetel(felvetelek)).toBeNull()
  })

  test('az elso nem-lezart elemet adja vissza (createdAt szerint csokkeno bemenet)', () => {
    const felvetelek = [
      { id: '1', statusz: 'szamlazott' },
      { id: '2', statusz: 'javitas' },
      { id: '3', statusz: 'uj' },
    ]
    expect(pickActiveFelvetel(felvetelek)).toEqual({ id: '2', statusz: 'javitas' })
  })

  test('ha az elso elem mar aktiv, azt adja vissza', () => {
    const felvetelek = [
      { id: '1', statusz: 'beerkezett' },
      { id: '2', statusz: 'szamlazott' },
    ]
    expect(pickActiveFelvetel(felvetelek)).toEqual({ id: '1', statusz: 'beerkezett' })
  })
})

describe('NOTIFIABLE_STATUSES', () => {
  test('csak az atveheto a megerositett kulcsallomas', () => {
    expect(NOTIFIABLE_STATUSES).toEqual(['atveheto'])
  })
})

describe('isNotifiableStatusTransition', () => {
  test('barmi -> atveheto: ertesitendo', () => {
    expect(isNotifiableStatusTransition('javitas', 'atveheto')).toBe(true)
    expect(isNotifiableStatusTransition('beerkezett', 'atveheto')).toBe(true)
  })
  test('atveheto -> atveheto (no-op): nem ertesitendo', () => {
    expect(isNotifiableStatusTransition('atveheto', 'atveheto')).toBe(false)
  })
  test('barmi -> nem-kulcsallomas: nem ertesitendo', () => {
    expect(isNotifiableStatusTransition('beerkezett', 'javitas')).toBe(false)
    expect(isNotifiableStatusTransition('atveheto', 'szamlazott')).toBe(false)
  })
})

describe('buildFelvetelReadySms', () => {
  test('pontos szoveg: egyertelmuen "elkeszult, atveheto" uzenet (nem a korabbi, ellentmondo scaffolding-szoveg)', () => {
    const uzenet = buildFelvetelReadySms({
      ugyfelNev: 'Teszt Elek',
      rendszam: 'ABC-123',
      szervizNev: 'Teszt Szerviz Kft',
    })
    expect(uzenet).toBe('Kedves Teszt Elek! A ABC-123 rendszamu jarmuve elkeszult, atveheto. Teszt Szerviz Kft')
  })
})
