-- AlterTable
ALTER TABLE "User" ADD COLUMN     "tokenVersion" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "PendingRegistration" (
    "id" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "businessName" TEXT NOT NULL,
    "businessType" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "invitationKeyId" TEXT NOT NULL,
    "emailVerificationCodeHash" TEXT NOT NULL,
    "emailVerificationExpiresAt" TIMESTAMP(3) NOT NULL,
    "emailVerificationLastSentAt" TIMESTAMP(3),
    "emailVerificationAttempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PendingRegistration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PendingRegistration_email_key" ON "PendingRegistration"("email");

-- CreateIndex
CREATE UNIQUE INDEX "PendingRegistration_invitationKeyId_key" ON "PendingRegistration"("invitationKeyId");

-- CreateIndex
CREATE INDEX "PendingRegistration_emailVerificationExpiresAt_idx" ON "PendingRegistration"("emailVerificationExpiresAt");

-- AddForeignKey
ALTER TABLE "PendingRegistration" ADD CONSTRAINT "PendingRegistration_invitationKeyId_fkey" FOREIGN KEY ("invitationKeyId") REFERENCES "InvitationKey"("id") ON DELETE CASCADE ON UPDATE CASCADE;
