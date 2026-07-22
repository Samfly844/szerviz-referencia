-- AlterTable
ALTER TABLE "User" ADD COLUMN     "partnerAdminGrantedAt" TIMESTAMP(3),
ADD COLUMN     "partnerAdminGrantedBy" TEXT,
ADD COLUMN     "partnerAdminNote" TEXT;
