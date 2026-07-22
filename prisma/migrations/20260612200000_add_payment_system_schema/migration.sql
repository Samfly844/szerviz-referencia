-- ============================================================================
-- SZERVIZ v2: Payment System Schema + Subscription grace period mezők
-- Hiányzó oszlopok a Subscription táblán + összes payment rendszer tábla
-- ============================================================================

-- ============================================================================
-- 0. SUBSCRIPTION GRACE PERIOD MEZŐK (HOTFIX — ezek hiányoztak, P2022 crash)
-- ============================================================================
ALTER TABLE "Subscription" ADD COLUMN IF NOT EXISTS "gracePeriodDays" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Subscription" ADD COLUMN IF NOT EXISTS "gracePeriodStartedAt" TIMESTAMP(3);
ALTER TABLE "Subscription" ADD COLUMN IF NOT EXISTS "gracePeriodEndsAt" TIMESTAMP(3);

-- ============================================================================
-- 1. STRIPE INTEGRÁCIÓS TÁBLÁK
-- ============================================================================

CREATE TABLE IF NOT EXISTS "StripeInvoice" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "stripeInvoiceId" TEXT NOT NULL UNIQUE,
  "userId" TEXT NOT NULL,
  "subscriptionId" TEXT NOT NULL,
  "amount" DECIMAL(12, 2) NOT NULL,
  "amountPaid" DECIMAL(12, 2) NOT NULL DEFAULT 0,
  "amountDue" DECIMAL(12, 2) NOT NULL,
  "currency" VARCHAR(3) NOT NULL DEFAULT 'HUF',
  "status" VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
  "billingInterval" VARCHAR(20) NOT NULL DEFAULT 'monthly',
  "periodStart" TIMESTAMP(3) NOT NULL,
  "periodEnd" TIMESTAMP(3) NOT NULL,
  "dueDate" TIMESTAMP(3),
  "paidAt" TIMESTAMP(3),
  "webhookReceived" BOOLEAN NOT NULL DEFAULT false,
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "lastAttemptAt" TIMESTAMP(3),
  "nextPaymentAttemptAt" TIMESTAMP(3),
  "metadata" JSONB DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE,
  FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "idx_StripeInvoice_userId_status" ON "StripeInvoice"("userId", "status");
CREATE INDEX IF NOT EXISTS "idx_StripeInvoice_userId_dueDate" ON "StripeInvoice"("userId", "dueDate");
CREATE INDEX IF NOT EXISTS "idx_StripeInvoice_status_dueDate" ON "StripeInvoice"("status", "dueDate");
CREATE INDEX IF NOT EXISTS "idx_StripeInvoice_stripeInvoiceId" ON "StripeInvoice"("stripeInvoiceId");
CREATE INDEX IF NOT EXISTS "idx_StripeInvoice_subscriptionId" ON "StripeInvoice"("subscriptionId");

