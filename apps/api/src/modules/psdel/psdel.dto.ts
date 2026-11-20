import { Transform, Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsDateString, IsDefined, IsEnum, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, IsUUID, Max, MinLength, MaxLength, Min, ValidateNested } from "class-validator";
import { AttendanceStatus, Quarter } from "../../generated/psdel/client.js";

const trim = ({ value }: { value: unknown }) => typeof value === "string" ? value.trim() : value;

export class ListPsdelQueryDto {
  @IsOptional() @IsIn(["pgag"]) groupType?: "pgag";
  @IsOptional() @IsIn(["gag", "education"]) source?: "gag" | "education";
  @IsOptional() @IsUUID() sessionId?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() until?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) search = "";
  @IsOptional() @Transform(trim) @IsString() @MaxLength(255) project?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10000) page?: number;
  @IsOptional() @IsEnum(Quarter) quarter?: Quarter;
  @IsOptional() @Type(() => Number) @IsInt() @Min(2000) @Max(2200) year?: number;
}

export class PsdelRepresentativeDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(255) name?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(40) phone?: string;
}

export class CreateGagDto {
  @Transform(trim) @IsString() @MaxLength(255) name!: string;
  @Transform(trim) @IsString() @MaxLength(150) municipality!: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) community?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(40) meetingDay?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(80) meetingTime?: string;
  @IsOptional() @IsDateString() startedAt?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) lifeYears?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(32767) womenCount?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(32767) girlsCount?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(32767) boysCount?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) weeklySavingsQuota?: number;
  @IsOptional() @IsArray() @ArrayMaxSize(2) @ValidateNested({ each: true }) @Type(() => PsdelRepresentativeDto) representatives?: PsdelRepresentativeDto[];
  @IsOptional() @Transform(trim) @IsString() @MaxLength(255) volunteer?: string;
  @IsOptional() @IsUUID() assignedUserId?: string;
}

export class PsdelMonthlyAmountsDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(3) month!: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) savings?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) interest?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) fines?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) loans?: number;
}

export class CreateQuarterReportDto {
  @Type(() => Number) @IsInt() @Min(2000) @Max(2200) year!: number;
  @IsEnum(Quarter) quarter!: Quarter;
  @IsOptional() @Type(() => Number) @IsNumber() previousSavingsBalance?: number;
  @IsOptional() @Type(() => Number) @IsNumber() savingsQuarterTotal?: number;
  @IsOptional() @Type(() => Number) @IsNumber() savingsCumulative?: number;
  @IsOptional() @Type(() => Number) @IsNumber() previousInterestBalance?: number;
  @IsOptional() @Type(() => Number) @IsNumber() interestQuarterTotal?: number;
  @IsOptional() @Type(() => Number) @IsNumber() interestCumulative?: number;
  @IsOptional() @Type(() => Number) @IsNumber() previousFinesBalance?: number;
  @IsOptional() @Type(() => Number) @IsNumber() finesQuarterTotal?: number;
  @IsOptional() @Type(() => Number) @IsNumber() finesCumulative?: number;
  @IsOptional() @Type(() => Number) @IsNumber() totalCapital?: number;
  @IsOptional() @Type(() => Number) @IsNumber() previousLoansBalance?: number;
  @IsOptional() @Type(() => Number) @IsNumber() loansQuarterTotal?: number;
  @IsOptional() @Type(() => Number) @IsNumber() loansCumulative?: number;
  @IsOptional() @Type(() => Number) @IsNumber() groupRatio?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) averageAttendance?: number;
  @IsOptional() @IsObject() rubricScores?: Record<string, string | number>;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(150) regulationReviewFrequency?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(4000) trainingTopics?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(255) trainingProvider?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(255) volunteer?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) monthlyVisits?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(4000) observations?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(3) @ValidateNested({ each: true }) @Type(() => PsdelMonthlyAmountsDto) months?: PsdelMonthlyAmountsDto[];
}

export class CreateEducationParticipantDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(255) fullName!: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(40) gender?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(255) location?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(255) economicActivity?: string;
  @IsOptional() @IsUUID() assignedUserId?: string;
}

