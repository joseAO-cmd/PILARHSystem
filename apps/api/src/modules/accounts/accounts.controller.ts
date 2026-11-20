import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query } from "@nestjs/common";
import { CurrentUser, Roles } from "../auth/auth.decorators.js";
import type { AuthenticatedPrincipal } from "../auth/auth.types.js";
import { UserRole } from "../../generated/prisma/client.js";
import { AccountsService } from "./accounts.service.js";
import { CreateAccountDto, ListAccountsQueryDto, ResetAccountPasswordDto, UpdateAccountDto } from "./accounts.dto.js";

@Controller("admin/accounts")
@Roles(UserRole.administrador)
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Get()
  list(@CurrentUser() principal: AuthenticatedPrincipal, @Query() query: ListAccountsQueryDto) {
    return this.accounts.list(principal, query);
  }

  @Get("assignable")
  listAssignableUsers(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.accounts.listAssignableUsers(principal);
  }

  @Post()
  @Header("Cache-Control", "no-store, private")
  create(@CurrentUser() principal: AuthenticatedPrincipal, @Body() body: CreateAccountDto) {
    return this.accounts.create(principal, body.email, body.password, body.psdelModule);
  }

  @Patch(":id")
  updateEmail(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: UpdateAccountDto,
  ) {
    return this.accounts.updateEmail(principal, id, body.email, body.psdelModule);
  }

  @Post(":id/disable")
  disable(@CurrentUser() principal: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) {
    return this.accounts.setActive(principal, id, false);
  }

  @Post(":id/reactivate")
  reactivate(@CurrentUser() principal: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string) {
    return this.accounts.setActive(principal, id, true);
  }

  @Post(":id/reset-password")
  @Header("Cache-Control", "no-store, private")
  resetPassword(@CurrentUser() principal: AuthenticatedPrincipal, @Param("id", ParseUUIDPipe) id: string, @Body() body: ResetAccountPasswordDto) {
    return this.accounts.resetStandardUserPassword(principal, id, body.password);
  }
}
