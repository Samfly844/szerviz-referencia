-- Ügyfél tételenkénti ajánlat-választás (részleges elfogadás) — ajanlat_selection
-- Mind nullable → additív, NEM destruktív; nincs adatvesztés a meglévő ajánlatokon.
-- A statusz='RESZBEN_ELFOGADVA' új érték a String mezőn (nincs enum, séma-változás nélkül).

ALTER TABLE "Ajanlat" ADD COLUMN "alairo" TEXT;
ALTER TABLE "Ajanlat" ADD COLUMN "valasztottTetelek" TEXT;
ALTER TABLE "Ajanlat" ADD COLUMN "elfogadottNetto" DECIMAL(12,2);
ALTER TABLE "Ajanlat" ADD COLUMN "elfogadottBrutto" DECIMAL(12,2);