CREATE TABLE IF NOT EXISTS "StripePayment" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "stripePaymentIntentId" TEXT NOT NULL UNIQUE,
  "stripeInvoiceId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "amount" DECIMAL(12, 2) NOT NULL,
  "currency" VARCHAR(3) NOT NULL DEFAULT 'HUF',
  "status" VARCHAR(30) NOT NULL DEFAULT 'REQUIRES_PAYMENT_METHOD',
  "paymentMethod" VARCHAR(50),
  "chargeId" TEXT,
  "receiptUrl" TEXT,
  "failureCode" VARCHAR(50),
  "failureMessage" TEXT,
  "paidAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE,
  FOREIGN KEY ("stripeInvoiceId") REFERENCES "StripeInvoice"("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "idx_StripePayment_userId_status" ON "StripePayment"("userId", "status");
CREATE INDEX IF NOT EXISTS "idx_StripePayment_stripeInvoiceId" ON "StripePayment"("stripeInvoiceId");
CREATE INDEX IF NOT EXISTS "idx_StripePayment_paidAt" ON "StripePayment"("paidAt");

CREATE TABLE IF NOT EXISTS "StripeLedger" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "stripeInvoiceId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "type" VARCHAR(30) NOT NULL,
  "amount" DECIMAL(12, 2) NOT NULL,
  "balance" DECIMAL(12, 2) NOT NULL,
  "description" TEXT,
  "externalReference" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE,
  FOREIGN KEY ("stripeInvoiceId") REFERENCES "StripeInvoice"("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "idx_StripeLedger_stripeInvoiceId" ON "StripeLedger"("stripeInvoiceId");
CREATE INDEX IF NOT EXISTS "idx_StripeLedger_userId_createdAt" ON "StripeLedger"("userId", "createdAt");

-- ============================================================================
-- 2. BANKI ÁTUTALÁS INTEGRÁCIÓS TÁBLÁK
-- ============================================================================

CREATE TABLE IF NOT EXISTS "BankReference" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "invoiceId" TEXT,
  "referenceNumber" VARCHAR(35) NOT NULL UNIQUE,
  "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  "expiresAt" TIMESTAMP(3),
  "usedAt" TIMESTAMP(3),
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE,
  FOREIGN KEY ("invoiceId") REFERENCES "StripeInvoice"("id") ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS "idx_BankReference_userId_status" ON "BankReference"("userId", "status");
CREATE INDEX IF NOT EXISTS "idx_BankReference_referenceNumber" ON "BankReference"("referenceNumber");
CREATE INDEX IF NOT EXISTS "idx_BankReference_invoiceId" ON "BankReference"("invoiceId");

CREATE TABLE IF NOT EXISTS "BankTransfer" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT,
  "transactionId" VARCHAR(100) NOT NULL,
  "amount" DECIMAL(12, 2) NOT NULL,
  "currency" VARCHAR(3) NOT NULL DEFAULT 'HUF',
  "senderName" TEXT,
  "senderAccountNumber" VARCHAR(34),
  "senderBankCode" VARCHAR(20),
  "receiverAccountNumber" VARCHAR(34),
  "bankProcessDate" TIMESTAMP(3) NOT NULL,
  "bookingDate" TIMESTAMP(3),
  "referenceNumber" VARCHAR(35),
  "description" TEXT,
  "matchStatus" VARCHAR(30) NOT NULL DEFAULT 'UNMATCHED',
  "matchedInvoiceId" TEXT,
  "matchedAt" TIMESTAMP(3),
  "reconciliationId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL,
  FOREIGN KEY ("matchedInvoiceId") REFERENCES "StripeInvoice"("id") ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS "idx_BankTransfer_userId_matchStatus" ON "BankTransfer"("userId", "matchStatus");
CREATE INDEX IF NOT EXISTS "idx_BankTransfer_transactionId" ON "BankTransfer"("transactionId");
CREATE INDEX IF NOT EXISTS "idx_BankTransfer_referenceNumber" ON "BankTransfer"("referenceNumber");
CREATE INDEX IF NOT EXISTS "idx_BankTransfer_bankProcessDate" ON "BankTransfer"("bankProcessDate");
CREATE INDEX IF NOT EXISTS "idx_BankTransfer_matchedInvoiceId" ON "BankTransfer"("matchedInvoiceId");
CREATE UNIQUE INDEX IF NOT EXISTS "idx_BankTransfer_transactionId_unique" ON "BankTransfer"("transactionId", "receiverAccountNumber");

CREATE TABLE IF NOT EXISTS "BankReconciliation" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "bankTransferId" TEXT NOT NULL UNIQUE,
  "invoiceId" TEXT,
  "userId" TEXT NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  "expectedAmount" DECIMAL(12, 2),
  "receivedAmount" DECIMAL(12, 2) NOT NULL,
  "difference" DECIMAL(12, 2),
  "notes" TEXT,
  "reconcilerEmail" TEXT,
  "reconciliedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("bankTransferId") REFERENCES "BankTransfer"("id") ON DELETE CASCADE,
  FOREIGN KEY ("invoiceId") REFERENCES "StripeInvoice"("id") ON DELETE SET NULL,
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "idx_BankReconciliation_userId_status" ON "BankReconciliation"("userId", "status");
CREATE INDEX IF NOT EXISTS "idx_BankReconciliation_invoiceId" ON "BankReconciliation"("invoiceId");
CREATE INDEX IF NOT EXISTS "idx_BankReconciliation_reconciliedAt" ON "BankReconciliation"("reconciliedAt");

-- ============================================================================
-- 3. DEFERRED PAYMENT + GRACE PERIOD TÁBLÁK
-- ============================================================================

CREATE TABLE IF NOT EXISTS "GracePeriod" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "subscriptionId" TEXT NOT NULL UNIQUE,
  "userId" TEXT NOT NULL,
  "gracePeriodDays" INTEGER NOT NULL,
  "startedAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3) NOT NULL,
  "remainingDays" INTEGER NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  "waivedReason" TEXT,
  "waivedAt" TIMESTAMP(3),
  "waivedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE CASCADE,
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "idx_GracePeriod_userId_status" ON "GracePeriod"("userId", "status");
CREATE INDEX IF NOT EXISTS "idx_GracePeriod_endsAt" ON "GracePeriod"("endsAt");
CREATE INDEX IF NOT EXISTS "idx_GracePeriod_subscriptionId" ON "GracePeriod"("subscriptionId");

CREATE TABLE IF NOT EXISTS "DeferredPayment" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "invoiceId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "originalDueDate" TIMESTAMP(3) NOT NULL,
  "deferredDueDate" TIMESTAMP(3) NOT NULL,
  "deferralReason" VARCHAR(50),
  "approvalStatus" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  "approvedBy" TEXT,
  "approvedAt" TIMESTAMP(3),
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("invoiceId") REFERENCES "StripeInvoice"("id") ON DELETE CASCADE,
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "idx_DeferredPayment_userId_approvalStatus" ON "DeferredPayment"("userId", "approvalStatus");
CREATE INDEX IF NOT EXISTS "idx_DeferredPayment_deferredDueDate" ON "DeferredPayment"("deferredDueDate");
CREATE INDEX IF NOT EXISTS "idx_DeferredPayment_invoiceId" ON "DeferredPayment"("invoiceId");

-- ============================================================================
-- 4. COLLECTIONS + ACCOUNTS PAYABLE TÁBLÁK
-- ============================================================================

CREATE TABLE IF NOT EXISTS "PaymentPlan" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "invoiceId" TEXT,
  "totalAmount" DECIMAL(12, 2) NOT NULL,
  "remainingAmount" DECIMAL(12, 2) NOT NULL,
  "numberOfInstallments" INTEGER NOT NULL,
  "installmentAmount" DECIMAL(12, 2) NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  "startDate" TIMESTAMP(3) NOT NULL,
  "firstDueDate" TIMESTAMP(3) NOT NULL,
  "lastDueDate" TIMESTAMP(3) NOT NULL,
  "frequency" VARCHAR(20) NOT NULL DEFAULT 'MONTHLY',
  "approvedBy" TEXT,
  "approvedAt" TIMESTAMP(3),
  "defaultedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE,
  FOREIGN KEY ("invoiceId") REFERENCES "StripeInvoice"("id") ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS "idx_PaymentPlan_userId_status" ON "PaymentPlan"("userId", "status");
CREATE INDEX IF NOT EXISTS "idx_PaymentPlan_lastDueDate" ON "PaymentPlan"("lastDueDate");
CREATE INDEX IF NOT EXISTS "idx_PaymentPlan_invoiceId" ON "PaymentPlan"("invoiceId");

CREATE TABLE IF NOT EXISTS "PaymentInstallment" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "paymentPlanId" TEXT NOT NULL,
  "installmentNumber" INTEGER NOT NULL,
  "amount" DECIMAL(12, 2) NOT NULL,
  "dueDate" TIMESTAMP(3) NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  "paidAt" TIMESTAMP(3),
  "paidAmount" DECIMAL(12, 2),
  "paymentMethod" VARCHAR(50),
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("paymentPlanId") REFERENCES "PaymentPlan"("id") ON DELETE CASCADE,
  UNIQUE("paymentPlanId", "installmentNumber")
);

CREATE INDEX IF NOT EXISTS "idx_PaymentInstallment_paymentPlanId_status" ON "PaymentInstallment"("paymentPlanId", "status");
CREATE INDEX IF NOT EXISTS "idx_PaymentInstallment_dueDate" ON "PaymentInstallment"("dueDate");

CREATE TABLE IF NOT EXISTS "PaymentReminder" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "invoiceId" TEXT,
  "installmentId" TEXT,
  "reminderType" VARCHAR(30) NOT NULL,
  "dueDate" TIMESTAMP(3) NOT NULL,
  "sentAt" TIMESTAMP(3),
  "sentMethod" VARCHAR(50),
  "sentBy" TEXT,
  "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  "nextReminderDate" TIMESTAMP(3),
  "responseReceivedAt" TIMESTAMP(3),
  "responseNote" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE,
  FOREIGN KEY ("invoiceId") REFERENCES "StripeInvoice"("id") ON DELETE SET NULL,
  FOREIGN KEY ("installmentId") REFERENCES "PaymentInstallment"("id") ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS "idx_PaymentReminder_userId_status" ON "PaymentReminder"("userId", "status");
CREATE INDEX IF NOT EXISTS "idx_PaymentReminder_dueDate_status" ON "PaymentReminder"("dueDate", "status");
CREATE INDEX IF NOT EXISTS "idx_PaymentReminder_invoiceId" ON "PaymentReminder"("invoiceId");

CREATE TABLE IF NOT EXISTS "Collections" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "invoiceId" TEXT,
  "paymentPlanId" TEXT,
  "outstandingAmount" DECIMAL(12, 2) NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'INITIAL',
  "stage" INTEGER NOT NULL DEFAULT 1,
  "nextEscalationDate" TIMESTAMP(3),
  "escalatedAt" TIMESTAMP(3),
  "escalatedBy" TEXT,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE,
  FOREIGN KEY ("invoiceId") REFERENCES "StripeInvoice"("id") ON DELETE SET NULL,
  FOREIGN KEY ("paymentPlanId") REFERENCES "PaymentPlan"("id") ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS "idx_Collections_userId_status" ON "Collections"("userId", "status");
CREATE INDEX IF NOT EXISTS "idx_Collections_status_nextEscalationDate" ON "Collections"("status", "nextEscalationDate");
CREATE INDEX IF NOT EXISTS "idx_Collections_invoiceId" ON "Collections"("invoiceId");

CREATE TABLE IF NOT EXISTS "WriteOff" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "invoiceId" TEXT NOT NULL,
  "amount" DECIMAL(12, 2) NOT NULL,
  "reason" VARCHAR(100) NOT NULL,
  "approvedBy" TEXT NOT NULL,
  "approvedAt" TIMESTAMP(3) NOT NULL,
  "effectiveDate" TIMESTAMP(3) NOT NULL,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE,
  FOREIGN KEY ("invoiceId") REFERENCES "StripeInvoice"("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "idx_WriteOff_userId_effectiveDate" ON "WriteOff"("userId", "effectiveDate");
CREATE INDEX IF NOT EXISTS "idx_WriteOff_invoiceId" ON "WriteOff"("invoiceId");

CREATE TABLE IF NOT EXISTS "Dispute" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "invoiceId" TEXT,
  "bankTransferId" TEXT,
  "reason" VARCHAR(100) NOT NULL,
  "status" VARCHAR(30) NOT NULL DEFAULT 'OPEN',
  "amount" DECIMAL(12, 2) NOT NULL,
  "description" TEXT,
  "supportingDocuments" JSONB DEFAULT '[]',
  "openedAt" TIMESTAMP(3) NOT NULL,
  "resolvedAt" TIMESTAMP(3),
  "resolution" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE,
  FOREIGN KEY ("invoiceId") REFERENCES "StripeInvoice"("id") ON DELETE SET NULL,
  FOREIGN KEY ("bankTransferId") REFERENCES "BankTransfer"("id") ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS "idx_Dispute_userId_status" ON "Dispute"("userId", "status");
CREATE INDEX IF NOT EXISTS "idx_Dispute_invoiceId" ON "Dispute"("invoiceId");

-- ============================================================================
-- 5. AUDIT TRAIL
-- ============================================================================

CREATE TABLE IF NOT EXISTS "PaymentAuditLog" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT,
  "action" VARCHAR(50) NOT NULL,
  "entityType" VARCHAR(50) NOT NULL,
  "entityId" TEXT,
  "details" JSONB DEFAULT '{}',
  "actorEmail" TEXT,
  "actorRole" TEXT,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS "idx_PaymentAuditLog_userId_createdAt" ON "PaymentAuditLog"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "idx_PaymentAuditLog_action_createdAt" ON "PaymentAuditLog"("action", "createdAt");
CREATE INDEX IF NOT EXISTS "idx_PaymentAuditLog_entityType_entityId" ON "PaymentAuditLog"("entityType", "entityId");
