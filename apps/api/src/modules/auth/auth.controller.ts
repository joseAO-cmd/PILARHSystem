import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { AllowPendingPasswordChange, CurrentUser, Public, Roles } from "./auth.decorators.js";
import { ChangePasswordDto, CompletePasswordResetDto, LoginDto, RequestPasswordResetDto } from "./auth.dto.js";
import { AuthService } from "./auth.service.js";
import type { AuthenticatedPrincipal, AuthenticatedRequest } from "./auth.types.js";
import { clearSessionCookie, setSessionCookie, type CookieResponse } from "./session-cookie.js";
import { UserRole } from "../../generated/prisma/client.js";

const RESET_MESSAGE = "Si el correo corresponde a una cuenta habilitada, recibirás instrucciones si el servicio de correo está disponible.";

@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post("login")
  @HttpCode(HttpStatus.OK)
  @Throttle({ ip: { limit: 20, ttl: 15 * 60 * 1000 }, account: { limit: 6, ttl: 15 * 60 * 1000 } })
  async login(
    @Body() body: LoginDto,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: CookieResponse,
  ) {
    const result = await this.authService.login(body.area, body.email, body.password, request);
    setSessionCookie(response, result.token, result.maxAge);
    return { user: result.user };
  }

  @Get("me")
  @AllowPendingPasswordChange()
  getMe(@CurrentUser() principal: AuthenticatedPrincipal) {
    return { user: this.authService.getCurrentUser(principal) };
  }

  @Post("logout")
  @AllowPendingPasswordChange()
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Req() request: AuthenticatedRequest, @Res({ passthrough: true }) response: CookieResponse): Promise<void> {
    await this.authService.logout(request);
    clearSessionCookie(response);
  }

  @Post("password/first-change")
  @AllowPendingPasswordChange()
  @HttpCode(HttpStatus.OK)
  async firstPasswordChange(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Req() request: AuthenticatedRequest,
    @Body() body: ChangePasswordDto,
    @Res({ passthrough: true }) response: CookieResponse,
  ) {
    const result = await this.authService.changePassword(principal, request, body.currentPassword, body.newPassword, true);
    setSessionCookie(response, result.token, result.maxAge);
    return { user: result.user };
  }

  @Post("password/change")
  @Roles(UserRole.administrador)
  @HttpCode(HttpStatus.OK)
  async changeOwnPassword(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Req() request: AuthenticatedRequest,
    @Body() body: ChangePasswordDto,
    @Res({ passthrough: true }) response: CookieResponse,
  ) {
    const result = await this.authService.changePassword(principal, request, body.currentPassword, body.newPassword, false);
    setSessionCookie(response, result.token, result.maxAge);
    return { user: result.user };
  }

  @Public()
  @Post("password-recovery/request")
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ ip: { limit: 8, ttl: 60 * 60 * 1000 }, account: { limit: 3, ttl: 60 * 60 * 1000 } })
  async requestPasswordRecovery(@Body() body: RequestPasswordResetDto): Promise<{ message: string }> {
    await this.authService.requestPasswordReset(body.area, body.email);
    return { message: RESET_MESSAGE };
  }

  @Public()
  @Post("password-recovery/complete")
  @HttpCode(HttpStatus.OK)
  @Throttle({ ip: { limit: 10, ttl: 15 * 60 * 1000 }, account: { limit: 10, ttl: 15 * 60 * 1000 } })
  async completePasswordRecovery(@Body() body: CompletePasswordResetDto): Promise<{ message: string }> {
    await this.authService.completePasswordReset(body.token, body.newPassword);
    return { message: "La contraseña se actualizó. Inicia sesión con tu nueva contraseña." };
  }
}
