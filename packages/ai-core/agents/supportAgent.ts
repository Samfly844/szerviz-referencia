// Support agent: FAQ-alapú ügyfélszolgálati AI-válasz.
// A meglévő Faq modellre épül (nincs új DB-séma). Env-gated: ANTHROPIC_API_KEY
// vagy releváns FAQ híján emberi ügyintézőhöz eszkalál (escalate=true).

import { complete, isAiConfigured, AI_MODEL } from '@/packages/ai-core/client'

export interface FaqEntry {
  kerdes: string
  valasz: string
}

export interface SupportAnswer {
  reply: string
  escalate: boolean // true → emberi ügyintézőhöz kell továbbítani
}

const SYSTEM = [
  'Te a Szerviz VideoCheck ügyfélszolgálati asszisztense vagy.',
  'KIZÁRÓLAG a megadott GYIK-ek alapján válaszolj: tömören, magyarul, udvariasan.',
  'Soha ne találj ki információt. Ha a GYIK-ek nem fedik le a kérdést, jelezd, hogy emberhez továbbítod.',
].join(' ')

/**
 * Ügyfélszolgálati válasz a FAQ-k alapján. Ha az AI nincs konfigurálva, nincs FAQ,
 * vagy a modell nem talál választ → escalate=true (emberi ügyintéző).
 */
export async function answerSupportQuestion(message: string, faqs: FaqEntry[]): Promise<SupportAnswer> {
  const q = message.trim()
  if (!q) return { reply: 'Kérlek, írd le a kérdésed.', escalate: false }

  if (!isAiConfigured() || faqs.length === 0) {
    return {
      reply: 'Jelenleg nem tudok automatikus választ adni. Továbbítom a kérdésed munkatársunknak.',
      escalate: true,
    }
  }

  const faqBlock = faqs.map((f, i) => `${i + 1}. K: ${f.kerdes}\n   V: ${f.valasz}`).join('\n')
  const prompt = [
    'GYIK:',
    faqBlock,
    '',
    `Ügyfél kérdése: "${q}"`,
    '',
    'Ha a GYIK-ek alapján megválaszolható, adj rövid, közvetlen választ.',
    'Ha NEM válaszolható meg belőlük, a teljes válaszod pontosan ennyi legyen: NINCS_VALASZ',
  ].join('\n')

  const raw = await complete({ system: SYSTEM, prompt, model: AI_MODEL.fast, maxTokens: 500 })

  if (raw.includes('NINCS_VALASZ')) {
    return {
      reply: 'Erre nem találtam választ a GYIK-ben — továbbítom munkatársunknak, és hamarosan jelentkezünk.',
      escalate: true,
    }
  }
  return { reply: raw, escalate: false }
}
