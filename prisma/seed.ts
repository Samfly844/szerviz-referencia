import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

const INITIAL_FAQS = [
  { kerdes: 'Mi történik a próbaidőszak után?', valasz: 'Ha nem aktivál csomagot, a hozzáférése megszűnik. Az adatai megmaradnak 30 napig.', sorrend: 0 },
  { kerdes: 'Bármikor lemondhatom az előfizetést?', valasz: 'Igen, bármikor lemondható. A számlázási időszak végéig megmarad a hozzáférés.', sorrend: 1 },
  { kerdes: 'Lehet csomagot váltani?', valasz: 'Igen, bármikor válthat magasabb vagy alacsonyabb csomagra.', sorrend: 2 },
  { kerdes: 'Milyen fizetési módok elfogadottak?', valasz: 'Bankkártya (Visa, Mastercard, AMEX) és SEPA átutalás. A Stripe kezeli a fizetéseket.', sorrend: 3 },
]

async function main() {
  const existing = await prisma.faq.count()
  if (existing > 0) {
    console.log(`FAQ-k már léteznek (${existing} db), seed kihagyva.`)
    return
  }
  for (const faq of INITIAL_FAQS) {
    await prisma.faq.create({ data: faq })
  }
  console.log(`${INITIAL_FAQS.length} FAQ sikeresen létrehozva.`)
}

main()
  .catch(e => { console.error(e); process.exit(1) })
  .finally(() => prisma.$disconnect())
