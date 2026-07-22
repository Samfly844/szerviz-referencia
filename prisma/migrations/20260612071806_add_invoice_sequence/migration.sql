-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "invoicePrefix" TEXT,
ADD COLUMN     "invoiceSeq" INTEGER,
ADD COLUMN     "invoiceYear" INTEGER;
