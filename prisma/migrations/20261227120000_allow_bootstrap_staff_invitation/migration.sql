-- A start-up bootstrap invitation (BOOTSTRAP_SUPER_ADMIN_*) has no staff member to send it.
-- AlterTable
ALTER TABLE "staff_invitations" ALTER COLUMN "invited_by" DROP NOT NULL;
