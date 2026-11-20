CREATE TABLE "psdel_periods" (
  "year" INTEGER NOT NULL,
  "quarter" "Quarter" NOT NULL,
  "municipality" VARCHAR(255),
  "program_lead" VARCHAR(255),
  "sponsor" VARCHAR(255),
  PRIMARY KEY ("year", "quarter")
);
INSERT INTO "psdel_periods" ("year", "quarter")
SELECT DISTINCT "year", "quarter" FROM "gag_quarter_reports";
CREATE TABLE "psdel_projects" ("name" VARCHAR(255) PRIMARY KEY);
INSERT INTO "psdel_projects" ("name")
SELECT 'Educación Financiera'
UNION SELECT DISTINCT "project_name" FROM "education_sessions"
WHERE "registration_source" = 'education' AND "project_name" IS NOT NULL;

CREATE TABLE "psdel_pgag_quarters" (
  "pgag_id" UUID NOT NULL REFERENCES "pgags"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "year" INTEGER NOT NULL,
  "quarter" "Quarter" NOT NULL,
  "income" DECIMAL(14,2) NOT NULL,
  "expenses" DECIMAL(14,2) NOT NULL,
  "investments" TEXT,
  "challenges" TEXT,
  "positives" TEXT,
  PRIMARY KEY ("pgag_id", "year", "quarter")
);
