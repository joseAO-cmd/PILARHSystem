CREATE TYPE "PsdelModule" AS ENUM ('education', 'gag');
ALTER TABLE "users" ADD COLUMN "psdel_module" "PsdelModule";
