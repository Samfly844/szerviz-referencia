-- AlterTable: új attribúciós mezők (nullable) a 4 tranzakciós táblán
ALTER TABLE "Appointment" ADD COLUMN     "createdById" TEXT,
                          ADD COLUMN     "createdByName" TEXT;
ALTER TABLE "Felvetel"    ADD COLUMN     "createdById" TEXT,
                          ADD COLUMN     "createdByName" TEXT;
ALTER TABLE "Ajanlat"     ADD COLUMN     "createdById" TEXT,
                          ADD COLUMN     "createdByName" TEXT;
ALTER TABLE "Szamla"      ADD COLUMN     "createdById" TEXT,
                          ADD COLUMN     "createdByName" TEXT;

-- 1) Attribúció kitöltése a meglévő sorokon: a jelenlegi (létrehozó) user neve/emailje.
--    Ez teszi tartóssá az attribúciót (snapshot), és MEGELŐZI a 2) átkötést.
UPDATE "Appointment" a SET "createdById" = a."userId", "createdByName" = COALESCE(u.name, u.email)
  FROM "User" u WHERE u.id = a."userId" AND a."createdById" IS NULL;
UPDATE "Felvetel" f SET "createdById" = f."userId", "createdByName" = COALESCE(u.name, u.email)
  FROM "User" u WHERE u.id = f."userId" AND f."createdById" IS NULL;
UPDATE "Ajanlat" x SET "createdById" = x."userId", "createdByName" = COALESCE(u.name, u.email)
  FROM "User" u WHERE u.id = x."userId" AND x."createdById" IS NULL;
UPDATE "Szamla" s SET "createdById" = s."userId", "createdByName" = COALESCE(u.name, u.email)
  FROM "User" u WHERE u.id = s."userId" AND s."createdById" IS NULL;

-- 2) Időpont/felvétel: munkatárs által létrehozott rekordok átkötése a tulajdonoshoz
--    (scope-helyreállítás, hogy a workshop minden tagja lássa). Az 1) MÁR rögzítette a valódi
--    létrehozót, így az átkötés nem veszít attribúciót.
UPDATE "Appointment" a SET "userId" = u."workshopId"
  FROM "User" u WHERE a."userId" = u.id AND u.role <> 'OWNER' AND u."workshopId" IS NOT NULL;
UPDATE "Felvetel" f SET "userId" = u."workshopId"
  FROM "User" u WHERE f."userId" = u.id AND u.role <> 'OWNER' AND u."workshopId" IS NOT NULL;
