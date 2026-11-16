import { Transform } from "class-transformer";
import { IsEmail, IsEnum, IsString, MaxLength, MinLength } from "class-validator";
import { ProgramArea } from "../../generated/prisma/client.js";

export class LoginDto {
  @IsEnum(ProgramArea)
  area!: ProgramArea;

  @Transform(({ value }) => typeof value === "string" ? value.trim().normalize("NFC").toLowerCase() : value)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MaxLength(128)
  password!: string;
}

export class RequestPasswordResetDto {
  @IsEnum(ProgramArea)
  area!: ProgramArea;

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
