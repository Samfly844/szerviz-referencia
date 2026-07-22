import { z } from 'zod'

/**
 * A munkalap-nyomtatás POST body sémája.
 * Közös forrás a route handler és a unit teszt között, hogy ne driftelhessenek szét.
 * A sor-mezők szövegesek (a kliens szabadon szerkeszti, formázott "5 000 Ft" stb.).
 */
export const MunkalapRowSchema = z.object({
  megnevezes: z.string(),
  mennyiseg: z.string(),
  egysegar: z.string(),
  afa: z.string(),
  osszeg: z.string(),
})

export const PrintBodySchema = z.object({
  sorszam: z.string().optional().default(''),
  rows: z.array(MunkalapRowSchema).max(100),
})

export type PrintBody = z.infer<typeof PrintBodySchema>
