import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { AuthModule } from "./modules/auth/auth.module.js";
import { AuthSessionGuard } from "./modules/auth/auth-session.guard.js";
import { CsrfGuard } from "./modules/auth/csrf.guard.js";
import { PrismaModule } from "./infrastructure/database/prisma.module.js";
import { StatusModule } from "./modules/status/status.module.js";
import { AccountsModule } from "./modules/accounts/accounts.module.js";
import { ProjectsModule } from "./modules/registry/projects/projects.module.js";
import { CatalogsModule } from "./modules/registry/catalogs/catalogs.module.js";
import { PeopleModule } from "./modules/registry/people/people.module.js";
import { ActivitiesModule } from "./modules/registry/activities/activities.module.js";

@Module({
  imports: [
    ThrottlerModule.forRoot({
      throttlers: [
        { name: "ip", ttl: 15 * 60 * 1000, limit: 100 },
        {
          name: "account",
          ttl: 15 * 60 * 1000,
          limit: 100,
          getTracker: (request: { ip?: string; body?: { email?: unknown } }) => {
            const email = typeof request.body?.email === "string"
              ? request.body.email.trim().normalize("NFC").toLowerCase()
              : "";
            return `${request.ip ?? "unknown"}:${email}`;
          },
        },
      ],
    }),
    PrismaModule,
    AuthModule,
    StatusModule,
    AccountsModule,
    ProjectsModule,
    CatalogsModule,
    PeopleModule,
    ActivitiesModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: AuthSessionGuard },
  ],
})
export class AppModule {}
