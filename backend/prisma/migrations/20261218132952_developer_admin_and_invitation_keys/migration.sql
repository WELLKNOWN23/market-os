/*
  Warnings:

  - The `role` column on the `User` table would be dropped and recreated. This will lead to data loss if there is data in the column.

*/
-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('USER', 'DEVELOPER_ADMIN');

-- AlterTable
ALTER TABLE "User" DROP COLUMN "role",
ADD COLUMN     "role" "UserRole" NOT NULL DEFAULT 'USER';

-- CreateTable
CREATE TABLE "InvitationKey" (
    "id" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "label" TEXT,
    "createdById" TEXT NOT NULL,
    "redeemedById" TEXT,
    "expiresAt" TIMESTAMP(3),
    "redeemedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvitationKey_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InvitationKey_keyHash_key" ON "InvitationKey"("keyHash");

-- CreateIndex
CREATE UNIQUE INDEX "InvitationKey_redeemedById_key" ON "InvitationKey"("redeemedById");

-- CreateIndex
CREATE INDEX "InvitationKey_createdById_idx" ON "InvitationKey"("createdById");

-- CreateIndex
CREATE INDEX "InvitationKey_expiresAt_idx" ON "InvitationKey"("expiresAt");

-- CreateIndex
CREATE INDEX "InvitationKey_revokedAt_idx" ON "InvitationKey"("revokedAt");

-- AddForeignKey
ALTER TABLE "InvitationKey" ADD CONSTRAINT "InvitationKey_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvitationKey" ADD CONSTRAINT "InvitationKey_redeemedById_fkey" FOREIGN KEY ("redeemedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
