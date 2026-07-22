-- AlterTable
ALTER TABLE "User" ADD COLUMN     "parentOrgId" TEXT;

-- CreateIndex
CREATE INDEX "User_parentOrgId_idx" ON "User"("parentOrgId");
