-- VideoCheck Voice AI (Enterprise inbound): hívásnapló + Vapi-szám↔workshop hozzárendelés.
-- Az időpontok a MEGLÉVŐ "Appointment" táblába kerülnek; itt nincs új appointments tábla.

-- CreateTable: VoiceCall (bejövő voice-hívások naplója, owner-scope userId)
CREATE TABLE "VoiceCall" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "vapiCallId" TEXT NOT NULL,
    "direction" TEXT NOT NULL DEFAULT 'inbound',
    "status" TEXT NOT NULL DEFAULT 'queued',
    "phoneNumber" TEXT,
    "startedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "endedReason" TEXT,
    "transcript" TEXT,
    "summary" TEXT,
    "recordingUrl" TEXT,
    "structuredData" JSONB NOT NULL DEFAULT '{}',
    "appointmentId" TEXT,
    "cost" DECIMAL(10,4),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "VoiceCall_pkey" PRIMARY KEY ("id")
);

-- CreateTable: VoiceConfig (Vapi telefonszám ↔ workshop + feature-kapcsoló)
CREATE TABLE "VoiceConfig" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "vapiPhoneNumberId" TEXT NOT NULL,
    "vapiAssistantId" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "knowledgeBase" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "VoiceConfig_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VoiceCall_vapiCallId_key" ON "VoiceCall"("vapiCallId");
CREATE INDEX "VoiceCall_userId_createdAt_idx" ON "VoiceCall"("userId", "createdAt");
CREATE INDEX "VoiceCall_status_idx" ON "VoiceCall"("status");
CREATE UNIQUE INDEX "VoiceConfig_userId_key" ON "VoiceConfig"("userId");
CREATE UNIQUE INDEX "VoiceConfig_vapiPhoneNumberId_key" ON "VoiceConfig"("vapiPhoneNumberId");

-- AddForeignKey
ALTER TABLE "VoiceCall" ADD CONSTRAINT "VoiceCall_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VoiceConfig" ADD CONSTRAINT "VoiceConfig_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
