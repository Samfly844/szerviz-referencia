-- MFA (TOTP) — opt-in kétfaktoros hitelesítés a User-en

ALTER TABLE "User" ADD COLUMN "totpSecret" TEXT;
ALTER TABLE "User" ADD COLUMN "totpEnabledAt" TIMESTAMP(3);
