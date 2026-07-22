-- CreateTable
CREATE TABLE "MunkalapTemplate" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "nev" TEXT NOT NULL,
    "tipus" TEXT NOT NULL DEFAULT 'munkalap',
    "forras" TEXT NOT NULL DEFAULT 'preset',
    "layout" TEXT NOT NULL DEFAULT '{}',
    "aktiv" BOOLEAN NOT NULL DEFAULT true,
    "alapertelmezett" BOOLEAN NOT NULL DEFAULT false,
    "sorrend" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MunkalapTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MunkalapTemplate_userId_sorrend_idx" ON "MunkalapTemplate"("userId", "sorrend");
