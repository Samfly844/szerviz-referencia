import { describe, test, it, expect } from 'vitest'
import { roleCan, roleLabel, ROLE_LABELS } from '../../lib/rbac'

describe('RBAC — szerep × action mátrix (deny-by-default)', () => {
  test('RBAC-01: MECHANIC nem kezelhet munkatársat (vertikális escalation blokk)', () => {
    expect(roleCan('MECHANIC', 'employee:manage')).toBe(false)
  })

  test('OWNER mindent megtehet (org_admin)', () => {
    expect(roleCan('OWNER', 'employee:manage')).toBe(true)
    expect(roleCan('OWNER', 'billing:manage')).toBe(true)
  })

  test('SUPERADMIN wildcard', () => {
    expect(roleCan('SUPERADMIN', 'settings:manage')).toBe(true)
  })

  // JAVÍTVA: RECEPTIONIST = Munkafelvevő, most MÁR megkapja a felvetel:write-ot
  test('RECEPTIONIST/Munkafelvevő: appointment/invoice igen, felvétel-írás IS igen', () => {
    expect(roleCan('RECEPTIONIST', 'appointment:write')).toBe(true)
    expect(roleCan('RECEPTIONIST', 'invoice:write')).toBe(true)
    expect(roleCan('RECEPTIONIST', 'felvetel:write')).toBe(true)
  })

  test('MECHANIC: felvétel-írás igen, owner-only nem', () => {
    expect(roleCan('MECHANIC', 'felvetel:write')).toBe(true)
    expect(roleCan('MECHANIC', 'billing:manage')).toBe(false)
  })

  // JAVÍTVA: felvetel:read megszűnt — VIEWER-nek minden write false
  test('VIEWER: csak olvasás (nincs write jog)', () => {
    expect(roleCan('VIEWER', 'felvetel:write')).toBe(false)
    expect(roleCan('VIEWER', 'appointment:write')).toBe(false)
  })

  // JAVÍTVA: felvetel:read megszűnt — érvényes write-actionre cserélve
  test('ismeretlen szerep → deny-by-default', () => {
    expect(roleCan('HACKER', 'felvetel:write')).toBe(false)
    expect(roleCan('', 'felvetel:write')).toBe(false)
  })
})

describe('roleCan — feature-szintű mátrix', () => {
  it('OWNER mindent megtehet', () => {
    for (const a of ['felvetel:write','appointment:write','invoice:write','ajanlat:write','alkatresz:write','auto:write','settings:manage','employee:manage','billing:manage'] as const) {
      expect(roleCan('OWNER', a)).toBe(true)
    }
  })
  it('SUPERADMIN mindent megtehet', () => {
    for (const a of ['felvetel:write','appointment:write','invoice:write','ajanlat:write','alkatresz:write','auto:write','settings:manage','employee:manage','billing:manage'] as const) {
      expect(roleCan('SUPERADMIN', a)).toBe(true)
    }
  })
  it('RECEPTIONIST (Munkafelvevő): felvetel/appointment/invoice/ajanlat/alkatresz/auto write, de nincs settings/employee/billing', () => {
    for (const a of ['felvetel:write','appointment:write','invoice:write','ajanlat:write','alkatresz:write','auto:write'] as const) {
      expect(roleCan('RECEPTIONIST', a)).toBe(true)
    }
    for (const a of ['settings:manage','employee:manage','billing:manage'] as const) {
      expect(roleCan('RECEPTIONIST', a)).toBe(false)
    }
  })
  it('MECHANIC: felvetel/ajanlat/alkatresz/auto write, de nincs appointment/invoice/settings', () => {
    for (const a of ['felvetel:write','ajanlat:write','alkatresz:write','auto:write'] as const) {
      expect(roleCan('MECHANIC', a)).toBe(true)
    }
    for (const a of ['appointment:write','invoice:write','settings:manage','employee:manage','billing:manage'] as const) {
      expect(roleCan('MECHANIC', a)).toBe(false)
    }
  })
  it('VIEWER semmilyen write-ot nem tehet', () => {
    for (const a of ['felvetel:write','appointment:write','invoice:write','ajanlat:write','alkatresz:write','auto:write','settings:manage','employee:manage','billing:manage'] as const) {
      expect(roleCan('VIEWER', a)).toBe(false)
    }
  })
  it('deny-by-default: ismeretlen szerep / action', () => {
    expect(roleCan('NINCS_ILYEN', 'felvetel:write')).toBe(false)
    // @ts-expect-error szándékosan érvénytelen action
    expect(roleCan('OWNER', 'nincs:ilyen')).toBe(true) // OWNER='*' → minden true
  })
})

describe('ROLE_LABELS / roleLabel', () => {
  it('a 4 fő szerepkör magyar címkéi (RECEPTIONIST → Munkafelvevő)', () => {
    expect(roleLabel('OWNER')).toBe('Tulajdonos')
    expect(roleLabel('RECEPTIONIST')).toBe('Munkafelvevő')
    expect(roleLabel('MECHANIC')).toBe('Szerelő')
    expect(roleLabel('VIEWER')).toBe('Megfigyelő')
  })
  it('ismeretlen szerep → a nyers kód', () => {
    expect(roleLabel('FOO')).toBe('FOO')
  })
})
