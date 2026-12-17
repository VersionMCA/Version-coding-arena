ALTER TABLE "Submission"
 ADD COLUMN "requestId" TEXT,
 ADD COLUMN "judgeJobId" TEXT,
 ADD COLUMN "challengeVersion" INTEGER NOT NULL DEFAULT 1,
 ADD COLUMN "maxScore" INTEGER NOT NULL DEFAULT 0,
 ADD COLUMN "compileOutput" TEXT,
 ADD COLUMN "failureMessage" TEXT;
UPDATE "Submission" AS s SET "maxScore" = c."maxScore", "challengeVersion" = c."version"
 FROM "Challenge" AS c WHERE s."challengeId" = c."id";
CREATE UNIQUE INDEX "Submission_judgeJobId_key" ON "Submission"("judgeJobId");
CREATE UNIQUE INDEX "Submission_participantId_requestId_key" ON "Submission"("participantId", "requestId");
ALTER TABLE "SubmissionResult" ADD COLUMN "actualOutput" TEXT;
UPDATE "Challenge" SET "instructions" = array_replace("instructions",
 'Submit when you are confident. Only your latest submission counts.',
 'Submit when you are confident. Your best judged submission counts.')
 WHERE "id" = 'ch-cpp-window' AND "eventId" = 'dev-event-60m';
