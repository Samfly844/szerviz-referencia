-- CreateTable
CREATE TABLE "FraudAlert" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "alertType" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'MEDIUM',
    "riskScore" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "title" TEXT NOT NULL,
    "details" JSONB,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FraudAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TransactionBaseline" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sampleCount" INTEGER NOT NULL DEFAULT 0,
    "avgAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "stdAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "avgDaysBetween" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lastPaymentAt" TIMESTAMP(3),
    "monthlyTxAvg" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "gracePeriodAbuses" INTEGER NOT NULL DEFAULT 0,
    "pastDueEpisodes" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TransactionBaseline_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FraudAlert_userId_status_idx" ON "FraudAlert"("userId", "status");

-- CreateIndex
CREATE INDEX "FraudAlert_status_riskScore_idx" ON "FraudAlert"("status", "riskScore");

-- CreateIndex
CREATE INDEX "FraudAlert_alertType_createdAt_idx" ON "FraudAlert"("alertType", "createdAt");

-- CreateIndex
CREATE INDEX "FraudAlert_createdAt_idx" ON "FraudAlert"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TransactionBaseline_userId_key" ON "TransactionBaseline"("userId");
