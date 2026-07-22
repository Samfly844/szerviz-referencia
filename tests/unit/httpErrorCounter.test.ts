import { describe, test, expect, beforeEach } from 'vitest'
import { recordUncaughtError, getUncaughtErrorCounts } from '../../lib/observability/httpErrorCounter'

// 3A (ws2-coverage-audit.md): instrumentation.ts onRequestError → in-memory crash-számláló.
describe('httpErrorCounter', () => {
  beforeEach(() => {
    // A modul a globalThis-en tárolt Map-re tart REFERENCIÁT (import-időben rögzítve) —
    // ezért nem cserélhetjük ki, csak ürítjük ugyanazt a példányt.
    const store = (globalThis as unknown as { __httpUncaughtErrors?: Map<string, number> }).__httpUncaughtErrors
    store?.clear()
  })

  test('első hívás után 1 a runtime-hoz tartozó számláló', () => {
    recordUncaughtError('nodejs')
    expect(getUncaughtErrorCounts()).toEqual([{ runtime: 'nodejs', count: 1 }])
  })

  test('ismételt hívás additív, runtime-onként külön kulcs', () => {
    recordUncaughtError('nodejs')
    recordUncaughtError('nodejs')
    recordUncaughtError('edge')
    const counts = getUncaughtErrorCounts()
    expect(counts).toContainEqual({ runtime: 'nodejs', count: 2 })
    expect(counts).toContainEqual({ runtime: 'edge', count: 1 })
  })
})
