import { PsdelModule } from "../../generated/psdel/client.js";
import { Transform } from "class-transformer";
import { IsEmail, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from "class-validator";

export class AccountEmailDto {
  @Transform(({ value }) => typeof value === "string" ? value.trim().normalize("NFC").toLowerCase() : value)
  @IsEmail()
  @MaxLength(254)
  email!: string;
}

export class UpdateAccountDto extends AccountEmailDto {
  @IsOptional() @IsIn(Object.values(PsdelModule))
  psdelModule?: PsdelModule;
}

export class CreateAccountDto extends UpdateAccountDto {
  @IsString() @MinLength(12) @MaxLength(128)
  password!: string;
}

export class ResetAccountPasswordDto {
  @IsString() @MinLength(12) @MaxLength(128)
  password!: string;
}

export class ListAccountsQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search = "";

  @IsOptional()
  @IsIn(["all", "active", "inactive"])
  status: "all" | "active" | "inactive" = "all";

  @Transform(({ value }) => Number(value ?? 1))
  @IsInt()
  @Min(1)
  @Max(10000)
  page = 1;
}
