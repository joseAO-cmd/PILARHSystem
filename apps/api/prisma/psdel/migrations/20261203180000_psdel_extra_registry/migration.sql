BEGIN;
CREATE SEQUENCE psdel_extra_activity_code_seq AS bigint;

ALTER TABLE "monitoring_records"
    DROP CONSTRAINT "monitoring_records_kind_check",
    ADD CONSTRAINT "monitoring_records_kind_check" CHECK ("kind" IN (
        'gag-project', 'gag-activity', 'gag-person', 'gag-emblematic',
        'education-activity', 'education-person', 'rse-provider', 'rse-investment',
        'rse-project', 'rse-activity', 'rse-beneficiary', 'indicator', 'catalog', 'extra-person'
    ));
-- CreateEnum
CREATE TYPE "ExtraProjectStatus" AS ENUM ('active', 'closed');

-- CreateEnum
CREATE TYPE "ExtraActivityStatus" AS ENUM ('draft', 'active');

-- CreateTable
CREATE TABLE "extra_projects" (
    "id" UUID NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "code" VARCHAR(80),
    "implementing_organization" VARCHAR(255) NOT NULL,
    "donor" VARCHAR(255),
    "start_date" DATE NOT NULL,
    "end_date" DATE,
    "general_objective" TEXT,
    "target_population" TEXT,
    "geographic_coverage" TEXT,
    "monitoring_lead" VARCHAR(255),
    "status" "ExtraProjectStatus" NOT NULL DEFAULT 'active',
    "closed_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "extra_projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "extra_activities" (
    "id" UUID NOT NULL,
    "activity_code" VARCHAR(40) NOT NULL DEFAULT ('ACT-EX-'::text || nextval('psdel_extra_activity_code_seq'::regclass)),
    "project_id" UUID NOT NULL,
    "activity_date" DATE NOT NULL,
    "start_time" VARCHAR(5),
    "end_time" VARCHAR(5),
    "lead_technician" VARCHAR(255) NOT NULL,
    "field_technicians" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "type_catalog_id" UUID,
    "component" VARCHAR(255),
    "result" VARCHAR(255),
    "operational_plan_activity" VARCHAR(255),
    "thematic_area" VARCHAR(255),
    "topic" VARCHAR(255),
    "subtopic" VARCHAR(255),
    "modality_catalog_id" UUID,
    "methodology" VARCHAR(255),
    "department" VARCHAR(120),
    "municipality" VARCHAR(120),
    "village" VARCHAR(120),
    "hamlet" VARCHAR(120),
    "community" VARCHAR(120),
    "microbasin" VARCHAR(120),
    "latitude" DECIMAL(9,6),
    "longitude" DECIMAL(9,6),
    "objective" TEXT,
    "description" TEXT,
    "observations" TEXT,
    "recording_responsible" VARCHAR(255) NOT NULL,
    "status" "ExtraActivityStatus" NOT NULL DEFAULT 'draft',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "roster_group_id" UUID NOT NULL,
    "indicator_ids" UUID[] DEFAULT ARRAY[]::UUID[],

    CONSTRAINT "extra_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "extra_activity_assignments" (
    "activity_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,

    CONSTRAINT "extra_activity_assignments_pkey" PRIMARY KEY ("activity_id","user_id")
);

-- CreateTable
CREATE TABLE "extra_participations" (
    "id" UUID NOT NULL,
    "activity_id" UUID NOT NULL,
    "person_id" UUID NOT NULL,
    "participation_date" DATE NOT NULL,
    "attended" BOOLEAN NOT NULL DEFAULT true,
    "signature_recorded" BOOLEAN NOT NULL DEFAULT false,
    "duplicate_reason" VARCHAR(500),
    "cancelled_at" TIMESTAMPTZ(3),
    "organization" VARCHAR(255),
    "job_role" VARCHAR(255),
    "observations" TEXT,
    "created_by_id" UUID NOT NULL,

    CONSTRAINT "extra_participations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "extra_projects_code_key" ON "extra_projects"("code");

-- CreateIndex
CREATE INDEX "extra_projects_status_start_date_idx" ON "extra_projects"("status", "start_date");

-- CreateIndex
CREATE UNIQUE INDEX "extra_activities_activity_code_key" ON "extra_activities"("activity_code");

-- CreateIndex
CREATE INDEX "extra_activities_project_id_activity_date_idx" ON "extra_activities"("project_id", "activity_date");

-- CreateIndex
CREATE INDEX "extra_activities_created_by_id_activity_date_idx" ON "extra_activities"("created_by_id", "activity_date");

-- CreateIndex
CREATE INDEX "extra_activity_assignments_user_id_idx" ON "extra_activity_assignments"("user_id");

-- CreateIndex
CREATE INDEX "extra_participations_activity_id_cancelled_at_idx" ON "extra_participations"("activity_id", "cancelled_at");

-- CreateIndex
CREATE INDEX "extra_participations_person_id_cancelled_at_idx" ON "extra_participations"("person_id", "cancelled_at");

-- AddForeignKey
ALTER TABLE "extra_projects" ADD CONSTRAINT "extra_projects_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "extra_activities" ADD CONSTRAINT "extra_activities_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "extra_projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "extra_activities" ADD CONSTRAINT "extra_activities_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "extra_activity_assignments" ADD CONSTRAINT "extra_activity_assignments_activity_id_fkey" FOREIGN KEY ("activity_id") REFERENCES "extra_activities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "extra_activity_assignments" ADD CONSTRAINT "extra_activity_assignments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "extra_participations" ADD CONSTRAINT "extra_participations_activity_id_fkey" FOREIGN KEY ("activity_id") REFERENCES "extra_activities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "extra_participations" ADD CONSTRAINT "extra_participations_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "monitoring_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "extra_participations" ADD CONSTRAINT "extra_participations_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER SEQUENCE psdel_extra_activity_code_seq OWNED BY extra_activities.activity_code;
CREATE UNIQUE INDEX extra_participation_active_unique ON extra_participations (activity_id, person_id) WHERE cancelled_at IS NULL AND duplicate_reason IS NULL;
COMMIT;
