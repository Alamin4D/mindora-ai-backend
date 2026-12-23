-- AlterTable
ALTER TABLE "User" ADD COLUMN     "copilotTone" TEXT NOT NULL DEFAULT 'concise',
ADD COLUMN     "dailyFocusTargetHours" INTEGER NOT NULL DEFAULT 4,
ADD COLUMN     "experienceLevel" TEXT,
ADD COLUMN     "onboardingCompleted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "primaryGoals" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "roleTitle" TEXT;
