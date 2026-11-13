-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('active', 'closed');

-- CreateEnum
CREATE TYPE "PersonStatus" AS ENUM ('active', 'inactive');

-- CreateEnum
CREATE TYPE "ActivityStatus" AS ENUM ('draft', 'active', 'cancelled');

-- CreateEnum
CREATE TYPE "ParticipationStatus" AS ENUM ('active', 'cancelled');

-- CreateEnum
CREATE TYPE "CatalogType" AS ENUM ('activity_type', 'sex', 'modality', 'age_range', 'evidence_type', 'evidence_status');

-- CreateTable
CREATE TABLE "projects" (
    "id" UUID NOT NULL,
    "area" "program_area" NOT NULL,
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
    "status" "ProjectStatus" NOT NULL DEFAULT 'active',
    "closed_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "catalog_items" (
    "id" UUID NOT NULL,
    "area" "program_area" NOT NULL,
    "type" "CatalogType" NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "value" VARCHAR(120),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "catalog_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "people" (
    "id" UUID NOT NULL,
    "area" "program_area" NOT NULL,
    "person_code" VARCHAR(40) NOT NULL,
    "first_names" VARCHAR(255) NOT NULL,
    "last_names" VARCHAR(255) NOT NULL,
    "national_id" VARCHAR(40),
    "sex_catalog_id" UUID,
    "birth_date" DATE,
    "ethnic_group" VARCHAR(255),
    "disability" VARCHAR(255),
    "phone" VARCHAR(80),
    "email" VARCHAR(254),
    "department" VARCHAR(120),
    "municipality" VARCHAR(120),
    "village" VARCHAR(120),
    "hamlet" VARCHAR(120),
    "community" VARCHAR(120),
    "organization" VARCHAR(255),
    "job_role" VARCHAR(255),
    "status" "PersonStatus" NOT NULL DEFAULT 'active',
    "observations" TEXT,
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "people_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "person_assignments" (
    "id" UUID NOT NULL,
    "area" "program_area" NOT NULL,
    "person_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "person_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activities" (
    "id" UUID NOT NULL,
    "area" "program_area" NOT NULL,
    "activity_code" VARCHAR(40) NOT NULL,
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
    "status" "ActivityStatus" NOT NULL DEFAULT 'draft',
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_assignments" (
    "id" UUID NOT NULL,
    "area" "program_area" NOT NULL,
    "activity_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "participations" (
    "id" UUID NOT NULL,
    "area" "program_area" NOT NULL,
    "participation_code" VARCHAR(40) NOT NULL,
    "activity_id" UUID NOT NULL,
    "person_id" UUID NOT NULL,
    "participation_date" DATE NOT NULL,
    "attended" BOOLEAN NOT NULL DEFAULT true,
    "signature_recorded" BOOLEAN NOT NULL DEFAULT false,
    "duplicate_confirmed" BOOLEAN NOT NULL DEFAULT false,
    "duplicate_reason" VARCHAR(500),
    "status" "ParticipationStatus" NOT NULL DEFAULT 'active',
    "organization" VARCHAR(255),
    "job_role" VARCHAR(255),
    "observations" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "participations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "area" "program_area" NOT NULL,
    "actor_id" UUID NOT NULL,
    "entity_type" VARCHAR(48) NOT NULL,
    "entity_id" UUID NOT NULL,
    "action" VARCHAR(32) NOT NULL,
    "fields" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- Active non-confirmed attendance can exist only once per person and activity.
CREATE UNIQUE INDEX "participations_active_person_activity_key"
  ON "participations"("activity_id", "person_id")
  WHERE "status" = 'active' AND "duplicate_confirmed" = false;

-- CreateIndex
CREATE INDEX "projects_area_status_start_date_idx" ON "projects"("area", "status", "start_date");

-- CreateIndex
CREATE UNIQUE INDEX "projects_id_area_key" ON "projects"("id", "area");

-- CreateIndex
CREATE UNIQUE INDEX "projects_area_code_key" ON "projects"("area", "code");

-- CreateIndex
CREATE INDEX "catalog_items_area_type_is_active_sort_order_idx" ON "catalog_items"("area", "type", "is_active", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "catalog_items_id_area_key" ON "catalog_items"("id", "area");

-- CreateIndex
CREATE UNIQUE INDEX "catalog_items_area_type_name_key" ON "catalog_items"("area", "type", "name");

-- CreateIndex
CREATE UNIQUE INDEX "people_person_code_key" ON "people"("person_code");

-- CreateIndex
CREATE INDEX "people_area_status_last_names_first_names_idx" ON "people"("area", "status", "last_names", "first_names");

-- CreateIndex
CREATE INDEX "people_created_by_id_area_idx" ON "people"("created_by_id", "area");

-- CreateIndex
CREATE UNIQUE INDEX "people_id_area_key" ON "people"("id", "area");

-- CreateIndex
CREATE UNIQUE INDEX "people_area_national_id_key" ON "people"("area", "national_id");

-- CreateIndex
CREATE INDEX "person_assignments_user_id_area_idx" ON "person_assignments"("user_id", "area");

-- CreateIndex
CREATE UNIQUE INDEX "person_assignments_person_id_user_id_key" ON "person_assignments"("person_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "activities_activity_code_key" ON "activities"("activity_code");

-- CreateIndex
CREATE INDEX "activities_area_status_activity_date_idx" ON "activities"("area", "status", "activity_date");

-- CreateIndex
CREATE INDEX "activities_project_id_area_activity_date_idx" ON "activities"("project_id", "area", "activity_date");

-- CreateIndex
CREATE INDEX "activities_created_by_id_area_idx" ON "activities"("created_by_id", "area");

-- CreateIndex
CREATE UNIQUE INDEX "activities_id_area_key" ON "activities"("id", "area");

-- CreateIndex
CREATE INDEX "activity_assignments_user_id_area_idx" ON "activity_assignments"("user_id", "area");

-- CreateIndex
CREATE UNIQUE INDEX "activity_assignments_activity_id_user_id_key" ON "activity_assignments"("activity_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "participations_participation_code_key" ON "participations"("participation_code");

-- CreateIndex
CREATE INDEX "participations_activity_id_area_status_idx" ON "participations"("activity_id", "area", "status");

-- CreateIndex
CREATE INDEX "participations_person_id_area_status_idx" ON "participations"("person_id", "area", "status");

-- CreateIndex
CREATE UNIQUE INDEX "participations_id_area_key" ON "participations"("id", "area");

-- CreateIndex
CREATE INDEX "audit_logs_area_entity_type_entity_id_created_at_idx" ON "audit_logs"("area", "entity_type", "entity_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_actor_id_area_created_at_idx" ON "audit_logs"("actor_id", "area", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "users_id_area_key" ON "users"("id", "area");

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_created_by_id_area_fkey" FOREIGN KEY ("created_by_id", "area") REFERENCES "users"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_updated_by_id_area_fkey" FOREIGN KEY ("updated_by_id", "area") REFERENCES "users"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_items_created_by_id_area_fkey" FOREIGN KEY ("created_by_id", "area") REFERENCES "users"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "people" ADD CONSTRAINT "people_created_by_id_area_fkey" FOREIGN KEY ("created_by_id", "area") REFERENCES "users"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "people" ADD CONSTRAINT "people_updated_by_id_area_fkey" FOREIGN KEY ("updated_by_id", "area") REFERENCES "users"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "people" ADD CONSTRAINT "people_sex_catalog_id_area_fkey" FOREIGN KEY ("sex_catalog_id", "area") REFERENCES "catalog_items"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "person_assignments" ADD CONSTRAINT "person_assignments_person_id_area_fkey" FOREIGN KEY ("person_id", "area") REFERENCES "people"("id", "area") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "person_assignments" ADD CONSTRAINT "person_assignments_user_id_area_fkey" FOREIGN KEY ("user_id", "area") REFERENCES "users"("id", "area") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_project_id_area_fkey" FOREIGN KEY ("project_id", "area") REFERENCES "projects"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_type_catalog_id_area_fkey" FOREIGN KEY ("type_catalog_id", "area") REFERENCES "catalog_items"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_modality_catalog_id_area_fkey" FOREIGN KEY ("modality_catalog_id", "area") REFERENCES "catalog_items"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_created_by_id_area_fkey" FOREIGN KEY ("created_by_id", "area") REFERENCES "users"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_updated_by_id_area_fkey" FOREIGN KEY ("updated_by_id", "area") REFERENCES "users"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_assignments" ADD CONSTRAINT "activity_assignments_activity_id_area_fkey" FOREIGN KEY ("activity_id", "area") REFERENCES "activities"("id", "area") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_assignments" ADD CONSTRAINT "activity_assignments_user_id_area_fkey" FOREIGN KEY ("user_id", "area") REFERENCES "users"("id", "area") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "participations" ADD CONSTRAINT "participations_activity_id_area_fkey" FOREIGN KEY ("activity_id", "area") REFERENCES "activities"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "participations" ADD CONSTRAINT "participations_person_id_area_fkey" FOREIGN KEY ("person_id", "area") REFERENCES "people"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "participations" ADD CONSTRAINT "participations_created_by_id_area_fkey" FOREIGN KEY ("created_by_id", "area") REFERENCES "users"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_area_fkey" FOREIGN KEY ("actor_id", "area") REFERENCES "users"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;
