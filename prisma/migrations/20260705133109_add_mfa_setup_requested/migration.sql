/*
  Warnings:

  - Added the required column `subscriptionId` to the `DeferredPayment` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "BankReconciliation" DROP CONSTRAINT "BankReconciliation_bankTransferId_fkey";

-- DropForeignKey
ALTER TABLE "BankReconciliation" DROP CONSTRAINT "BankReconciliation_invoiceId_fkey";

-- DropForeignKey
ALTER TABLE "BankReconciliation" DROP CONSTRAINT "BankReconciliation_userId_fkey";

-- DropForeignKey
ALTER TABLE "BankReference" DROP CONSTRAINT "BankReference_invoiceId_fkey";

-- DropForeignKey
ALTER TABLE "BankReference" DROP CONSTRAINT "BankReference_userId_fkey";

-- DropForeignKey
ALTER TABLE "BankTransfer" DROP CONSTRAINT "BankTransfer_matchedInvoiceId_fkey";

-- DropForeignKey
ALTER TABLE "BankTransfer" DROP CONSTRAINT "BankTransfer_userId_fkey";

-- DropForeignKey
ALTER TABLE "Collections" DROP CONSTRAINT "Collections_invoiceId_fkey";

-- DropForeignKey
ALTER TABLE "Collections" DROP CONSTRAINT "Collections_paymentPlanId_fkey";

-- DropForeignKey
ALTER TABLE "Collections" DROP CONSTRAINT "Collections_userId_fkey";

-- DropForeignKey
ALTER TABLE "DeferredPayment" DROP CONSTRAINT "DeferredPayment_invoiceId_fkey";

-- DropForeignKey
ALTER TABLE "DeferredPayment" DROP CONSTRAINT "DeferredPayment_userId_fkey";

-- DropForeignKey
ALTER TABLE "Dispute" DROP CONSTRAINT "Dispute_bankTransferId_fkey";

-- DropForeignKey
ALTER TABLE "Dispute" DROP CONSTRAINT "Dispute_invoiceId_fkey";

-- DropForeignKey
ALTER TABLE "Dispute" DROP CONSTRAINT "Dispute_userId_fkey";

-- DropForeignKey
ALTER TABLE "GracePeriod" DROP CONSTRAINT "GracePeriod_subscriptionId_fkey";

-- DropForeignKey
ALTER TABLE "GracePeriod" DROP CONSTRAINT "GracePeriod_userId_fkey";

-- DropForeignKey
ALTER TABLE "PaymentAuditLog" DROP CONSTRAINT "PaymentAuditLog_userId_fkey";

-- DropForeignKey
ALTER TABLE "PaymentInstallment" DROP CONSTRAINT "PaymentInstallment_paymentPlanId_fkey";

-- DropForeignKey
ALTER TABLE "PaymentPlan" DROP CONSTRAINT "PaymentPlan_invoiceId_fkey";

-- DropForeignKey
ALTER TABLE "PaymentPlan" DROP CONSTRAINT "PaymentPlan_userId_fkey";

-- DropForeignKey
ALTER TABLE "PaymentReminder" DROP CONSTRAINT "PaymentReminder_installmentId_fkey";

-- DropForeignKey
ALTER TABLE "PaymentReminder" DROP CONSTRAINT "PaymentReminder_invoiceId_fkey";

-- DropForeignKey
ALTER TABLE "PaymentReminder" DROP CONSTRAINT "PaymentReminder_userId_fkey";

-- DropForeignKey
ALTER TABLE "StripeInvoice" DROP CONSTRAINT "StripeInvoice_subscriptionId_fkey";

-- DropForeignKey
ALTER TABLE "StripeInvoice" DROP CONSTRAINT "StripeInvoice_userId_fkey";

-- DropForeignKey
ALTER TABLE "StripeLedger" DROP CONSTRAINT "StripeLedger_stripeInvoiceId_fkey";

-- DropForeignKey
ALTER TABLE "StripeLedger" DROP CONSTRAINT "StripeLedger_userId_fkey";

-- DropForeignKey
ALTER TABLE "StripePayment" DROP CONSTRAINT "StripePayment_stripeInvoiceId_fkey";

-- DropForeignKey
ALTER TABLE "StripePayment" DROP CONSTRAINT "StripePayment_userId_fkey";

-- DropForeignKey
ALTER TABLE "WriteOff" DROP CONSTRAINT "WriteOff_invoiceId_fkey";

-- DropForeignKey
ALTER TABLE "WriteOff" DROP CONSTRAINT "WriteOff_userId_fkey";

-- DropIndex
DROP INDEX "idx_StripeInvoice_stripeInvoiceId";

-- AlterTable
ALTER TABLE "BankReconciliation" ALTER COLUMN "status" SET DATA TYPE TEXT,
ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "BankReference" ADD COLUMN     "subscriptionId" TEXT,
ALTER COLUMN "referenceNumber" SET DATA TYPE TEXT,
ALTER COLUMN "status" SET DATA TYPE TEXT,
ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "BankTransfer" ADD COLUMN     "subscriptionId" TEXT,
ALTER COLUMN "transactionId" SET DATA TYPE TEXT,
ALTER COLUMN "currency" SET DATA TYPE TEXT,
ALTER COLUMN "senderAccountNumber" SET DATA TYPE TEXT,
ALTER COLUMN "senderBankCode" SET DATA TYPE TEXT,
ALTER COLUMN "receiverAccountNumber" SET DATA TYPE TEXT,
ALTER COLUMN "referenceNumber" SET DATA TYPE TEXT,
ALTER COLUMN "matchStatus" SET DATA TYPE TEXT,
ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "Collections" ALTER COLUMN "status" SET DATA TYPE TEXT,
ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "DeferredPayment" ADD COLUMN     "subscriptionId" TEXT NOT NULL,
ALTER COLUMN "deferralReason" SET DATA TYPE TEXT,
ALTER COLUMN "approvalStatus" SET DATA TYPE TEXT,
ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "Dispute" ALTER COLUMN "reason" SET DATA TYPE TEXT,
ALTER COLUMN "status" SET DATA TYPE TEXT,
ALTER COLUMN "supportingDocuments" DROP DEFAULT,
ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "GracePeriod" ALTER COLUMN "status" SET DATA TYPE TEXT,
ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "PaymentAuditLog" ALTER COLUMN "action" SET DATA TYPE TEXT,
ALTER COLUMN "entityType" SET DATA TYPE TEXT,
ALTER COLUMN "details" DROP DEFAULT;

-- AlterTable
ALTER TABLE "PaymentInstallment" ALTER COLUMN "status" SET DATA TYPE TEXT,
ALTER COLUMN "paymentMethod" SET DATA TYPE TEXT,
ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "PaymentPlan" ADD COLUMN     "subscriptionId" TEXT,
ALTER COLUMN "status" SET DATA TYPE TEXT,
ALTER COLUMN "frequency" SET DATA TYPE TEXT,
ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "PaymentReminder" ALTER COLUMN "reminderType" SET DATA TYPE TEXT,
ALTER COLUMN "sentMethod" SET DATA TYPE TEXT,
ALTER COLUMN "status" SET DATA TYPE TEXT,
ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "StripeInvoice" ALTER COLUMN "currency" SET DATA TYPE TEXT,
ALTER COLUMN "status" SET DATA TYPE TEXT,
ALTER COLUMN "billingInterval" SET DATA TYPE TEXT,
ALTER COLUMN "metadata" DROP DEFAULT,
ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "StripeLedger" ALTER COLUMN "type" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "StripePayment" ALTER COLUMN "currency" SET DATA TYPE TEXT,
ALTER COLUMN "status" SET DATA TYPE TEXT,
ALTER COLUMN "paymentMethod" SET DATA TYPE TEXT,
ALTER COLUMN "failureCode" SET DATA TYPE TEXT,
ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "mfaSetupRequested" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "mfaBackupCodes" DROP DEFAULT;

-- AlterTable
ALTER TABLE "WriteOff" ALTER COLUMN "reason" SET DATA TYPE TEXT;

-- AddForeignKey
ALTER TABLE "StripeInvoice" ADD CONSTRAINT "StripeInvoice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StripeInvoice" ADD CONSTRAINT "StripeInvoice_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StripePayment" ADD CONSTRAINT "StripePayment_stripeInvoiceId_fkey" FOREIGN KEY ("stripeInvoiceId") REFERENCES "StripeInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StripePayment" ADD CONSTRAINT "StripePayment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StripeLedger" ADD CONSTRAINT "StripeLedger_stripeInvoiceId_fkey" FOREIGN KEY ("stripeInvoiceId") REFERENCES "StripeInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StripeLedger" ADD CONSTRAINT "StripeLedger_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankReference" ADD CONSTRAINT "BankReference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankReference" ADD CONSTRAINT "BankReference_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "StripeInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankReference" ADD CONSTRAINT "BankReference_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTransfer" ADD CONSTRAINT "BankTransfer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTransfer" ADD CONSTRAINT "BankTransfer_matchedInvoiceId_fkey" FOREIGN KEY ("matchedInvoiceId") REFERENCES "StripeInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTransfer" ADD CONSTRAINT "BankTransfer_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankReconciliation" ADD CONSTRAINT "BankReconciliation_bankTransferId_fkey" FOREIGN KEY ("bankTransferId") REFERENCES "BankTransfer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankReconciliation" ADD CONSTRAINT "BankReconciliation_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "StripeInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankReconciliation" ADD CONSTRAINT "BankReconciliation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GracePeriod" ADD CONSTRAINT "GracePeriod_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GracePeriod" ADD CONSTRAINT "GracePeriod_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeferredPayment" ADD CONSTRAINT "DeferredPayment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "StripeInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeferredPayment" ADD CONSTRAINT "DeferredPayment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeferredPayment" ADD CONSTRAINT "DeferredPayment_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentPlan" ADD CONSTRAINT "PaymentPlan_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentPlan" ADD CONSTRAINT "PaymentPlan_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "StripeInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentPlan" ADD CONSTRAINT "PaymentPlan_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentInstallment" ADD CONSTRAINT "PaymentInstallment_paymentPlanId_fkey" FOREIGN KEY ("paymentPlanId") REFERENCES "PaymentPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReminder" ADD CONSTRAINT "PaymentReminder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReminder" ADD CONSTRAINT "PaymentReminder_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "StripeInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReminder" ADD CONSTRAINT "PaymentReminder_installmentId_fkey" FOREIGN KEY ("installmentId") REFERENCES "PaymentInstallment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Collections" ADD CONSTRAINT "Collections_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Collections" ADD CONSTRAINT "Collections_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "StripeInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Collections" ADD CONSTRAINT "Collections_paymentPlanId_fkey" FOREIGN KEY ("paymentPlanId") REFERENCES "PaymentPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WriteOff" ADD CONSTRAINT "WriteOff_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WriteOff" ADD CONSTRAINT "WriteOff_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "StripeInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispute" ADD CONSTRAINT "Dispute_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispute" ADD CONSTRAINT "Dispute_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "StripeInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispute" ADD CONSTRAINT "Dispute_bankTransferId_fkey" FOREIGN KEY ("bankTransferId") REFERENCES "BankTransfer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAuditLog" ADD CONSTRAINT "PaymentAuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "idx_BankReconciliation_invoiceId" RENAME TO "BankReconciliation_invoiceId_idx";

-- RenameIndex
ALTER INDEX "idx_BankReconciliation_reconciliedAt" RENAME TO "BankReconciliation_reconciliedAt_idx";

-- RenameIndex
ALTER INDEX "idx_BankReconciliation_userId_status" RENAME TO "BankReconciliation_userId_status_idx";

-- RenameIndex
ALTER INDEX "idx_BankReference_invoiceId" RENAME TO "BankReference_invoiceId_idx";

-- RenameIndex
ALTER INDEX "idx_BankReference_referenceNumber" RENAME TO "BankReference_referenceNumber_idx";

-- RenameIndex
ALTER INDEX "idx_BankReference_userId_status" RENAME TO "BankReference_userId_status_idx";

-- RenameIndex
ALTER INDEX "idx_BankTransfer_bankProcessDate" RENAME TO "BankTransfer_bankProcessDate_idx";

-- RenameIndex
ALTER INDEX "idx_BankTransfer_matchedInvoiceId" RENAME TO "BankTransfer_matchedInvoiceId_idx";

-- RenameIndex
ALTER INDEX "idx_BankTransfer_referenceNumber" RENAME TO "BankTransfer_referenceNumber_idx";

-- RenameIndex
ALTER INDEX "idx_BankTransfer_transactionId" RENAME TO "BankTransfer_transactionId_idx";

-- RenameIndex
ALTER INDEX "idx_BankTransfer_transactionId_unique" RENAME TO "BankTransfer_transactionId_receiverAccountNumber_key";

-- RenameIndex
ALTER INDEX "idx_BankTransfer_userId_matchStatus" RENAME TO "BankTransfer_userId_matchStatus_idx";

-- RenameIndex
ALTER INDEX "idx_Collections_invoiceId" RENAME TO "Collections_invoiceId_idx";

-- RenameIndex
ALTER INDEX "idx_Collections_status_nextEscalationDate" RENAME TO "Collections_status_nextEscalationDate_idx";

-- RenameIndex
ALTER INDEX "idx_Collections_userId_status" RENAME TO "Collections_userId_status_idx";

-- RenameIndex
ALTER INDEX "idx_DeferredPayment_deferredDueDate" RENAME TO "DeferredPayment_deferredDueDate_idx";

-- RenameIndex
ALTER INDEX "idx_DeferredPayment_invoiceId" RENAME TO "DeferredPayment_invoiceId_idx";

-- RenameIndex
ALTER INDEX "idx_DeferredPayment_userId_approvalStatus" RENAME TO "DeferredPayment_userId_approvalStatus_idx";

-- RenameIndex
ALTER INDEX "idx_Dispute_invoiceId" RENAME TO "Dispute_invoiceId_idx";

-- RenameIndex
ALTER INDEX "idx_Dispute_userId_status" RENAME TO "Dispute_userId_status_idx";

-- RenameIndex
ALTER INDEX "idx_GracePeriod_endsAt" RENAME TO "GracePeriod_endsAt_idx";

-- RenameIndex
ALTER INDEX "idx_GracePeriod_subscriptionId" RENAME TO "GracePeriod_subscriptionId_idx";

-- RenameIndex
ALTER INDEX "idx_GracePeriod_userId_status" RENAME TO "GracePeriod_userId_status_idx";

-- RenameIndex
ALTER INDEX "idx_PaymentAuditLog_action_createdAt" RENAME TO "PaymentAuditLog_action_createdAt_idx";

-- RenameIndex
ALTER INDEX "idx_PaymentAuditLog_entityType_entityId" RENAME TO "PaymentAuditLog_entityType_entityId_idx";

-- RenameIndex
ALTER INDEX "idx_PaymentAuditLog_userId_createdAt" RENAME TO "PaymentAuditLog_userId_createdAt_idx";

-- RenameIndex
ALTER INDEX "idx_PaymentInstallment_dueDate" RENAME TO "PaymentInstallment_dueDate_idx";

-- RenameIndex
ALTER INDEX "idx_PaymentInstallment_paymentPlanId_status" RENAME TO "PaymentInstallment_paymentPlanId_status_idx";

-- RenameIndex
ALTER INDEX "idx_PaymentPlan_invoiceId" RENAME TO "PaymentPlan_invoiceId_idx";

-- RenameIndex
ALTER INDEX "idx_PaymentPlan_lastDueDate" RENAME TO "PaymentPlan_lastDueDate_idx";

-- RenameIndex
ALTER INDEX "idx_PaymentPlan_userId_status" RENAME TO "PaymentPlan_userId_status_idx";

-- RenameIndex
ALTER INDEX "idx_PaymentReminder_dueDate_status" RENAME TO "PaymentReminder_dueDate_status_idx";

-- RenameIndex
ALTER INDEX "idx_PaymentReminder_invoiceId" RENAME TO "PaymentReminder_invoiceId_idx";

-- RenameIndex
ALTER INDEX "idx_PaymentReminder_userId_status" RENAME TO "PaymentReminder_userId_status_idx";

-- RenameIndex
ALTER INDEX "idx_StripeInvoice_status_dueDate" RENAME TO "StripeInvoice_status_dueDate_idx";

-- RenameIndex
ALTER INDEX "idx_StripeInvoice_subscriptionId" RENAME TO "StripeInvoice_subscriptionId_idx";

-- RenameIndex
ALTER INDEX "idx_StripeInvoice_userId_dueDate" RENAME TO "StripeInvoice_userId_dueDate_idx";

-- RenameIndex
ALTER INDEX "idx_StripeInvoice_userId_status" RENAME TO "StripeInvoice_userId_status_idx";

-- RenameIndex
ALTER INDEX "idx_StripeLedger_stripeInvoiceId" RENAME TO "StripeLedger_stripeInvoiceId_idx";

-- RenameIndex
ALTER INDEX "idx_StripeLedger_userId_createdAt" RENAME TO "StripeLedger_userId_createdAt_idx";

-- RenameIndex
ALTER INDEX "idx_StripePayment_paidAt" RENAME TO "StripePayment_paidAt_idx";

-- RenameIndex
ALTER INDEX "idx_StripePayment_stripeInvoiceId" RENAME TO "StripePayment_stripeInvoiceId_idx";

-- RenameIndex
ALTER INDEX "idx_StripePayment_userId_status" RENAME TO "StripePayment_userId_status_idx";

-- RenameIndex
ALTER INDEX "idx_WriteOff_invoiceId" RENAME TO "WriteOff_invoiceId_idx";

-- RenameIndex
ALTER INDEX "idx_WriteOff_userId_effectiveDate" RENAME TO "WriteOff_userId_effectiveDate_idx";
