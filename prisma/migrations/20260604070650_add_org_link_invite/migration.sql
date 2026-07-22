-- CreateTable
CREATE TABLE "OrgLinkInvite" (
    "id" TEXT NOT NULL,
    "orgHeadId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondedAt" TIMESTAMP(3),

    CONSTRAINT "OrgLinkInvite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrgLinkInvite_token_key" ON "OrgLinkInvite"("token");

-- CreateIndex
CREATE INDEX "OrgLinkInvite_email_status_idx" ON "OrgLinkInvite"("email", "status");

-- CreateIndex
CREATE UNIQUE INDEX "OrgLinkInvite_orgHeadId_email_key" ON "OrgLinkInvite"("orgHeadId", "email");
