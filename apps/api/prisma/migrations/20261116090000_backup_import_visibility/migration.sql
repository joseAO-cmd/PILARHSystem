ALTER TABLE "projects" ADD COLUMN "is_backup_imported" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "group_opinions" ADD COLUMN "is_backup_imported" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "indicators" ADD COLUMN "is_backup_imported" BOOLEAN NOT NULL DEFAULT false;
