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
import { GroupsModule } from "./modules/registry/groups/groups.module.js";
import { IndicatorsModule } from "./modules/registry/indicators/indicators.module.js";
import { EvidencesModule } from "./modules/registry/evidences/evidences.module.js";
import { RosterModule } from "./modules/registry/roster/roster.module.js";
import { QualityModule } from "./modules/registry/quality/quality.module.js";
import { ConsultationModule } from "./modules/registry/consultation/consultation.module.js";
import { AnalysisModule } from "./modules/registry/analysis/analysis.module.js";
import { ReportsModule } from "./modules/registry/reports/reports.module.js";
import { PsdelModule } from "./modules/psdel/psdel.module.js";

@Module({
  imports: [
    ThrottlerModule.forRoot({
      throttlers: [
        // In production the browser reaches this single API instance through Next.js.
        // Per-route auth limits are stricter; this protects APIs without throttling normal shared-proxy traffic.
        { name: "ip", ttl: 15 * 60 * 1000, limit: 5000 },
        {
          name: "account",
          ttl: 15 * 60 * 1000,
          limit: 5000,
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
    GroupsModule,
    IndicatorsModule,
    EvidencesModule,
    RosterModule,
    QualityModule,
    ConsultationModule,
    AnalysisModule,
    ReportsModule,
    PsdelModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: AuthSessionGuard },
  ],
})
export class AppModule {}
