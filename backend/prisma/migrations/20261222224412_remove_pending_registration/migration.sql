/*
  Warnings:

  - You are about to drop the `PendingRegistration` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "PendingRegistration" DROP CONSTRAINT "PendingRegistration_invitationKeyId_fkey";

-- DropTable
DROP TABLE "PendingRegistration";
