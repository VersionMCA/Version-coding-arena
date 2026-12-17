-- Preserve existing challenges, code, results and scores. Deletion is recoverable archival.
ALTER TABLE "Challenge" ADD COLUMN "deletedAt" TIMESTAMP(3);
CREATE INDEX "Challenge_eventId_isPublished_deletedAt_idx" ON "Challenge"("eventId", "isPublished", "deletedAt");

CREATE TABLE "ParticipantAttempt" (
  "eventId" TEXT NOT NULL,
  "participantId" TEXT NOT NULL,
  "startedAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ParticipantAttempt_pkey" PRIMARY KEY ("eventId", "participantId"),
  CONSTRAINT "ParticipantAttempt_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "EventSession"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ParticipantAttempt_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "Participant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ParticipantAttempt_hour_check" CHECK ("endsAt" = "startedAt" + INTERVAL '1 hour')
);
CREATE INDEX "ParticipantAttempt_participantId_idx" ON "ParticipantAttempt"("participantId");
CREATE INDEX "ParticipantAttempt_eventId_endsAt_idx" ON "ParticipantAttempt"("eventId", "endsAt");
