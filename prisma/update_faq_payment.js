const { PrismaClient } = require('@prisma/client')
const prisma = new PrismaClient()

async function main() {
  const updated = await prisma.faq.updateMany({
    where: { kerdes: { contains: 'fizetési módok' } },
    data: {
      valasz: 'Bankkártya (Visa, Mastercard, Maestro, Revolut) és SEPA átutalás (Stripe), valamint SimplePay (OTP Bank) fizetés is elérhető.',
    },
  })
  console.log(`Frissítve: ${updated.count} FAQ`)
}

main().catch(console.error).finally(() => prisma.$disconnect())
