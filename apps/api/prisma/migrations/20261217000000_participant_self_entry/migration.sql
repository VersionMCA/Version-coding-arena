-- Existing participant identities, workspaces, timers and scores remain intact.
ALTER TABLE "Participant" ADD COLUMN "entryKeyHash" TEXT;
