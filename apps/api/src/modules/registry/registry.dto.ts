import { Transform, Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsEmail, IsEnum, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from "class-validator";
import { ActivityStatus, CatalogType, EvidenceReviewStatus, IndicatorMeasurement, ParticipationStatus, PersonStatus, ProjectStatus, RegistryRecordStatus } from "../../generated/prisma/client.js";

const clean = ({ value }: { value: unknown }) => typeof value === "string" ? value.trim().normalize("NFC") : value;

export class RegistryListQueryDto {
  @IsOptional() @IsUUID()
  groupId?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(100)
  search = "";
  @IsOptional() @Transform(clean) @IsString() @MaxLength(40)
  nationalId?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  organization?: string;
  @IsOptional() @IsIn(["new", "old"])
  registrationType?: "new" | "old";
  @IsOptional() @IsIn(["all", "active", "inactive"])
  status: "all" | "active" | "inactive" = "all";
  @IsOptional() @IsUUID()
  projectId?: string;
  @IsOptional() @IsDateString()
  activityDate?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  technician?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(120)
  department?: string;
  @IsOptional() @IsUUID()
  opinionId?: string;
  @IsOptional() @Transform(({ value }) => Number(value ?? 1)) @IsInt() @Min(1) @Max(10000)
  page = 1;
}

export class PeopleListQueryDto extends RegistryListQueryDto {
  @IsOptional()
  @Transform(({ value }) => typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value)
  @IsInt() @Min(0) @Max(2147483647)
  participationCount?: number;
}

export class ProjectWriteDto {
  @IsOptional() @IsIn(["active", "closed"])
  status?: "active" | "closed";
  @Transform(clean) @IsString() @MinLength(2) @MaxLength(255)
  name!: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(80)
  code?: string;
  @Transform(clean) @IsString() @MinLength(2) @MaxLength(255)
  implementingOrganization!: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  donor?: string;
  @IsDateString()
  startDate!: string;
  @IsOptional() @IsDateString()
  endDate?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(10000)
  generalObjective?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(10000)
  targetPopulation?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(10000)
  geographicCoverage?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  monitoringLead?: string;
}

export class CatalogWriteDto {
  @IsEnum(CatalogType)
  type!: CatalogType;
  @Transform(clean) @IsString() @MinLength(1) @MaxLength(120)
  name!: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(120)
  value?: string;
  @Transform(({ value }) => Number(value ?? 0)) @IsInt() @Min(0) @Max(10000)
  sortOrder = 0;
}

export class CatalogListQueryDto {
  @IsOptional() @IsEnum(CatalogType)
  type?: CatalogType;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(100)
  search = "";
}

export class PersonWriteDto {
  @Transform(clean) @IsString() @MinLength(1) @MaxLength(255)
  firstNames!: string;
  @Transform(clean) @IsString() @MinLength(1) @MaxLength(255)
  lastNames!: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(40)
  nationalId?: string;
  @IsOptional() @IsUUID()
  sexCatalogId?: string;
  @IsOptional() @IsDateString()
  birthDate?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  ethnicGroup?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  disability?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(80)
  phone?: string;
  @IsOptional() @Transform(({ value }) => typeof value === "string" ? value.trim().normalize("NFC").toLowerCase() : value) @IsEmail() @MaxLength(254)
  email?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(120)
  department?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(120)
  municipality?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(120)
  village?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(120)
  hamlet?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(120)
  community?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  organization?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  jobRole?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(10000)
  observations?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(500) @IsUUID("all", { each: true })
  assignedUserIds?: string[];
}

export class ActivityRosterParticipantDto {
  @IsUUID()
  personId!: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(5000)
  observations?: string;
  @IsOptional() @IsBoolean()
  signatureRecorded = true;
}

export class ParticipationRosterBatchDto {
  @IsArray() @ArrayMaxSize(1000) @ValidateNested({ each: true }) @Type(() => ActivityRosterParticipantDto)
  participants!: ActivityRosterParticipantDto[];
}

export class ActivityWriteDto {
  @IsUUID()
  projectId!: string;
  @IsDateString()
  activityDate!: string;
  @IsOptional() @Matches(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
  startTime?: string;
  @IsOptional() @Matches(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
  endTime?: string;
  @Transform(clean) @IsString() @MinLength(1) @MaxLength(255)
  leadTechnician!: string;
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(255, { each: true })
  fieldTechnicians?: string[];
  @IsOptional() @IsUUID()
  typeCatalogId?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  component?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  result?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  operationalPlanActivity?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  thematicArea?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  topic?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  subtopic?: string;
  @IsOptional() @IsUUID()
  modalityCatalogId?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  methodology?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(120)
  department?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(120)
  municipality?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(120)
  village?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(120)
  hamlet?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(120)
  community?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(120)
  microbasin?: string;
  @IsOptional() @Transform(({ value }) => typeof value === "string" || typeof value === "number" ? Number(value) : value) @IsNumber() @Min(-90) @Max(90)
  latitude?: number;
  @IsOptional() @Transform(({ value }) => typeof value === "string" || typeof value === "number" ? Number(value) : value) @IsNumber() @Min(-180) @Max(180)
  longitude?: number;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(10000)
  objective?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(30000)
  description?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(10000)
  observations?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  recordingResponsible?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(500) @IsUUID("all", { each: true })
  assignedUserIds?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(100) @IsUUID("all", { each: true })
  indicatorIds?: string[];
  @IsOptional() @IsUUID()
  rosterGroupId?: string | null;
  @IsOptional() @IsIn([ActivityStatus.draft, ActivityStatus.active])
  status?: ActivityStatus;
  @IsOptional() @IsArray() @ArrayMaxSize(1000) @IsUUID("all", { each: true })
  rosterPersonIds?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(1000) @ValidateNested({ each: true }) @Type(() => ActivityRosterParticipantDto)
  rosterParticipants?: ActivityRosterParticipantDto[];
}

export class ParticipationWriteDto {
  @IsUUID()
  personId!: string;
  @IsDateString()
  participationDate!: string;
  @IsOptional() @IsBoolean()
  attended?: boolean;
  @IsOptional() @IsBoolean()
  signatureRecorded?: boolean;
  @IsOptional() @IsBoolean()
  duplicateConfirmed?: boolean;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(500)
  duplicateReason?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  organization?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  jobRole?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(10000)
  observations?: string;
}

export class ParticipationUpdateDto {
  @IsOptional() @IsDateString()
  participationDate?: string;
  @IsOptional() @IsBoolean()
  attended?: boolean;
  @IsOptional() @IsBoolean()
  signatureRecorded?: boolean;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  organization?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  jobRole?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(10000)
  observations?: string;
}

export class ActivityStateDto {
  @IsEnum(ActivityStatus)
  status!: ActivityStatus;
}

export class ProjectCloseDto {
  @IsEnum(ProjectStatus)
  status!: ProjectStatus;
}

export class PersonStateDto {
  @IsEnum(PersonStatus)
  status!: PersonStatus;
}

export class ParticipationStateDto {
  @IsEnum(ParticipationStatus)
  status!: ParticipationStatus;
}

export class GroupWriteDto {
  @Transform(clean) @IsString() @MinLength(2) @MaxLength(255)
  name!: string;
  @IsOptional() @IsUUID()
  projectId?: string;
  @IsOptional() @IsUUID()
  opinionId?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(120)
  department?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(120)
  municipality?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(120)
  village?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(120)
  hamlet?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(120)
  community?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(10000)
  observations?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(500) @IsUUID("all", { each: true })
  assignedUserIds?: string[];
}

export class GroupOpinionWriteDto {
  @Transform(clean) @IsString() @MinLength(2) @MaxLength(255)
  name!: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(120)
  department?: string;
}

export class GroupMembershipWriteDto {
  @IsUUID()
  personId!: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  nameInGroup?: string;
}

export class IndicatorWriteDto {
  @Transform(clean) @IsString() @MinLength(2) @MaxLength(255)
  name!: string;
  @Transform(clean) @IsString() @MinLength(1) @MaxLength(255)
  unit!: string;
  @Transform(({ value }) => Number(value ?? 0)) @IsNumber() @Min(0) @Max(99999999.99)
  target = 0;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(10000)
  description?: string;
  @IsEnum(IndicatorMeasurement)
  measurement!: IndicatorMeasurement;
  @IsOptional() @IsUUID()
  sexCatalogId?: string;
  @IsOptional() @IsUUID()
  projectId?: string;
  @Transform(({ value }) => Number(value ?? 0)) @IsInt() @Min(0) @Max(10000)
  sortOrder = 0;
}

export class EvidenceWriteDto {
  @Transform(clean) @IsString() @MinLength(2) @MaxLength(255)
  name!: string;
  @IsString() @MinLength(1) @MaxLength(120)
  type!: string;
  @IsOptional() @IsEnum(EvidenceReviewStatus)
  reviewStatus?: EvidenceReviewStatus;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(2048)
  externalUrl?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(10000)
  observations?: string;
}

export class IndicatorStatusDto {
  @IsBoolean()
  isActive!: boolean;
}

export class EvidenceStatusDto {
  @IsEnum(EvidenceReviewStatus)
  reviewStatus!: EvidenceReviewStatus;
}

export class EvidenceListQueryDto {
  @IsOptional() @Transform(({ value }) => value === true || value === "true") @IsBoolean()
  includeVoided = false;
}

export class GroupStateDto {
  @IsEnum(RegistryRecordStatus)
  status!: RegistryRecordStatus;
}

export class AnalysisFilterDto {
  @IsOptional() @IsUUID()
  projectId?: string;
  @IsOptional() @IsDateString()
  startDate?: string;
  @IsOptional() @IsDateString()
  endDate?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(120)
  department?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(120)
  municipality?: string;
  @IsOptional() @IsUUID()
  indicatorId?: string;
  @IsOptional() @IsUUID()
  activityTypeId?: string;
  @IsOptional() @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  month?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  technician?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  topic?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(200)
  community?: string;
  @IsOptional() @IsUUID()
  sexCatalogId?: string;
  @IsOptional() @IsIn(["0-5", "6-11", "12-17", "18-29", "30-59", "60+"])
  ageGroup?: "0-5" | "6-11" | "12-17" | "18-29" | "30-59" | "60+";
  @IsOptional() @IsIn(["new", "roster"])
  peopleAge?: "new" | "roster";
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  organization?: string;
}

export class QualityListQueryDto extends AnalysisFilterDto {
  @IsOptional() @IsUUID()
  activityId?: string;
  @IsOptional() @Transform(({ value }) => Number(value ?? 1)) @IsInt() @Min(1) @Max(10000)
  page = 1;
}

export class ObservationQueryDto extends AnalysisFilterDto {
  @IsOptional() @IsUUID()
  activityId?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(1000)
  observationText?: string;
  @IsOptional() @IsDateString()
  registrationDate?: string;
  declare technician?: string;
  @IsOptional() @Transform(({ value }) => Number(value ?? 1)) @IsInt() @Min(1) @Max(10000)
  page = 1;
}

export class GroupParticipationQueryDto extends AnalysisFilterDto {
  @IsOptional() @Transform(({ value }) => Number(value ?? 1)) @IsInt() @Min(1) @Max(10000)
  page = 1;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  opinion?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  groupDepartment?: string;
}

export class ConsultationQueryDto extends AnalysisFilterDto {
  @IsOptional() @Transform(clean) @IsString() @MaxLength(120)
  search = "";
  @IsOptional() @IsIn(["activities", "people", "groups", "participations", "evidences"])
  entity: "activities" | "people" | "groups" | "participations" | "evidences" = "activities";
  @IsOptional() @IsIn(["all", "active", "inactive"])
  status: "all" | "active" | "inactive" = "all";
  @IsOptional() @IsIn(["date", "name", "code"])
  sortBy: "date" | "name" | "code" = "date";
  @IsOptional() @IsIn(["asc", "desc"])
  sortDirection: "asc" | "desc" = "desc";
  @IsOptional() @IsUUID()
  activityId?: string;
  @IsOptional() @Transform(({ value }) => Number(value ?? 1)) @IsInt() @Min(1) @Max(10000)
  page = 1;
}

export class ReportActivitiesQueryDto extends AnalysisFilterDto {
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  search?: string;
  @IsOptional() @Transform(({ value }) => Number(value ?? 1)) @IsInt() @Min(1) @Max(10000)
  page = 1;
}

export class ReportQueryDto extends AnalysisFilterDto {
  @IsOptional() @Transform(clean) @IsString() @MaxLength(1000)
  observationText?: string;
  @IsOptional() @IsDateString()
  registrationDate?: string;
  @IsIn(["activities", "participations", "observations", "group_participations", "attendance", "activity_detail"])
  entity!: "activities" | "participations" | "observations" | "group_participations" | "attendance" | "activity_detail";
  @IsOptional() @IsUUID()
  activityId?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  search?: string;
  declare technician?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  opinion?: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  groupDepartment?: string;
}

export class ManualRosterMembershipWriteDto {
  @IsUUID()
  personId!: string;
  @IsOptional() @Transform(clean) @IsString() @MaxLength(255)
  memberName?: string;
}

export class RosterPeopleQueryDto {
  @IsOptional() @Transform(clean) @IsString() @MaxLength(120)
  search?: string;
}

export class IndicatorListQueryDto extends AnalysisFilterDto {
  @IsOptional() @IsIn(["true", "false"])
  includeInactive?: string;
}
