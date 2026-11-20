INSERT INTO "education_sessions" ("id", "title", "registration_source", "project_name", "created_by_id", "updated_at")
SELECT '7d497986-bfe1-4dd2-9ad8-177341dad5d9', 'Participación Total Jornadas', 'education', 'Educación Financiera', "created_by_id", now()
FROM "education_participants"
WHERE "source_key" IS NOT NULL AND "source_row" IS NOT NULL
ORDER BY "created_at", "id"
LIMIT 1
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "education_attendances" ("id", "session_id", "participant_id", "created_by_id")
SELECT gen_random_uuid(), '7d497986-bfe1-4dd2-9ad8-177341dad5d9', "id", "created_by_id"
FROM "education_participants"
WHERE "source_key" IS NOT NULL AND "source_row" IS NOT NULL
ON CONFLICT ("session_id", "participant_id") DO NOTHING;
