import { Injectable, Logger } from "@nestjs/common";
import nodemailer, { type Transporter } from "nodemailer";
import { ProgramArea } from "../../generated/prisma/client.js";
import { loadApiEnvironment } from "../../config/environment.js";

@Injectable()
export class PasswordResetMailerService {
  private readonly logger = new Logger(PasswordResetMailerService.name);
  private readonly transports: Record<ProgramArea, Transporter | null>;
  private readonly mailboxes: Record<ProgramArea, string | null>;
  private readonly webOrigin: string;

  constructor() {
    const environment = loadApiEnvironment();
    this.webOrigin = environment.webOrigin;
    this.transports = { CADE: null, PSDEL: null };
    this.mailboxes = { CADE: null, PSDEL: null };
    for (const area of [ProgramArea.CADE, ProgramArea.PSDEL]) {
      const config = environment.recoverySmtp[area];
      if (!config) continue;
      this.mailboxes[area] = config.user;
      this.transports[area] = nodemailer.createTransport({
        host: config.host,
        port: config.port,
        secure: config.secure,
        requireTLS: !config.secure,
        auth: { user: config.user, pass: config.password },
      });
    }
  }

  isAvailableFor(area: ProgramArea): boolean {
    return this.transports[area] !== null && this.mailboxes[area] !== null;
  }

  async sendPasswordReset(area: ProgramArea, token: string): Promise<void> {
    const transport = this.transports[area];
    const mailbox = this.mailboxes[area];
    if (!transport || !mailbox) throw new Error("SMTP de recuperación no está configurado.");
    const link = new URL("/recuperar-contrasena", this.webOrigin);
    link.searchParams.set("token", token);
    await transport.sendMail({
      from: mailbox,
      to: mailbox,
      subject: "Restablecimiento de contraseña | PILARH",
      text: `Se solicitó restablecer la contraseña de una cuenta de PILARH.\n\nUsa este enlace dentro de los próximos 30 minutos: ${link.toString()}\n\nSi no solicitaste este cambio, ignora este mensaje. No respondas con tu contraseña.`,
      html: `<p>Se solicitó restablecer la contraseña de una cuenta de PILARH.</p><p><a href="${link.toString()}">Crear una contraseña nueva</a></p><p>El enlace vence en 30 minutos. Si no solicitaste este cambio, ignora este mensaje. No respondas con tu contraseña.</p>`,
    }).catch((error: unknown) => {
      // Never log recipient, reset token, message content, credentials, or SMTP response details.
      this.logger.error("No se pudo entregar un correo de recuperación.");
      throw error;
    });
  }
}
