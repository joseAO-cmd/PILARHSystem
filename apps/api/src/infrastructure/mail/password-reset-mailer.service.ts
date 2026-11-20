import { Injectable, Logger } from "@nestjs/common";
import nodemailer, { type Transporter } from "nodemailer";
import { loadApiEnvironment, type RecoveryMailbox } from "../../config/environment.js";
import type { RecoveryMailer } from "../../modules/auth/auth-store.js";

@Injectable()
export class PasswordResetMailerService implements RecoveryMailer {
  private readonly logger = new Logger(PasswordResetMailerService.name);
  private readonly transports: Record<RecoveryMailbox, Transporter | null>;
  private readonly mailboxes: Record<RecoveryMailbox, string | null>;
  private readonly webOrigin: string;

  constructor() {
    const environment = loadApiEnvironment();
    this.webOrigin = environment.webOrigin;
    this.transports = { CADE: null, PSDEL: null, GENERAL: null };
    this.mailboxes = { CADE: null, PSDEL: null, GENERAL: null };
    for (const area of ["CADE", "PSDEL", "GENERAL"] as const) {
      const config = environment.recoverySmtp[area];
      if (!config) continue;
      this.mailboxes[area] = config.user;
      this.transports[area] = nodemailer.createTransport({
        host: config.host,
        port: config.port,
        secure: config.secure,
        requireTLS: !config.secure,
        connectionTimeout: 15_000,
        greetingTimeout: 15_000,
        socketTimeout: 30_000,
        auth: { user: config.user, pass: config.password },
      });
    }
  }

  isAvailableFor(area: RecoveryMailbox): boolean {
    return this.transports[area] !== null && this.mailboxes[area] !== null;
  }

  async sendPasswordReset(area: RecoveryMailbox, token: string): Promise<void> {
    const transport = this.transports[area];
    const mailbox = this.mailboxes[area];
    if (!transport || !mailbox) throw new Error("SMTP de recuperación no está configurado.");
    const link = new URL("/recuperar-contrasena", this.webOrigin);
    link.searchParams.set("token", token);
    const areaName = area === "GENERAL" ? "Administrador General" : area;
    const resetUrl = link.toString();
    await transport.sendMail({
      from: { name: `PILARH · ${areaName}`, address: mailbox },
      to: mailbox,
      subject: `Restablece tu contraseña de PILARH · ${areaName}`,
      text: `Hola,\n\nRecibimos una solicitud para restablecer la contraseña de acceso al sistema PILARH (${areaName}).\n\nPara elegir una contraseña nueva, abre este enlace: ${resetUrl}\n\nEl enlace es personal, vence en 30 minutos y sólo se puede usar una vez. Si no solicitaste este cambio, puedes ignorar este mensaje; tu contraseña actual seguirá siendo válida.\n\nPor seguridad, nunca compartas este enlace ni tu contraseña.\n\nPILARH · Sistema de monitoreo`,
      html: `<!doctype html>
<html lang="es">
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
  <body style="margin:0;padding:32px 16px;background:#f3f5f7;font-family:Arial,Helvetica,sans-serif;color:#203040;">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e1e7ec;border-radius:12px;overflow:hidden;">
      <tr><td style="padding:28px 36px 22px;border-bottom:1px solid #edf0f2;">
        <p style="margin:0;color:#155e75;font-size:13px;font-weight:700;letter-spacing:1.2px;">PILARH <span style="color:#64748b;font-weight:400;letter-spacing:0;">· ${areaName}</span></p>
      </td></tr>
      <tr><td style="padding:34px 36px 12px;">
        <p style="margin:0 0 10px;color:#526273;font-size:14px;">Seguridad de la cuenta</p>
        <h1 style="margin:0;color:#172b3a;font-size:25px;line-height:1.3;">Restablece tu contraseña</h1>
        <p style="margin:18px 0 0;color:#465667;font-size:16px;line-height:1.65;">Recibimos una solicitud para cambiar la contraseña de acceso al sistema de monitoreo de <strong>${areaName}</strong>. Usa el botón para crear una nueva.</p>
      </td></tr>
      <tr><td align="center" style="padding:28px 36px;">
        <a href="${resetUrl}" target="_blank" style="display:inline-block;padding:14px 24px;background:#155e75;border:1px solid #155e75;border-radius:7px;color:#ffffff;text-decoration:none;font-size:16px;font-weight:700;">Crear nueva contraseña</a>
      </td></tr>
      <tr><td style="padding:0 36px 30px;">
        <p style="margin:0;color:#526273;font-size:14px;line-height:1.65;">El enlace vence en <strong>30 minutos</strong> y se puede usar una sola vez. Si no solicitaste este cambio, ignora el mensaje; tu contraseña actual seguirá funcionando.</p>
        <p style="margin:18px 0 0;color:#718096;font-size:12px;line-height:1.6;">Si el botón no funciona, copia y pega este enlace en tu navegador:<br><a href="${resetUrl}" style="color:#155e75;word-break:break-all;">${resetUrl}</a></p>
        <p style="margin:20px 0 0;color:#718096;font-size:12px;line-height:1.6;">Por seguridad, no compartas este enlace ni tu contraseña. Este mensaje fue enviado automáticamente; no respondas a este correo.</p>
      </td></tr>
      <tr><td style="padding:18px 36px;background:#f8fafb;border-top:1px solid #edf0f2;color:#718096;font-size:12px;">PILARH · Sistema de monitoreo</td></tr>
    </table>
  </body>
</html>`,
    }).catch((error: unknown) => {
      // Never log recipient, reset token, message content, credentials, or SMTP response details.
      this.logger.error("No se pudo entregar un correo de recuperación.");
      throw error;
    });
  }
}
