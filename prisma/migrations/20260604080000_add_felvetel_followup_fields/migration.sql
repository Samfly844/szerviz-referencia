-- Ajánlat-követés (follow-up automatizáció) mezők a Felvetel táblára
ALTER TABLE "Felvetel" ADD COLUMN "kuldesDatum" TIMESTAMP(3);
ALTER TABLE "Felvetel" ADD COLUMN "kovetesSzamlalo" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Felvetel" ADD COLUMN "utolsoKovetesDatum" TIMESTAMP(3);
