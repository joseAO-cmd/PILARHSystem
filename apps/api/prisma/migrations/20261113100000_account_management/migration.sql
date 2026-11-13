-- Record the actor separately from the affected account for administration auditability.
ALTER TABLE "security_events" ADD COLUMN "actor_user_id" UUID;
ALTER TABLE "security_events" ADD COLUMN "details" JSONB;

CREATE INDEX "security_events_actor_user_id_created_at_idx"
  ON "security_events"("actor_user_id", "created_at");

ALTER TABLE "security_events"
  ADD CONSTRAINT "security_events_actor_user_id_fkey"
  FOREIGN KEY ("actor_user_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
