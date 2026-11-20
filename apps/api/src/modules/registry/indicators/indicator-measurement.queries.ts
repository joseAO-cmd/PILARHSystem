import { ConflictException, Injectable } from "@nestjs/common";
import { ActivityStatus, IndicatorMeasurement, ParticipationStatus, UserRole, type Prisma } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import type { AuthenticatedPrincipal } from "../../auth/auth.types.js";
import { activityAccessWhere, personAccessWhere } from "../common/access-filters.js";
import type { AnalysisFilterDto } from "../registry.dto.js";

@Injectable()
export class IndicatorMeasurementQueries {
  constructor(private readonly prisma: PrismaService) {}

  async measure(principal: AuthenticatedPrincipal, indicator: { id: string; measurement: IndicatorMeasurement; sexCatalogId: string | null; projectId: string | null }, filters: AnalysisFilterDto) {
    const from = filters.startDate ? new Date(`${filters.startDate.slice(0, 10)}T00:00:00.000Z`) : undefined;
    const until = filters.endDate ? new Date(`${filters.endDate.slice(0, 10)}T00:00:00.000Z`) : undefined;
    if (from && until && from > until) throw new ConflictException("La fecha inicial no puede ser posterior a la fecha final.");
    const activities: Prisma.ActivityWhereInput = {
      AND: [activityAccessWhere(principal), { area: principal.area, status: ActivityStatus.active, activityIndicators: { some: { area: principal.area, indicatorId: indicator.id } } },
        ...(filters.projectId ? [{ projectId: filters.projectId }] : []),
        ...(filters.department ? [{ department: { equals: filters.department, mode: "insensitive" as const } }] : []),
        ...(filters.municipality ? [{ municipality: { equals: filters.municipality, mode: "insensitive" as const } }] : []),
        ...(from || until ? [{ activityDate: { gte: from, lte: until } }] : []),
      ],
    };
    if (indicator.measurement === IndicatorMeasurement.activities) return this.prisma.activity.count({ where: activities });
    const participationWhere = { area: principal.area, status: ParticipationStatus.active, activity: activities, ...(indicator.measurement === IndicatorMeasurement.attendees ? { attended: true } : {}), ...(indicator.sexCatalogId ? { person: { sexCatalogId: indicator.sexCatalogId } } : {}) };
    if (indicator.measurement === IndicatorMeasurement.participations || indicator.measurement === IndicatorMeasurement.attendees) return this.prisma.participation.count({ where: participationWhere });
    if (indicator.measurement === IndicatorMeasurement.new_people) {
      const projectId = filters.projectId ?? indicator.projectId;
      const locationOrDate = Boolean(filters.department || filters.municipality || from || until);
      return this.prisma.person.count({ where: {
        AND: [personAccessWhere(principal), {
          status: "active",
          importedMembership: { is: null },
          ...(indicator.sexCatalogId ? { sexCatalogId: indicator.sexCatalogId } : {}),
          ...(projectId || locationOrDate ? { participations: { some: {
            area: principal.area,
            status: ParticipationStatus.active,
            ...(principal.role === UserRole.user ? { createdById: principal.id } : {}),
            activity: { AND: [
              activityAccessWhere(principal),
              ...(projectId ? [{ projectId }] : []),
              ...(filters.department ? [{ department: { equals: filters.department, mode: "insensitive" as const } }] : []),
              ...(filters.municipality ? [{ municipality: { equals: filters.municipality, mode: "insensitive" as const } }] : []),
              ...(from || until ? [{ activityDate: { gte: from, lte: until } }] : []),
            ] },
          } } } : {}),
        }],
      } });
    }
    const grouped = await this.prisma.participation.groupBy({
      by: ["personId"],
      where: participationWhere,
      _min: { participationDate: true },
    });
    return grouped.length;
  }
}
