-- Egyszer használatos script: egy meglévő felhasználót SUPERADMIN-ná léptet.
-- Futtatás Neon DB-ben pszql-en vagy az online query editorban.
--
-- ELŐFELTÉTEL:
-- 1) A felhasználó már létezik a User táblában (pl. saját regisztrált fiókoddal).
-- 2) Az ADMIN_EMAILS env változót Fly secrets-ben beállítottad ugyanezzel az email-lel:
--    fly secrets set ADMIN_EMAILS=admin@pelda.hu
--    (több admin esetén vesszővel: fly secrets set ADMIN_EMAILS="a@x.hu,b@y.hu")
--
-- Ezt a két feltételt mindkét oldalon teljesíteni kell — egyik önmagában NEM elég
-- az admin belépéshez (kettős védelem, lásd lib/adminAuth.ts).

UPDATE "User"
SET "role" = 'SUPERADMIN'
WHERE "email" = '__IDE_AZ_EMAIL__';

-- Ellenőrzés:
SELECT "id", "email", "role", "deactivatedAt"
FROM "User"
WHERE "email" = '__IDE_AZ_EMAIL__';
