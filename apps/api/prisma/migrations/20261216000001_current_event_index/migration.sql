-- Current arena lookup runs on dashboard refresh, login and challenge requests.
CREATE INDEX "EventSession_createdAt_id_idx" ON "EventSession"("createdAt" DESC, "id");
