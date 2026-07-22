-- Mobil API token keményítés (H1/H2) + Stripe idempotencia (H3)

-- pgcrypto a meglévő nyers tokenek hash-eléséhez (digest)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1) Új oszlopok az ApiToken-en
ALTER TABLE "ApiToken" ADD COLUMN     "tokenHash" TEXT;
ALTER TABLE "ApiToken" ADD COLUMN     "deviceId" TEXT;
ALTER TABLE "ApiToken" ADD COLUMN     "platform" TEXT NOT NULL DEFAULT 'mobilapp';
ALTER TABLE "ApiToken" ADD COLUMN     "expiresAt" TIMESTAMP(3);
ALTER TABLE "ApiToken" ADD COLUMN     "lastUsedAt" TIMESTAMP(3);

-- 2) Meglévő nyers tokenek backfill-elése hashre (a kliensek nem esnek ki:
--    a beküldött nyers token SHA-256-ja megegyezik a backfillelt hash-sel),
--    és 90 napos lejárat beállítása mostantól.
UPDATE "ApiToken"
SET "tokenHash" = encode(digest("token", 'sha256'), 'hex'),
    "expiresAt" = NOW() + INTERVAL '90 days'
WHERE "tokenHash" IS NULL;

-- 3) A nyers token oszlop és egyedi indexe eldobása (plaintext megszüntetése nyugalomban)
DROP INDEX IF EXISTS "ApiToken_token_key";
ALTER TABLE "ApiToken" DROP COLUMN "token";

-- 4) tokenHash kötelezővé + egyedivé tétele
ALTER TABLE "ApiToken" ALTER COLUMN "tokenHash" SET NOT NULL;
CREATE UNIQUE INDEX "ApiToken_tokenHash_key" ON "ApiToken"("tokenHash");

-- 5) Stripe event idempotencia tábla
CREATE TABLE "StripeEvent" (
    "id" TEXT NOT NULL,
    "type" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StripeEvent_pkey" PRIMARY KEY ("id")
);
