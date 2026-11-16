import "dotenv/config";
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/psdel/schema.prisma",
  migrations: { path: "prisma/psdel/migrations" },
  datasource: { url: env("PSDEL_MIGRATION_DATABASE_URL") },
});
