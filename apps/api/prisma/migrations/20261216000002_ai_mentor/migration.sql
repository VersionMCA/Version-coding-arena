ALTER TABLE "EventSession" ADD COLUMN "aiEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "proctored" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "EventSession" ALTER COLUMN "aiBudgetPerParticipant" SET DEFAULT 15;
UPDATE "EventSession" SET "aiBudgetPerParticipant" = 15 WHERE "aiBudgetPerParticipant" = 30;
CREATE TABLE "AIConversation" (
  "id" TEXT PRIMARY KEY, "participantId" TEXT NOT NULL, "eventId" TEXT NOT NULL,
  "scope" TEXT NOT NULL, "mode" TEXT NOT NULL, "revision" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AIConversation_participant_fkey" FOREIGN KEY ("participantId") REFERENCES "Participant"(id) ON DELETE CASCADE,
  CONSTRAINT "AIConversation_event_fkey" FOREIGN KEY ("eventId") REFERENCES "EventSession"(id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX "AIConversation_eventId_participantId_scope_mode_key" ON "AIConversation"("eventId", "participantId", scope, mode);
CREATE INDEX "AIConversation_participantId_idx" ON "AIConversation"("participantId");
ALTER TABLE "AIRequestLog"
  ADD COLUMN "eventId" TEXT, ADD COLUMN "conversationId" TEXT,
  ADD COLUMN "conversationRevision" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "requestId" TEXT, ADD COLUMN fingerprint TEXT,
  ADD COLUMN mode TEXT NOT NULL DEFAULT 'syntax', ADD COLUMN status TEXT NOT NULL DEFAULT 'FAILED',
  ADD COLUMN charged BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "userText" TEXT NOT NULL DEFAULT '', ADD COLUMN "responseText" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "contextLabels" TEXT[] NOT NULL DEFAULT '{}', ADD COLUMN "references" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN payload JSONB, ADD COLUMN "failureMessage" TEXT, ADD COLUMN provider TEXT, ADD COLUMN model TEXT,
  ADD COLUMN "inputTokens" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "outputTokens" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "thinkingTokens" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "tokenUsageKnown" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "startedAt" TIMESTAMP(3), ADD COLUMN "finishedAt" TIMESTAMP(3);
UPDATE "AIRequestLog" l SET "eventId" = c."eventId", charged = l.succeeded,
  status = CASE WHEN l.succeeded THEN 'COMPLETED' ELSE 'FAILED' END FROM "Challenge" c WHERE c.id = l."challengeId";
CREATE UNIQUE INDEX "AIRequestLog_participantId_requestId_key" ON "AIRequestLog"("participantId", "requestId");
CREATE UNIQUE INDEX "AIRequestLog_one_active_participant" ON "AIRequestLog"("participantId") WHERE status IN ('QUEUED','RUNNING');
CREATE INDEX "AIRequestLog_eventId_participantId_charged_idx" ON "AIRequestLog"("eventId","participantId",charged);
CREATE INDEX "AIRequestLog_status_createdAt_idx" ON "AIRequestLog"(status,"createdAt");
CREATE INDEX "AIRequestLog_conversationId_conversationRevision_createdAt_idx" ON "AIRequestLog"("conversationId","conversationRevision","createdAt");
