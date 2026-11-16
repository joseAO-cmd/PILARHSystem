-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Quarter" AS ENUM ('Q1', 'Q2', 'Q3', 'Q4');

-- CreateEnum
CREATE TYPE "GroupStatus" AS ENUM ('active', 'retired');

-- CreateEnum
CREATE TYPE "ClosedGroupKind" AS ENUM ('GAG', 'PGAG');

-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('attended', 'absent', 'excused');

-- CreateEnum
CREATE TYPE "user_role" AS ENUM ('administrador', 'user');

-- CreateEnum
CREATE TYPE "program_area" AS ENUM ('PSDEL');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "role" "user_role" NOT NULL,
    "area" "program_area" NOT NULL DEFAULT 'PSDEL',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "must_change_password" BOOLEAN NOT NULL DEFAULT false,
    "credential_version" INTEGER NOT NULL DEFAULT 1,
    "reset_version" INTEGER NOT NULL DEFAULT 0,
    "password_changed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_sessions" (
    "id" CHAR(64) NOT NULL,
    "user_id" UUID NOT NULL,
    "credential_version" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_reset_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "generation" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "used_at" TIMESTAMPTZ(3),

    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "security_events" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "actor_user_id" UUID,
    "event" VARCHAR(48) NOT NULL,
    "details" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "security_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gag_groups" (
    "id" UUID NOT NULL,
    "source_key" CHAR(64),
    "name" VARCHAR(255) NOT NULL,
    "municipality" VARCHAR(150) NOT NULL,
    "community" VARCHAR(200),
    "meeting_day" VARCHAR(40),
    "meeting_time" VARCHAR(80),
    "started_at" DATE,
    "women_count" SMALLINT,
    "girls_count" SMALLINT,
    "boys_count" SMALLINT,
    "weekly_savings_quota" DECIMAL(12,2),
    "representatives" JSONB,
    "volunteer" VARCHAR(255),
    "status" "GroupStatus" NOT NULL DEFAULT 'active',
    "created_by_id" UUID NOT NULL,
    "assigned_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "gag_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gag_quarter_reports" (
    "id" UUID NOT NULL,
    "gag_group_id" UUID NOT NULL,
    "year" SMALLINT NOT NULL,
    "quarter" "Quarter" NOT NULL,
    "previous_savings_balance" DECIMAL(14,2),
    "savings_quarter_total" DECIMAL(14,2),
    "savings_cumulative" DECIMAL(14,2),
    "previous_interest_balance" DECIMAL(14,2),
    "interest_quarter_total" DECIMAL(14,2),
    "interest_cumulative" DECIMAL(14,2),
    "previous_fines_balance" DECIMAL(14,2),
    "fines_quarter_total" DECIMAL(14,2),
    "fines_cumulative" DECIMAL(14,2),
    "total_capital" DECIMAL(14,2),
    "previous_loans_balance" DECIMAL(14,2),
    "loans_quarter_total" DECIMAL(14,2),
    "loans_cumulative" DECIMAL(14,2),
    "group_ratio" DECIMAL(10,4),
    "average_attendance" DECIMAL(6,2),
    "rubric_scores" JSONB,
    "regulation_review_frequency" VARCHAR(150),
    "training_topics" TEXT,
    "training_provider" VARCHAR(255),
    "volunteer" VARCHAR(255),
    "monthly_visits" VARCHAR(120),
    "observations" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "gag_quarter_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gag_monthly_reports" (
    "id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "month" SMALLINT NOT NULL,
    "savings" DECIMAL(14,2),
    "interest" DECIMAL(14,2),
    "fines" DECIMAL(14,2),
    "loans" DECIMAL(14,2),

    CONSTRAINT "gag_monthly_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pgags" (
    "id" UUID NOT NULL,
    "source_key" CHAR(64),
    "name" VARCHAR(255) NOT NULL,
    "location" VARCHAR(255),
    "created_on" DATE,
    "monthly_contribution" DECIMAL(12,2),
    "quarterly_income" DECIMAL(14,2),
    "investment_type" TEXT,
    "action_plan_progress" TEXT,
    "management_actions" TEXT,
    "management_roles" TEXT,
    "coordinating_actors" TEXT,
    "meeting_day" VARCHAR(40),
    "meeting_time" VARCHAR(80),
    "representatives" JSONB,
    "volunteer" VARCHAR(255),
    "rubric_scores" JSONB,
    "regulation_frequency" VARCHAR(150),
    "observations" TEXT,
    "created_by_id" UUID NOT NULL,
    "assigned_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pgags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pgag_memberships" (
    "id" UUID NOT NULL,
    "pgag_id" UUID NOT NULL,
    "gag_group_id" UUID,
    "source_gag_name" VARCHAR(255) NOT NULL,
    "women_count" SMALLINT,
    "monthly_fee" DECIMAL(12,2),
    "role_notes" TEXT,
    "representative" VARCHAR(255),
    "phone" VARCHAR(40),

    CONSTRAINT "pgag_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "retired_groups" (
    "id" UUID NOT NULL,
    "source_key" CHAR(64),
    "kind" "ClosedGroupKind" NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "municipality" VARCHAR(150) NOT NULL,
    "community" VARCHAR(200),
    "started_at" DATE,
    "retired_at" DATE,
    "women_count" SMALLINT,
    "girls_count" SMALLINT,
    "boys_count" SMALLINT,
    "final_savings" DECIMAL(14,2),
    "final_loans" DECIMAL(14,2),
    "reason" TEXT,
    "created_by_id" UUID NOT NULL,
    "assigned_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "retired_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "education_participants" (
    "id" UUID NOT NULL,
    "source_key" CHAR(64),
    "full_name" VARCHAR(255) NOT NULL,
    "gender" VARCHAR(40),
    "phone" VARCHAR(40),
    "location" VARCHAR(255),
    "economic_activity" VARCHAR(255),
    "source_row" INTEGER,
    "created_by_id" UUID NOT NULL,
    "assigned_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "education_participants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "education_sessions" (
    "id" UUID NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "held_at" DATE,
    "municipality" VARCHAR(150),
    "community" VARCHAR(200),
    "topics" TEXT,
    "technician" VARCHAR(255),
    "observations" TEXT,
    "created_by_id" UUID NOT NULL,
    "assigned_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "education_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "education_attendances" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "participant_id" UUID NOT NULL,
    "status" "AttendanceStatus" NOT NULL DEFAULT 'attended',
    "notes" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "education_attendances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "psdel_evidences" (
    "id" UUID NOT NULL,
    "entity_type" VARCHAR(48) NOT NULL,
    "entity_id" UUID NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "original_name" VARCHAR(255),
    "mime_type" VARCHAR(120),
    "file_size" BIGINT,
    "storage_key" VARCHAR(255),
    "external_url" VARCHAR(2048),
    "observations" TEXT,
    "is_voided" BOOLEAN NOT NULL DEFAULT false,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "psdel_evidences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "psdel_audit_logs" (
    "id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "action" VARCHAR(64) NOT NULL,
    "entity" VARCHAR(64) NOT NULL,
    "entity_id" UUID NOT NULL,
    "details" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "psdel_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "psdel_data_imports" (
    "id" UUID NOT NULL,
    "source_name" VARCHAR(255) NOT NULL,
    "content_hash" CHAR(64) NOT NULL,
    "imported_by_id" UUID NOT NULL,
    "imported_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "row_counts" JSONB NOT NULL,

    CONSTRAINT "psdel_data_imports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "user_sessions_user_id_revoked_at_idx" ON "user_sessions"("user_id", "revoked_at");

-- CreateIndex
CREATE INDEX "user_sessions_expires_at_idx" ON "user_sessions"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "password_reset_tokens_token_hash_key" ON "password_reset_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "password_reset_tokens_user_id_used_at_expires_at_idx" ON "password_reset_tokens"("user_id", "used_at", "expires_at");

-- CreateIndex
CREATE INDEX "password_reset_tokens_expires_at_idx" ON "password_reset_tokens"("expires_at");

-- CreateIndex
CREATE INDEX "security_events_user_id_created_at_idx" ON "security_events"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "security_events_event_created_at_idx" ON "security_events"("event", "created_at");

-- CreateIndex
CREATE INDEX "security_events_actor_user_id_created_at_idx" ON "security_events"("actor_user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "gag_groups_source_key_key" ON "gag_groups"("source_key");

-- CreateIndex
CREATE INDEX "gag_groups_status_municipality_name_idx" ON "gag_groups"("status", "municipality", "name");

-- CreateIndex
CREATE INDEX "gag_groups_created_by_id_idx" ON "gag_groups"("created_by_id");

-- CreateIndex
CREATE INDEX "gag_groups_assigned_user_id_idx" ON "gag_groups"("assigned_user_id");

-- CreateIndex
CREATE INDEX "gag_quarter_reports_year_quarter_idx" ON "gag_quarter_reports"("year", "quarter");

-- CreateIndex
CREATE UNIQUE INDEX "gag_quarter_reports_gag_group_id_year_quarter_key" ON "gag_quarter_reports"("gag_group_id", "year", "quarter");

-- CreateIndex
CREATE UNIQUE INDEX "gag_monthly_reports_report_id_month_key" ON "gag_monthly_reports"("report_id", "month");

-- CreateIndex
CREATE UNIQUE INDEX "pgags_source_key_key" ON "pgags"("source_key");

-- CreateIndex
CREATE UNIQUE INDEX "pgags_name_key" ON "pgags"("name");

-- CreateIndex
CREATE INDEX "pgags_created_by_id_idx" ON "pgags"("created_by_id");

-- CreateIndex
CREATE INDEX "pgags_assigned_user_id_idx" ON "pgags"("assigned_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "pgag_memberships_pgag_id_source_gag_name_key" ON "pgag_memberships"("pgag_id", "source_gag_name");

-- CreateIndex
CREATE UNIQUE INDEX "retired_groups_source_key_key" ON "retired_groups"("source_key");

-- CreateIndex
CREATE INDEX "retired_groups_kind_municipality_retired_at_idx" ON "retired_groups"("kind", "municipality", "retired_at");

-- CreateIndex
CREATE INDEX "retired_groups_created_by_id_idx" ON "retired_groups"("created_by_id");

-- CreateIndex
CREATE INDEX "retired_groups_assigned_user_id_idx" ON "retired_groups"("assigned_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "education_participants_source_key_key" ON "education_participants"("source_key");

-- CreateIndex
CREATE INDEX "education_participants_full_name_idx" ON "education_participants"("full_name");

-- CreateIndex
CREATE INDEX "education_participants_phone_idx" ON "education_participants"("phone");

-- CreateIndex
CREATE INDEX "education_participants_created_by_id_idx" ON "education_participants"("created_by_id");

-- CreateIndex
CREATE INDEX "education_participants_assigned_user_id_idx" ON "education_participants"("assigned_user_id");

-- CreateIndex
CREATE INDEX "education_sessions_held_at_municipality_idx" ON "education_sessions"("held_at", "municipality");

-- CreateIndex
CREATE INDEX "education_sessions_created_by_id_idx" ON "education_sessions"("created_by_id");

-- CreateIndex
CREATE INDEX "education_sessions_assigned_user_id_idx" ON "education_sessions"("assigned_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "education_attendances_session_id_participant_id_key" ON "education_attendances"("session_id", "participant_id");

-- CreateIndex
CREATE UNIQUE INDEX "psdel_evidences_storage_key_key" ON "psdel_evidences"("storage_key");

-- CreateIndex
CREATE INDEX "psdel_evidences_entity_type_entity_id_is_voided_idx" ON "psdel_evidences"("entity_type", "entity_id", "is_voided");

-- CreateIndex
CREATE INDEX "psdel_evidences_created_by_id_created_at_idx" ON "psdel_evidences"("created_by_id", "created_at");

-- CreateIndex
CREATE INDEX "psdel_audit_logs_actor_id_created_at_idx" ON "psdel_audit_logs"("actor_id", "created_at");

-- CreateIndex
CREATE INDEX "psdel_audit_logs_entity_entity_id_created_at_idx" ON "psdel_audit_logs"("entity", "entity_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "psdel_data_imports_content_hash_key" ON "psdel_data_imports"("content_hash");

-- CreateIndex
CREATE INDEX "psdel_data_imports_imported_at_idx" ON "psdel_data_imports"("imported_at");

-- AddForeignKey
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_events" ADD CONSTRAINT "security_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_events" ADD CONSTRAINT "security_events_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gag_quarter_reports" ADD CONSTRAINT "gag_quarter_reports_gag_group_id_fkey" FOREIGN KEY ("gag_group_id") REFERENCES "gag_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gag_monthly_reports" ADD CONSTRAINT "gag_monthly_reports_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "gag_quarter_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pgag_memberships" ADD CONSTRAINT "pgag_memberships_pgag_id_fkey" FOREIGN KEY ("pgag_id") REFERENCES "pgags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pgag_memberships" ADD CONSTRAINT "pgag_memberships_gag_group_id_fkey" FOREIGN KEY ("gag_group_id") REFERENCES "gag_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "education_attendances" ADD CONSTRAINT "education_attendances_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "education_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "education_attendances" ADD CONSTRAINT "education_attendances_participant_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "education_participants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
