// AI-core: a Claude (Anthropic) integráció egyetlen belépési pontja.
// Minden agent ezen keresztül hív AI-t — env-gated, így ANTHROPIC_API_KEY nélkül
// nem omlik össze, csak inaktív marad (isAiConfigured() === false).

import Anthropic from '@anthropic-ai/sdk'

let client: Anthropic | null = null

/** Be van-e állítva az AI? Az agentek ezzel ellenőriznek, mielőtt AI-t hívnának. */
export function isAiConfigured(): boolean {
  return !!process.env.ANTHROPIC_API_KEY
}

/**
 * Lazy singleton Anthropic kliens. Dob, ha nincs kulcs — hívás előtt
 * ellenőrizz isAiConfigured()-del (vagy kapd el a hibát).
 */
export function getAiClient(): Anthropic {
  if (!client) {
    const apiKey = process.env.ANTHROPIC_API_KEY
    if (!apiKey) {
      throw new Error('ANTHROPIC_API_KEY nincs beállítva — az AI funkciók inaktívak.')
    }
    client = new Anthropic({ apiKey })
  }
  return client
}

/** Modellek szerepkör szerint (gyors/olcsó vs. okos). */
export const AI_MODEL = {
  fast: 'claude-haiku-4-5-20251001',
  smart: 'claude-opus-4-7',
} as const

/**
 * Egyszerű szöveg-completion: prompt → szöveg válasz.
 * Strukturáltabb (tool-use, vision) hívásokhoz az agentek közvetlenül a getAiClient()-et használják.
 */
export async function complete(opts: {
  prompt: string
  system?: string
  model?: string
  maxTokens?: number
}): Promise<string> {
  const res = await getAiClient().messages.create({
    model: opts.model ?? AI_MODEL.fast,
    max_tokens: opts.maxTokens ?? 1024,
    ...(opts.system ? { system: opts.system } : {}),
    messages: [{ role: 'user', content: opts.prompt }],
  })
  return res.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('')
    .trim()
}
