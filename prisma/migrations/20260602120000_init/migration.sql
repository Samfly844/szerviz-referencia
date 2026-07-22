-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT,
    "company" TEXT,
    "phone" TEXT,
    "role" TEXT NOT NULL DEFAULT 'OWNER',
    "workshopId" TEXT,
    "szamlazzApiKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deviceFingerprint" TEXT,
    "registrationIp" TEXT,
    "passwordChangedAt" TIMESTAMP(3),
    "emailVerifiedAt" TIMESTAMP(3),
    "emailVerifyToken" TEXT,
    "emailVerifyTokenExpiry" TIMESTAMP(3),
    "passwordResetToken" TEXT,
    "passwordResetTokenExpiry" TIMESTAMP(3),
    "deactivatedAt" TIMESTAMP(3),
    "deactivatedBy" TEXT,
    "deactivatedReason" TEXT,
    "workshopConfig" TEXT,
    "bookingToken" TEXT,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeeInvite" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'MECHANIC',
    "token" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmployeeInvite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "label" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApiToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "stripeCustomerId" TEXT,
    "stripeSubscriptionId" TEXT,
    "stripePriceId" TEXT,
    "plan" TEXT NOT NULL DEFAULT 'TRIAL',
    "status" TEXT NOT NULL DEFAULT 'TRIAL',
    "trialEndsAt" TIMESTAMP(3) NOT NULL,
    "currentPeriodEnd" TIMESTAMP(3),
    "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
    "billingInterval" TEXT NOT NULL DEFAULT 'monthly',
    "stripeScheduleId" TEXT,
    "pendingPlan" TEXT,
    "pendingPlanAt" TIMESTAMP(3),
    "simplePayCardId" TEXT,
    "dataDeletesAt" TIMESTAMP(3),
    "dataPurgedAt" TIMESTAMP(3),
    "setupFeePaid" BOOLEAN NOT NULL DEFAULT false,
    "setupFeeAmount" INTEGER,
    "setupFeeChargedAt" TIMESTAMP(3),
    "onboardingStatus" TEXT NOT NULL DEFAULT 'pending',
    "onboardingStartedAt" TIMESTAMP(3),
    "onboardingCompletedAt" TIMESTAMP(3),
    "addons" JSONB,
    "lastLimitWarningAt" TIMESTAMP(3),
    "upsellStage" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SimplePayOrder" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "orderRef" TEXT NOT NULL,
    "transactionId" INTEGER,
    "plan" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "interval" TEXT NOT NULL DEFAULT 'monthly',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "cardId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SimplePayOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Felvetel" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tipus" TEXT NOT NULL DEFAULT 'videocheck',
    "rendszam" TEXT NOT NULL,
    "alvazsszam" TEXT,
    "ugyfelNev" TEXT,
    "ugyfelEmail" TEXT,
    "ugyfelTelefon" TEXT,
    "keszito" TEXT,
    "kesziteTelefon" TEXT,
    "fajlok" TEXT,
    "meretMb" INTEGER NOT NULL DEFAULT 0,
    "seruelesek" TEXT,
    "megjegyzes" TEXT,
    "belsoMegjegyzes" TEXT,
    "kategoria" TEXT,
    "checklist" TEXT,
    "statusz" TEXT NOT NULL DEFAULT 'uj',
    "ugyfelValasz" TEXT,
    "ertekeles" TEXT,
    "ajanlat" TEXT,
    "megtekintetteDatum" TIMESTAMP(3),
    "autoId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Felvetel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Auto" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rendszam" TEXT NOT NULL,
    "marka" TEXT NOT NULL,
    "tipus" TEXT NOT NULL,
    "evjarat" INTEGER,
    "muszakiLejarat" TIMESTAMP(3),
    "alvazsszam" TEXT,
    "motorkod" TEXT,
    "kmOra" INTEGER,
    "ugyfelNev" TEXT,
    "ugyfelEmail" TEXT,
    "ugyfelTelefon" TEXT,
    "megjegyzes" TEXT,
    "qrToken" TEXT NOT NULL,
    "portalToken" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Auto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Faq" (
    "id" TEXT NOT NULL,
    "kerdes" TEXT NOT NULL,
    "valasz" TEXT NOT NULL,
    "sorrend" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Faq_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkingHours" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "nap" INTEGER NOT NULL,
    "kezdes" TEXT NOT NULL DEFAULT '08:00',
    "vege" TEXT NOT NULL DEFAULT '17:00',
    "aktiv" BOOLEAN NOT NULL DEFAULT true,
    "slotPerc" INTEGER NOT NULL DEFAULT 60,

    CONSTRAINT "WorkingHours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Appointment" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "liftId" TEXT,
    "serviceTypeId" TEXT,
    "autoId" TEXT,
    "felvetelId" TEXT,
    "ugyfelNev" TEXT NOT NULL,
    "ugyfelEmail" TEXT,
    "ugyfelTelefon" TEXT,
    "rendszam" TEXT,
    "datum" TIMESTAMP(3) NOT NULL,
    "idotartamPerc" INTEGER NOT NULL DEFAULT 60,
    "statusz" TEXT NOT NULL DEFAULT 'foglalt',
    "megjegyzes" TEXT,
    "emailKikulve" BOOLEAN NOT NULL DEFAULT false,
    "reminderKikulve" BOOLEAN NOT NULL DEFAULT false,
    "forrasPublic" BOOLEAN NOT NULL DEFAULT false,
    "kezelToken" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Appointment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceType" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "nev" TEXT NOT NULL,
    "idotartamPerc" INTEGER NOT NULL DEFAULT 60,
    "szin" TEXT,
    "aktiv" BOOLEAN NOT NULL DEFAULT true,
    "sorrend" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServiceType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Lift" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "nev" TEXT NOT NULL,
    "aktiv" BOOLEAN NOT NULL DEFAULT true,
    "sorrend" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Lift_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Alkatresz" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "nev" TEXT NOT NULL,
    "cikkszam" TEXT,
    "keszlet" INTEGER NOT NULL DEFAULT 0,
    "egysegarar" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "egyseg" TEXT NOT NULL DEFAULT 'db',
    "minimumKeszlet" INTEGER NOT NULL DEFAULT 0,
    "megjegyzes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Alkatresz_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlkatreszFelhasznalat" (
    "id" TEXT NOT NULL,
    "alkatreszId" TEXT NOT NULL,
    "felvetelId" TEXT NOT NULL,
    "mennyiseg" INTEGER NOT NULL DEFAULT 1,
    "egysegarar" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AlkatreszFelhasznalat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "workshopId" TEXT,
    "actorEmail" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "details" TEXT,
    "ip" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SystemFlag" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SystemFlag_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "AdminOtp" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "consumedAt" TIMESTAMP(3),
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminOtp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Szamla" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "felvetelId" TEXT,
    "szamlaszam" TEXT,
    "externalId" TEXT,
    "ugyfelNev" TEXT NOT NULL,
    "ugyfelEmail" TEXT,
    "ugyfelCim" TEXT,
    "ugyfelAdoszam" TEXT,
    "tetelek" TEXT NOT NULL,
    "nettoOsszeg" DECIMAL(12,2) NOT NULL,
    "bruttoOsszeg" DECIMAL(12,2) NOT NULL,
    "afaKulcs" INTEGER NOT NULL DEFAULT 27,
    "statusz" TEXT NOT NULL DEFAULT 'DRAFT',
    "megjegyzes" TEXT,
    "fizetesiHatarido" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Szamla_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ajanlat" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "felvetelId" TEXT,
    "autoId" TEXT,
    "ugyfelNev" TEXT NOT NULL,
    "ugyfelEmail" TEXT,
    "ugyfelTelefon" TEXT,
    "rendszam" TEXT,
    "tetelek" TEXT NOT NULL,
    "nettoOsszeg" DECIMAL(12,2) NOT NULL,
    "bruttoOsszeg" DECIMAL(12,2) NOT NULL,
    "afaKulcs" INTEGER NOT NULL DEFAULT 27,
    "statusz" TEXT NOT NULL DEFAULT 'DRAFT',
    "ervenyesIg" TIMESTAMP(3),
    "megjegyzes" TEXT,
    "publicToken" TEXT NOT NULL,
    "elfogadasIdo" TIMESTAMP(3),
    "elfogadasIp" TEXT,
    "alairva" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Ajanlat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChecklistTemplate" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "nev" TEXT NOT NULL,
    "leiras" TEXT,
    "tetelek" TEXT NOT NULL DEFAULT '[]',
    "aktiv" BOOLEAN NOT NULL DEFAULT true,
    "sorrend" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChecklistTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Feedback" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "reason" TEXT,
    "freeText" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Feedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_bookingToken_key" ON "User"("bookingToken");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeInvite_token_key" ON "EmployeeInvite"("token");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeInvite_ownerId_email_key" ON "EmployeeInvite"("ownerId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "ApiToken_token_key" ON "ApiToken"("token");

-- CreateIndex
CREATE INDEX "ApiToken_userId_idx" ON "ApiToken"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_userId_key" ON "Subscription"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "SimplePayOrder_orderRef_key" ON "SimplePayOrder"("orderRef");

-- CreateIndex
CREATE INDEX "Felvetel_userId_createdAt_idx" ON "Felvetel"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Felvetel_autoId_idx" ON "Felvetel"("autoId");

-- CreateIndex
CREATE UNIQUE INDEX "Auto_qrToken_key" ON "Auto"("qrToken");

-- CreateIndex
CREATE UNIQUE INDEX "Auto_portalToken_key" ON "Auto"("portalToken");

-- CreateIndex
CREATE INDEX "Auto_userId_createdAt_idx" ON "Auto"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "WorkingHours_userId_nap_key" ON "WorkingHours"("userId", "nap");

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_kezelToken_key" ON "Appointment"("kezelToken");

-- CreateIndex
CREATE INDEX "Appointment_userId_datum_idx" ON "Appointment"("userId", "datum");

-- CreateIndex
CREATE INDEX "Appointment_datum_idx" ON "Appointment"("datum");

-- CreateIndex
CREATE INDEX "Appointment_autoId_idx" ON "Appointment"("autoId");

-- CreateIndex
CREATE INDEX "Appointment_liftId_idx" ON "Appointment"("liftId");

-- CreateIndex
CREATE INDEX "Appointment_serviceTypeId_idx" ON "Appointment"("serviceTypeId");

-- CreateIndex
CREATE INDEX "ServiceType_userId_sorrend_idx" ON "ServiceType"("userId", "sorrend");

-- CreateIndex
CREATE INDEX "Lift_userId_sorrend_idx" ON "Lift"("userId", "sorrend");

-- CreateIndex
CREATE INDEX "Alkatresz_userId_nev_idx" ON "Alkatresz"("userId", "nev");

-- CreateIndex
CREATE INDEX "AlkatreszFelhasznalat_felvetelId_idx" ON "AlkatreszFelhasznalat"("felvetelId");

-- CreateIndex
CREATE UNIQUE INDEX "AlkatreszFelhasznalat_alkatreszId_felvetelId_key" ON "AlkatreszFelhasznalat"("alkatreszId", "felvetelId");

-- CreateIndex
CREATE INDEX "AuditLog_userId_createdAt_idx" ON "AuditLog"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_workshopId_createdAt_idx" ON "AuditLog"("workshopId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_entity_entityId_idx" ON "AuditLog"("entity", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_action_createdAt_idx" ON "AuditLog"("action", "createdAt");

-- CreateIndex
CREATE INDEX "AdminOtp_userId_createdAt_idx" ON "AdminOtp"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "AdminOtp_expiresAt_idx" ON "AdminOtp"("expiresAt");

-- CreateIndex
CREATE INDEX "Szamla_userId_createdAt_idx" ON "Szamla"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Szamla_felvetelId_idx" ON "Szamla"("felvetelId");

-- CreateIndex
CREATE UNIQUE INDEX "Ajanlat_publicToken_key" ON "Ajanlat"("publicToken");

-- CreateIndex
CREATE INDEX "Ajanlat_userId_createdAt_idx" ON "Ajanlat"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Ajanlat_statusz_idx" ON "Ajanlat"("statusz");

-- CreateIndex
CREATE INDEX "Ajanlat_felvetelId_idx" ON "Ajanlat"("felvetelId");

-- CreateIndex
CREATE INDEX "ChecklistTemplate_userId_sorrend_idx" ON "ChecklistTemplate"("userId", "sorrend");

-- CreateIndex
CREATE INDEX "Feedback_type_createdAt_idx" ON "Feedback"("type", "createdAt");

-- AddForeignKey
ALTER TABLE "EmployeeInvite" ADD CONSTRAINT "EmployeeInvite_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiToken" ADD CONSTRAINT "ApiToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SimplePayOrder" ADD CONSTRAINT "SimplePayOrder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Felvetel" ADD CONSTRAINT "Felvetel_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Felvetel" ADD CONSTRAINT "Felvetel_autoId_fkey" FOREIGN KEY ("autoId") REFERENCES "Auto"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Auto" ADD CONSTRAINT "Auto_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkingHours" ADD CONSTRAINT "WorkingHours_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_liftId_fkey" FOREIGN KEY ("liftId") REFERENCES "Lift"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_serviceTypeId_fkey" FOREIGN KEY ("serviceTypeId") REFERENCES "ServiceType"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_autoId_fkey" FOREIGN KEY ("autoId") REFERENCES "Auto"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceType" ADD CONSTRAINT "ServiceType_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lift" ADD CONSTRAINT "Lift_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alkatresz" ADD CONSTRAINT "Alkatresz_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlkatreszFelhasznalat" ADD CONSTRAINT "AlkatreszFelhasznalat_alkatreszId_fkey" FOREIGN KEY ("alkatreszId") REFERENCES "Alkatresz"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlkatreszFelhasznalat" ADD CONSTRAINT "AlkatreszFelhasznalat_felvetelId_fkey" FOREIGN KEY ("felvetelId") REFERENCES "Felvetel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Szamla" ADD CONSTRAINT "Szamla_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Szamla" ADD CONSTRAINT "Szamla_felvetelId_fkey" FOREIGN KEY ("felvetelId") REFERENCES "Felvetel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ajanlat" ADD CONSTRAINT "Ajanlat_felvetelId_fkey" FOREIGN KEY ("felvetelId") REFERENCES "Felvetel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChecklistTemplate" ADD CONSTRAINT "ChecklistTemplate_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

