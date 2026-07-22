// In-memory el nem kapott hiba-számláló — az `instrumentation.ts` hivatalos Next.js 15
// `onRequestError` hook-jából táplálva (ws2-coverage-audit.md 3A rész).
//
// FONTOS KORLÁT (dokumentált, nem hallgatólagos): ez csak a ténylegesen DOBOTT/el nem
// kapott kivételeket fogja be — a kódbázis domináns mintája (explicit
// `NextResponse.json({error}, {status:5xx})` egy catch-blokkban) ebbe NEM esik bele.
// Ezért "crash-ráta", NEM teljes "5xx-ráta" — lásd a metrika nevét (`http_uncaught_errors_total`,
// nem `http_5xx_total`).
//
// [FELTÉTELEZÉS] a `runtime="edge"` számláló csak akkor lesz látható a `/api/metrics`
// (Node-runtime) route-ból, ha a Fly.io self-hosted (`next start`) deploy az Edge-sandbox
// futtatáshoz TÉNYLEGESEN ugyanazt a `globalThis`-t használja, mint a Node-folyamat — ezt
// ez a kör NEM tudta élesben megerősíteni. Ha nem oszcstott, a `runtime="edge"` metrika
// mindig 0 marad (nem regresszió — ma sincs edge-hiba-láthatóság — de nem is bizonyítottan
// működik). WS2.3-nak élesben ellenőrizendő.

type Runtime = 'nodejs' | 'edge'

const globalForHttpErrors = globalThis as typeof globalThis & {
  __httpUncaughtErrors?: Map<Runtime, number>
}

const store = globalForHttpErrors.__httpUncaughtErrors ?? new Map<Runtime, number>()
globalForHttpErrors.__httpUncaughtErrors = store

export function recordUncaughtError(runtime: Runtime): void {
  store.set(runtime, (store.get(runtime) ?? 0) + 1)
}

export interface UncaughtErrorCount {
  runtime: Runtime
  count: number
}

export function getUncaughtErrorCounts(): UncaughtErrorCount[] {
  return Array.from(store.entries()).map(([runtime, count]) => ({ runtime, count }))
}
