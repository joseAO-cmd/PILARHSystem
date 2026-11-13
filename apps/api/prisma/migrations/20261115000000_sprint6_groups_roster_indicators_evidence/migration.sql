-- CreateEnum
CREATE TYPE "RegistryRecordStatus" AS ENUM ('active', 'inactive');

-- CreateEnum
CREATE TYPE "IndicatorMeasurement" AS ENUM ('unique_people', 'participations', 'attendees', 'activities', 'new_people');

-- CreateEnum
CREATE TYPE "EvidenceReviewStatus" AS ENUM ('pending', 'complete');

-- AlterTable
ALTER TABLE "activities" ADD COLUMN     "roster_group_id" UUID;

-- CreateTable
CREATE TABLE "group_opinions" (
    "id" UUID NOT NULL,
    "area" "program_area" NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "department" VARCHAR(120),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "group_opinions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "local_groups" (
    "id" UUID NOT NULL,
    "area" "program_area" NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "project_id" UUID,
    "opinion_id" UUID,
    "department" VARCHAR(120),
    "municipality" VARCHAR(120),
    "village" VARCHAR(120),
    "hamlet" VARCHAR(120),
    "community" VARCHAR(120),
    "observations" TEXT,
    "status" "RegistryRecordStatus" NOT NULL DEFAULT 'active',
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "local_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "local_group_memberships" (
    "id" UUID NOT NULL,
    "area" "program_area" NOT NULL,
    "group_id" UUID NOT NULL,
    "person_id" UUID NOT NULL,
    "name_in_group" VARCHAR(255),
    "status" "RegistryRecordStatus" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "local_group_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "local_group_assignments" (
    "id" UUID NOT NULL,
    "area" "program_area" NOT NULL,
    "group_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "local_group_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roster_imports" (
    "id" UUID NOT NULL,
    "area" "program_area" NOT NULL,
    "content_hash" CHAR(64) NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "total_rows" INTEGER NOT NULL,
    "imported_rows" INTEGER NOT NULL,
    "skipped_rows" INTEGER NOT NULL,
    "imported_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "roster_imports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roster_groups" (
    "id" UUID NOT NULL,
    "area" "program_area" NOT NULL,
    "record_id" VARCHAR(255) NOT NULL,
    "profile_type" VARCHAR(255),
    "organization_type" VARCHAR(255),
    "adjusted_department" VARCHAR(255),
    "department" VARCHAR(255),
    "technician" VARCHAR(255),
    "municipality" VARCHAR(255),
    "village" VARCHAR(255),
    "hamlet" VARCHAR(255),
    "representative" VARCHAR(255),
    "representative_national_id" VARCHAR(255),
    "representative_phone" VARCHAR(255),
    "opinion_name" VARCHAR(255),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "roster_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roster_memberships" (
    "id" UUID NOT NULL,
    "area" "program_area" NOT NULL,
    "person_id" UUID NOT NULL,
    "roster_group_id" UUID NOT NULL,
    "import_id" UUID NOT NULL,
    "source_row" INTEGER NOT NULL,
    "member_name" VARCHAR(255),
    "organization_type" VARCHAR(255),
    "captured_name" VARCHAR(255),
    "reported_age" SMALLINT,
    "reported_age_group" VARCHAR(255),
    "social_group" VARCHAR(255),
    "beneficiary_category" VARCHAR(255),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "roster_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "manual_roster_memberships" (
    "id" UUID NOT NULL,
    "area" "program_area" NOT NULL,
    "person_id" UUID NOT NULL,
    "roster_group_id" UUID NOT NULL,
    "member_name" VARCHAR(255),
    "status" "RegistryRecordStatus" NOT NULL DEFAULT 'active',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "manual_roster_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "indicators" (
    "id" UUID NOT NULL,
    "area" "program_area" NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "unit" VARCHAR(255) NOT NULL,
    "target" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "description" TEXT,
    "measurement" "IndicatorMeasurement" NOT NULL,
    "sex_catalog_id" UUID,
    "project_id" UUID,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "indicators_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_indicators" (
    "id" UUID NOT NULL,
    "area" "program_area" NOT NULL,
    "activity_id" UUID NOT NULL,
    "indicator_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_indicators_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evidences" (
    "id" UUID NOT NULL,
    "area" "program_area" NOT NULL,
    "activity_id" UUID NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "type" VARCHAR(120) NOT NULL,
    "review_status" "EvidenceReviewStatus" NOT NULL DEFAULT 'pending',
    "storage_key" VARCHAR(255),
    "original_name" VARCHAR(255),
    "mime_type" VARCHAR(120),
    "file_size" BIGINT,
    "external_url" VARCHAR(2048),
    "observations" TEXT,
    "is_voided" BOOLEAN NOT NULL DEFAULT false,
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "evidences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "group_opinions_area_department_idx" ON "group_opinions"("area", "department");

-- CreateIndex
CREATE UNIQUE INDEX "group_opinions_id_area_key" ON "group_opinions"("id", "area");

-- CreateIndex
CREATE UNIQUE INDEX "group_opinions_area_name_key" ON "group_opinions"("area", "name");

-- CreateIndex
CREATE INDEX "local_groups_area_status_department_municipality_idx" ON "local_groups"("area", "status", "department", "municipality");

-- CreateIndex
CREATE INDEX "local_groups_project_id_area_idx" ON "local_groups"("project_id", "area");

-- CreateIndex
CREATE UNIQUE INDEX "local_groups_id_area_key" ON "local_groups"("id", "area");

-- CreateIndex
CREATE UNIQUE INDEX "local_groups_area_name_key" ON "local_groups"("area", "name");

-- CreateIndex
CREATE UNIQUE INDEX "local_group_memberships_person_id_key" ON "local_group_memberships"("person_id");

-- CreateIndex
CREATE INDEX "local_group_memberships_area_group_id_status_idx" ON "local_group_memberships"("area", "group_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "local_group_memberships_id_area_key" ON "local_group_memberships"("id", "area");

-- CreateIndex
CREATE UNIQUE INDEX "local_group_memberships_group_id_person_id_key" ON "local_group_memberships"("group_id", "person_id");

-- CreateIndex
CREATE INDEX "local_group_assignments_area_user_id_idx" ON "local_group_assignments"("area", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "local_group_assignments_group_id_user_id_key" ON "local_group_assignments"("group_id", "user_id");

-- CreateIndex
CREATE INDEX "roster_imports_area_created_at_idx" ON "roster_imports"("area", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "roster_imports_id_area_key" ON "roster_imports"("id", "area");

-- CreateIndex
CREATE UNIQUE INDEX "roster_imports_area_content_hash_key" ON "roster_imports"("area", "content_hash");

-- CreateIndex
CREATE INDEX "roster_groups_area_department_municipality_idx" ON "roster_groups"("area", "department", "municipality");

-- CreateIndex
CREATE UNIQUE INDEX "roster_groups_id_area_key" ON "roster_groups"("id", "area");

-- CreateIndex
CREATE UNIQUE INDEX "roster_groups_area_record_id_key" ON "roster_groups"("area", "record_id");

-- CreateIndex
CREATE UNIQUE INDEX "roster_memberships_person_id_key" ON "roster_memberships"("person_id");

-- CreateIndex
CREATE INDEX "roster_memberships_area_roster_group_id_idx" ON "roster_memberships"("area", "roster_group_id");

-- CreateIndex
CREATE UNIQUE INDEX "roster_memberships_import_id_source_row_key" ON "roster_memberships"("import_id", "source_row");

-- CreateIndex
CREATE UNIQUE INDEX "roster_memberships_person_id_area_key" ON "roster_memberships"("person_id", "area");

-- CreateIndex
CREATE UNIQUE INDEX "manual_roster_memberships_person_id_key" ON "manual_roster_memberships"("person_id");

-- CreateIndex
CREATE INDEX "manual_roster_memberships_area_roster_group_id_idx" ON "manual_roster_memberships"("area", "roster_group_id");

-- CreateIndex
CREATE UNIQUE INDEX "manual_roster_memberships_person_id_area_key" ON "manual_roster_memberships"("person_id", "area");

-- CreateIndex
CREATE INDEX "indicators_area_is_active_sort_order_idx" ON "indicators"("area", "is_active", "sort_order");

-- CreateIndex
CREATE INDEX "indicators_project_id_area_idx" ON "indicators"("project_id", "area");

-- CreateIndex
CREATE UNIQUE INDEX "indicators_id_area_key" ON "indicators"("id", "area");

-- CreateIndex
CREATE INDEX "activity_indicators_area_indicator_id_idx" ON "activity_indicators"("area", "indicator_id");

-- CreateIndex
CREATE UNIQUE INDEX "activity_indicators_activity_id_indicator_id_key" ON "activity_indicators"("activity_id", "indicator_id");

-- CreateIndex
CREATE UNIQUE INDEX "evidences_storage_key_key" ON "evidences"("storage_key");

-- CreateIndex
CREATE INDEX "evidences_area_activity_id_is_voided_review_status_idx" ON "evidences"("area", "activity_id", "is_voided", "review_status");

-- CreateIndex
CREATE UNIQUE INDEX "evidences_id_area_key" ON "evidences"("id", "area");

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_roster_group_id_area_fkey" FOREIGN KEY ("roster_group_id", "area") REFERENCES "roster_groups"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_opinions" ADD CONSTRAINT "group_opinions_created_by_id_area_fkey" FOREIGN KEY ("created_by_id", "area") REFERENCES "users"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_groups" ADD CONSTRAINT "local_groups_project_id_area_fkey" FOREIGN KEY ("project_id", "area") REFERENCES "projects"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_groups" ADD CONSTRAINT "local_groups_opinion_id_area_fkey" FOREIGN KEY ("opinion_id", "area") REFERENCES "group_opinions"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_groups" ADD CONSTRAINT "local_groups_created_by_id_area_fkey" FOREIGN KEY ("created_by_id", "area") REFERENCES "users"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_groups" ADD CONSTRAINT "local_groups_updated_by_id_area_fkey" FOREIGN KEY ("updated_by_id", "area") REFERENCES "users"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_group_memberships" ADD CONSTRAINT "local_group_memberships_group_id_area_fkey" FOREIGN KEY ("group_id", "area") REFERENCES "local_groups"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_group_memberships" ADD CONSTRAINT "local_group_memberships_person_id_area_fkey" FOREIGN KEY ("person_id", "area") REFERENCES "people"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_group_assignments" ADD CONSTRAINT "local_group_assignments_group_id_area_fkey" FOREIGN KEY ("group_id", "area") REFERENCES "local_groups"("id", "area") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_group_assignments" ADD CONSTRAINT "local_group_assignments_user_id_area_fkey" FOREIGN KEY ("user_id", "area") REFERENCES "users"("id", "area") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roster_imports" ADD CONSTRAINT "roster_imports_imported_by_id_area_fkey" FOREIGN KEY ("imported_by_id", "area") REFERENCES "users"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roster_memberships" ADD CONSTRAINT "roster_memberships_person_id_area_fkey" FOREIGN KEY ("person_id", "area") REFERENCES "people"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roster_memberships" ADD CONSTRAINT "roster_memberships_roster_group_id_area_fkey" FOREIGN KEY ("roster_group_id", "area") REFERENCES "roster_groups"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roster_memberships" ADD CONSTRAINT "roster_memberships_import_id_area_fkey" FOREIGN KEY ("import_id", "area") REFERENCES "roster_imports"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manual_roster_memberships" ADD CONSTRAINT "manual_roster_memberships_person_id_area_fkey" FOREIGN KEY ("person_id", "area") REFERENCES "people"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manual_roster_memberships" ADD CONSTRAINT "manual_roster_memberships_roster_group_id_area_fkey" FOREIGN KEY ("roster_group_id", "area") REFERENCES "roster_groups"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manual_roster_memberships" ADD CONSTRAINT "manual_roster_memberships_created_by_id_area_fkey" FOREIGN KEY ("created_by_id", "area") REFERENCES "users"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "indicators" ADD CONSTRAINT "indicators_project_id_area_fkey" FOREIGN KEY ("project_id", "area") REFERENCES "projects"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "indicators" ADD CONSTRAINT "indicators_sex_catalog_id_area_fkey" FOREIGN KEY ("sex_catalog_id", "area") REFERENCES "catalog_items"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "indicators" ADD CONSTRAINT "indicators_created_by_id_area_fkey" FOREIGN KEY ("created_by_id", "area") REFERENCES "users"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "indicators" ADD CONSTRAINT "indicators_updated_by_id_area_fkey" FOREIGN KEY ("updated_by_id", "area") REFERENCES "users"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_indicators" ADD CONSTRAINT "activity_indicators_activity_id_area_fkey" FOREIGN KEY ("activity_id", "area") REFERENCES "activities"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_indicators" ADD CONSTRAINT "activity_indicators_indicator_id_area_fkey" FOREIGN KEY ("indicator_id", "area") REFERENCES "indicators"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidences" ADD CONSTRAINT "evidences_activity_id_area_fkey" FOREIGN KEY ("activity_id", "area") REFERENCES "activities"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidences" ADD CONSTRAINT "evidences_created_by_id_area_fkey" FOREIGN KEY ("created_by_id", "area") REFERENCES "users"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidences" ADD CONSTRAINT "evidences_updated_by_id_area_fkey" FOREIGN KEY ("updated_by_id", "area") REFERENCES "users"("id", "area") ON DELETE RESTRICT ON UPDATE CASCADE;
