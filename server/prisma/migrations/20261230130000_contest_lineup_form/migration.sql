-- AlterTable
ALTER TABLE "ContestLineup" ADD COLUMN "entrySnapshot" JSONB,
ADD COLUMN "holes" INTEGER,
ADD COLUMN "points" INTEGER,
ADD COLUMN "rankedPph" DOUBLE PRECISION;