export class CreateEducationSessionDto {
  @Transform(trim) @IsString() @MaxLength(255) title!: string;
  @IsOptional() @IsDateString() heldAt?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(150) municipality?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) community?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(4000) topics?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(255) technician?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(4000) observations?: string;
  @IsOptional() @IsUUID() assignedUserId?: string;
}

export class CreatePgagDto {
  @Transform(trim) @IsString() @MaxLength(255) name!: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(255) location?: string;
  @IsOptional() @IsDateString() createdOn?: string;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) monthlyContribution?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) quarterlyIncome?: number;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(4000) investmentType?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(4000) actionPlanProgress?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(4000) managementActions?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(4000) coordinatingActors?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(40) meetingDay?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(80) meetingTime?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(2) @ValidateNested({ each: true }) @Type(() => PsdelRepresentativeDto) representatives?: PsdelRepresentativeDto[];
  @IsOptional() @IsUUID() assignedUserId?: string;
  @IsOptional() @IsObject() rubricScores?: Record<string, string | number>;
}

export class CreatePgagMembershipDto {
  @Transform(trim) @IsString() @MaxLength(255) sourceGagName!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(32767) womenCount?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) monthlyFee?: number;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(4000) roleNotes?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(255) representative?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(40) phone?: string;
}

export class CreateRetiredGroupDto {
  @IsIn(["GAG", "PGAG"]) kind!: "GAG" | "PGAG";
  @Transform(trim) @IsString() @MaxLength(255) name!: string;
  @Transform(trim) @IsString() @MaxLength(150) municipality!: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) community?: string;
  @IsOptional() @IsDateString() startedAt?: string;
  @IsOptional() @IsDateString() retiredAt?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(32767) womenCount?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(32767) girlsCount?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(32767) boysCount?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) finalSavings?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) finalLoans?: number;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(4000) reason?: string;
  @IsOptional() @IsUUID() assignedUserId?: string;
}

export class CreateAttendanceDto {
  @IsUUID() participantId!: string;
  @IsOptional() @IsEnum(AttendanceStatus) status: AttendanceStatus = AttendanceStatus.attended;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(2000) notes?: string;
}

export class PsdelEvidenceWriteDto {
  @Transform(trim) @IsString() @MaxLength(255) name!: string;
  @IsIn(["gag_group", "education_session"]) entityType!: "gag_group" | "education_session";
  @IsUUID() entityId!: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(2048) externalUrl?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(4000) observations?: string;
}


export class PsdelPeriodDto {
  @Type(() => Number) @IsInt() @Min(2000) @Max(2200) year!: number;
  @IsEnum(Quarter) quarter!: Quarter;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(255) municipality?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(255) programLead?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(255) sponsor?: string;
}

export class PsdelPgagQuarterDto {
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999999999999.99) income!: number;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999999999999.99) expenses!: number;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(4000) investments?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(4000) challenges?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(4000) positives?: string;
}

export class RegisterPsdelParticipantDto {
  @IsOptional() @ValidateNested() @Type(() => CreatePgagDto) pgag?: CreatePgagDto;
  @IsOptional() @ValidateNested() @Type(() => PsdelPgagQuarterDto) pgagReport?: PsdelPgagQuarterDto;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(255) project?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(255) newProject?: string;
  @IsOptional() @ValidateNested() @Type(() => PsdelPeriodDto) period?: PsdelPeriodDto;
  @IsOptional() @ValidateNested() @Type(() => PsdelPeriodDto) newPeriod?: PsdelPeriodDto;
  @IsOptional() @ValidateNested() @Type(() => CreateQuarterReportDto) quarterReport?: CreateQuarterReportDto;
  @IsOptional() @IsUUID() participantId?: string;
  @IsIn(["gag", "education"]) source!: "gag" | "education";
  @IsOptional() @IsUUID() sessionId?: string;
  @IsOptional() @ValidateNested() @Type(() => CreateGagDto) gag?: CreateGagDto;
  @IsOptional() @ValidateNested() @Type(() => CreateEducationSessionDto) group?: CreateEducationSessionDto;
  @IsDefined() @ValidateNested() @Type(() => CreateEducationParticipantDto) participant!: CreateEducationParticipantDto;
}
