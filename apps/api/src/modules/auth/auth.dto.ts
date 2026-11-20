import { Transform } from "class-transformer";
import { IsEmail, IsIn, IsString, MaxLength, MinLength } from "class-validator";
import type { AuthenticatedPrincipal } from "./auth.types.js";

const areas = ["CADE", "PSDEL"] as const;

export class LoginDto {
  @IsIn(areas)
  area!: AuthenticatedPrincipal["area"];

  @Transform(({ value }) => typeof value === "string" ? value.trim().normalize("NFC").toLowerCase() : value)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MaxLength(128)
  password!: string;
}

export class RequestPasswordResetDto {
  @IsIn(areas)
  area!: AuthenticatedPrincipal["area"];

  @Transform(({ value }) => typeof value === "string" ? value.trim().normalize("NFC").toLowerCase() : value)
  @IsEmail()
  @MaxLength(254)
  email!: string;
}

export class CompletePasswordResetDto {
  @IsString()
  @MinLength(32)
  @MaxLength(128)
  token!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  newPassword!: string;
}

export class ChangePasswordDto {
  @IsString()
  @MaxLength(128)
  currentPassword!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  newPassword!: string;
}

export class UpdateProfileDto {
  @Transform(({ value }) => typeof value === "string" ? value.trim().normalize("NFC") : value)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  displayName!: string;
}
