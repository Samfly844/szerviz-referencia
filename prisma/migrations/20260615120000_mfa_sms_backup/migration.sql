-- SMS-alapú MFA (OTP) + tartalék (recovery) kódok a User-en (mfa_sms_backup)
-- Mind nullable vagy DEFAULT → additív, NEM destruktív; nincs adatvesztés a baseline-on.
-- Lásd: docs/MFA_SMS_BACKUP_DESIGN.md

-- SMS-alapú MFA (a TOTP mellé)
ALTER TABLE "User" ADD COLUMN "mfaSmsEnabledAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "mfaPhone" TEXT;
ALTER TABLE "User" ADD COLUMN "mfaPhoneVerifiedAt" TIMESTAMP(3);

-- Egyszeri (OTP) kód állapot — közös telefon-igazoláshoz és login-challenge-hez.
-- A hash HMAC-SHA256(pepper) (H2), sosem plaintext.
ALTER TABLE "User" ADD COLUMN "mfaOtpHash" TEXT;
ALTER TABLE "User" ADD COLUMN "mfaOtpExpiry" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "mfaOtpAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "User" ADD COLUMN "mfaOtpLastSentAt" TIMESTAMP(3);

-- Tartalék kódok — egyszer használatos, HMAC-elve; konzumálás atomi array_remove-val (H1).
ALTER TABLE "User" ADD COLUMN "mfaBackupCodes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "User" ADD COLUMN "mfaBackupCodesGeneratedAt" TIMESTAMP(3);
