import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { ProgramArea, PrismaClient, UserRole } from "../generated/prisma/client.js";
import { PrismaClient as PsdelPrismaClient, ProgramArea as PsdelArea, UserRole as PsdelRole } from "../generated/psdel/client.js";
import { PasswordHasherService } from "../infrastructure/security/password-hasher.service.js";

type InitialAdmin = { area: "CADE" | "PSDEL" | "GENERAL"; email: string; password: string };

function readAccount(area: InitialAdmin["area"], emailKey: string, passwordKey: string): InitialAdmin | null {
  const rawEmail = process.env[emailKey]?.trim() ?? "";
  const password = process.env[passwordKey] ?? "";
  if (!rawEmail && !password) return null;
  const email = rawEmail.normalize("NFC").toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error(`Configura un correo válido en ${emailKey}.`);
  if (!password || password.length < 12 || password.length > 128) throw new Error(`Configura en ${passwordKey} una contraseña temporal de 12 a 128 caracteres.`);
  return { area, email, password };
}

async function initializeGeneral(): Promise<void> {
  const account = readAccount("GENERAL", "INITIAL_GENERAL_ADMIN", "INITIAL_GENERAL_ADMIN_PASSWORD");
  if (!account) throw new Error("Configura las credenciales iniciales del Administrador General.");
  const cadeUrl = process.env.DATABASE_URL;
  const psdelUrl = process.env.PSDEL_DATABASE_URL;
  if (!cadeUrl || !psdelUrl) throw new Error("Configura DATABASE_URL y PSDEL_DATABASE_URL para inicializar el Administrador General.");

  const cade = new PrismaClient({ adapter: new PrismaPg({ connectionString: cadeUrl }) });
  const psdel = new PsdelPrismaClient({ adapter: new PrismaPg({ connectionString: psdelUrl }) });
  try {
    const [existing, psdelAccount, provisioned] = await Promise.all([
      cade.user.findUnique({ where: { email: account.email }, select: { role: true, area: true } }),
      psdel.user.findUnique({ where: { email: account.email }, select: { id: true } }),
      cade.user.findFirst({ where: { role: UserRole.administrador_general }, select: { email: true } }),
    ]).catch(() => { throw new Error("No se pudieron verificar las cuentas. Confirma la conexión y las migraciones de CADE y PSDEL."); });
    if (psdelAccount || (existing && (existing.role !== UserRole.administrador_general || existing.area !== ProgramArea.CADE))) {
      throw new Error("El correo configurado ya pertenece a otra cuenta.");
    }
    if (provisioned && provisioned.email !== account.email) throw new Error("Ya existe un Administrador General con otro correo.");
    if (!existing) {
      const passwordHash = await new PasswordHasherService().hash(account.password);
      await cade.user.create({ data: { email: account.email, passwordHash, role: UserRole.administrador_general, area: ProgramArea.CADE, mustChangePassword: false } })
        .catch(() => { throw new Error("No se pudo crear la cuenta de Administrador General."); });
    }
    console.info("Cuenta de Administrador General verificada.");
  } finally {
    await Promise.all([cade.$disconnect(), psdel.$disconnect()]);
  }
}

async function main(): Promise<void> {
  if (process.argv.includes("--general")) return initializeGeneral();
  const accounts = [
    readAccount("CADE", "INITIAL_ADMIN_CADE_EMAIL", "INITIAL_ADMIN_CADE_PASSWORD"),
    readAccount("PSDEL", "INITIAL_ADMIN_PSDEL_EMAIL", "INITIAL_ADMIN_PSDEL_PASSWORD"),
  ].filter((account): account is InitialAdmin => account !== null);
  if (!accounts.length) throw new Error("Configura las credenciales iniciales del ámbito que vas a habilitar.");
  const cadeAccount = accounts.find((account) => account.area === "CADE");
  const cadeUrl = cadeAccount ? process.env.DATABASE_URL : undefined;
  if (cadeAccount && !cadeUrl) throw new Error("DATABASE_URL es obligatoria para inicializar el administrador CADE.");
  if (accounts.some((account) => account.area === "PSDEL") && !process.env.PSDEL_DATABASE_URL) throw new Error("PSDEL_DATABASE_URL es obligatoria para inicializar el administrador PSDEL en su base independiente.");

  const cade = cadeUrl ? new PrismaClient({ adapter: new PrismaPg({ connectionString: cadeUrl }) }) : null;
  const psdelAccount = accounts.find((account) => account.area === "PSDEL");
  const psdelUrl = psdelAccount ? process.env.PSDEL_DATABASE_URL : undefined;
  const psdel = psdelUrl ? new PsdelPrismaClient({ adapter: new PrismaPg({ connectionString: psdelUrl }) }) : null;
  try {
    if (cade) await cade.$connect();
    if (psdel) await psdel.$connect();
    if (cadeAccount && cade) {
      const existing = await cade.user.findUnique({ where: { email: cadeAccount.email }, select: { email: true, role: true, area: true } });
      if (existing && (existing.role !== UserRole.administrador || existing.area !== ProgramArea.CADE)) throw new Error("La cuenta CADE configurada ya existe con un rol o ámbito distinto.");
      if (!existing) {
        const passwordHash = await new PasswordHasherService().hash(cadeAccount.password);
        await cade.user.create({ data: { email: cadeAccount.email, passwordHash, role: UserRole.administrador, area: ProgramArea.CADE, mustChangePassword: true } });
      }
    }

    if (psdelAccount && psdel) {
      const existing = await psdel.user.findUnique({ where: { email: psdelAccount.email }, select: { email: true, role: true, area: true } });
      if (existing && (existing.role !== PsdelRole.administrador || existing.area !== PsdelArea.PSDEL)) throw new Error("La cuenta PSDEL configurada ya existe con un rol o ámbito distinto.");
      if (!existing) {
        const passwordHash = await new PasswordHasherService().hash(psdelAccount.password);
        await psdel.user.create({ data: { email: psdelAccount.email, passwordHash, role: PsdelRole.administrador, area: PsdelArea.PSDEL, mustChangePassword: true } });
      }
    }
    console.info(`Las cuentas administradoras configuradas (${accounts.map(({ area }) => area).join(", ")}) están verificadas en bases independientes. Las cuentas nuevas requerirán cambio de contraseña al iniciar sesión.`);
  } finally {
    if (cade) await cade.$disconnect();
    if (psdel) await psdel.$disconnect();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Error de inicialización.";
  console.error(message);
  process.exitCode = 1;
});
