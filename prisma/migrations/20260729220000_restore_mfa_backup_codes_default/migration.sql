-- Visszaállítja a User.mfaBackupCodes oszlop DEFAULT-ját.
--
-- A 20260615120000_mfa_sms_backup migráció így hozta létre az oszlopot:
--   ADD COLUMN "mfaBackupCodes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[]
-- majd a 20260705133109_add_mfa_setup_requested migráció eldobta a DEFAULT-ot,
-- miközben az oszlop NOT NULL maradt. A schema.prisma-ban sem volt @default([]),
-- így a Prisma Client NULL-t küldött minden user.create()-nél, ami nem adta meg
-- explicit a mezőt — ez P2011 NOT NULL sértéssel elhasalt. Érintett volt a
-- regisztráció (/api/auth/register → HTTP 500) és az E2E teszt-setup is.

ALTER TABLE "User" ALTER COLUMN "mfaBackupCodes" SET DEFAULT ARRAY[]::TEXT[];
