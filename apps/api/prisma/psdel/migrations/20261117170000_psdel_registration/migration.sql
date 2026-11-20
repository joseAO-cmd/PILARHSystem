ALTER TABLE "education_participants"
  ADD COLUMN "archived_at" TIMESTAMPTZ(3);
ALTER TABLE "education_sessions"
  ADD COLUMN "registration_source" VARCHAR(20) NOT NULL DEFAULT 'education',
  ADD COLUMN "project_name" VARCHAR(255),
  ADD COLUMN "archived_at" TIMESTAMPTZ(3),
  ADD CONSTRAINT "education_sessions_registration_source_check" CHECK ("registration_source" IN ('education', 'gag'));
ALTER TABLE "education_sessions"
  ADD COLUMN "gag_group_id" UUID,
  ADD CONSTRAINT "education_sessions_gag_group_id_fkey" FOREIGN KEY ("gag_group_id") REFERENCES "gag_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "education_sessions_gag_group_id_key" ON "education_sessions"("gag_group_id");

ALTER TABLE "education_sessions"
  ADD COLUMN "pgag_id" UUID,
  ADD CONSTRAINT "education_sessions_pgag_id_fkey" FOREIGN KEY ("pgag_id") REFERENCES "pgags"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "education_sessions_registration_parent_check" CHECK (
    ("gag_group_id" IS NULL AND "pgag_id" IS NULL) OR
    ("registration_source" = 'gag' AND ("gag_group_id" IS NULL OR "pgag_id" IS NULL))
  );
CREATE UNIQUE INDEX "education_sessions_pgag_id_key" ON "education_sessions"("pgag_id");

INSERT INTO "education_sessions" ("id", "title", "held_at", "municipality", "community", "registration_source",
  "project_name", "gag_group_id", "created_by_id", "assigned_user_id", "created_at", "updated_at")
SELECT gen_random_uuid(), "name", "started_at", "municipality", LEFT("community", 200), 'gag',
  '84031 GAG', "id", "created_by_id", "assigned_user_id", "created_at", "updated_at"
FROM "gag_groups" WHERE "status" = 'active';

INSERT INTO "education_sessions" ("id", "title", "held_at", "registration_source", "project_name", "pgag_id",
  "created_by_id", "assigned_user_id", "created_at", "updated_at")
SELECT gen_random_uuid(), "name", "created_on", 'gag', '84031 GAG', "id",
  "created_by_id", "assigned_user_id", "created_at", "updated_at"
FROM "pgags";
