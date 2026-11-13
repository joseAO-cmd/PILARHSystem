import { Transform } from "class-transformer";
import { IsEmail, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";

export class CreateAccountDto {
  @Transform(({ value }) => typeof value === "string" ? value.trim().normalize("NFC").toLowerCase() : value)
  @IsEmail()
  @MaxLength(254)
  email!: string;
}

export class UpdateAccountDto extends CreateAccountDto {}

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
