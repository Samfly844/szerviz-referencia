// Type-safe, folyamaton belüli (in-memory) event-bus az automation-engine számára.
// A Redis/BullMQ-alapú perzisztens queue (backlog task 3-4) ezt később kiegészíti/leváltja,
// de az emit/subscribe API stabil marad, így az agentek nem törnek.

/**
 * A rendszer eseményei és payload-jaik. Új agent-hez itt vegyél fel eseményt,
 * így a subscribe/emit végpontok típus-ellenőrzöttek maradnak.
 */
export interface EventRegistry {
  'felvetel.created': { felvetelId: string; userId: string; tipus: string }
  'felvetel.sent': { felvetelId: string; ugyfelEmail: string | null }
  'ugyfel.replied': { felvetelId: string; statusz: string }
  'appointment.created': { appointmentId: string; userId: string }
  'support.ticket.opened': { ticketId: string; userId: string; message: string }
}

export type EventName = keyof EventRegistry
export type EventPayload<E extends EventName> = EventRegistry[E]
export type EventHandler<E extends EventName> = (payload: EventPayload<E>) => void | Promise<void>

type AnyHandler = (payload: unknown) => void | Promise<void>

class EventBus {
  private handlers = new Map<EventName, Set<AnyHandler>>()

  /** Feliratkozás egy eseményre. Visszaadja a leiratkozó függvényt. */
  subscribe<E extends EventName>(event: E, handler: EventHandler<E>): () => void {
    let set = this.handlers.get(event)
    if (!set) {
      set = new Set<AnyHandler>()
      this.handlers.set(event, set)
    }
    set.add(handler as AnyHandler)
    return () => {
      set!.delete(handler as AnyHandler)
    }
  }

  /** Esemény kibocsátása. A handlerek párhuzamosan futnak; egy handler hibája nem buktatja a többit. */
  async emit<E extends EventName>(event: E, payload: EventPayload<E>): Promise<void> {
    const set = this.handlers.get(event)
    if (!set || set.size === 0) return
    await Promise.all(
      [...set].map(async (h) => {
        try {
          await h(payload)
        } catch (err) {
          console.error(`[eventBus] handler hiba "${event}" eseménynél:`, err)
        }
      }),
    )
  }
}

// Folyamat-szintű singleton, globalThis-en tárolva (a Next.js dev hot-reload túléléséhez,
// a lib/prisma.ts mintájára), hogy ne duplikálódjanak a feliratkozások.
const g = globalThis as unknown as { __automationEventBus?: EventBus }
export const eventBus = g.__automationEventBus ?? (g.__automationEventBus = new EventBus())
