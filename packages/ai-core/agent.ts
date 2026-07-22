// AI-core: közös agent-absztrakció. Minden konkrét agent (support, videocheck, sales, …)
// ezt a szerződést valósítja meg, és az event-buszon keresztül kap munkát.

import { eventBus, type EventName, type EventPayload } from '@/packages/automation-engine/eventBus'

/** Egy agent egyetlen eseményre reagál; opcionálisan gate-elhető (csomag/feature flag). */
export interface Agent<E extends EventName = EventName> {
  /** Egyedi azonosító (logoláshoz, routinghoz). */
  name: string
  /** Melyik eseményre figyel. */
  event: E
  /**
   * Engedélyezett-e a feldolgozás (pl. Enterprise-csomag gating, ANTHROPIC_API_KEY megléte).
   * Ha hiányzik, az agent mindig fut. Ha false-t ad, a handle() kimarad.
   */
  enabled?: (payload: EventPayload<E>) => boolean | Promise<boolean>
  /** A tényleges feldolgozás. Hibája izolált (az event-bus elnyeli). */
  handle: (payload: EventPayload<E>) => void | Promise<void>
}

/**
 * Agent feliratkoztatása az event-buszra. Visszaadja a leiratkozó függvényt.
 * Az enabled() kapuőr a handle() előtt fut.
 */
export function registerAgent<E extends EventName>(agent: Agent<E>): () => void {
  return eventBus.subscribe(agent.event, async (payload) => {
    if (agent.enabled && !(await agent.enabled(payload))) return
    await agent.handle(payload)
  })
}
