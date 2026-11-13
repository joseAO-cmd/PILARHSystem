import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { ProgramArea, PrismaClient, UserRole } from "../generated/prisma/client.js";
import { PasswordHasherService } from "../modules/auth/password-hasher.service.js";

type InitialAdmin = { area: ProgramArea; email: string; password: string };

function readAccount(area: ProgramArea, emailKey: string, passwordKey: string): InitialAdmin | null {
  const rawEmail = process.env[emailKey]?.trim() ?? "";
  const password = process.env[passwordKey] ?? "";
  if (!rawEmail && !password) return null;
  const email = rawEmail.normalize("NFC").toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error(`Configura un correo válido en ${emailKey}.`);
  }
  if (!password || password.length < 12 || password.length > 128) {
    throw new Error(`Configura en ${passwordKey} una contraseña temporal de 12 a 128 caracteres.`);
  }
  return { area, email, password };
}

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL es obligatoria.");

  const accounts = [
    readAccount(ProgramArea.CADE, "INITIAL_ADMIN_CADE_EMAIL", "INITIAL_ADMIN_CADE_PASSWORD"),
    readAccount(ProgramArea.PSDEL, "INITIAL_ADMIN_PSDEL_EMAIL", "INITIAL_ADMIN_PSDEL_PASSWORD"),
  ].filter((account): account is InitialAdmin => account !== null);
  if (!accounts.length) throw new Error("Configura las credenciales iniciales del ámbito que vas a habilitar.");
  if (new Set(accounts.map((account) => account.email)).size !== accounts.length) throw new Error("Las cuentas iniciales de cada ámbito deben usar correos distintos.");

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    await prisma.$connect();
    const existing = await prisma.user.findMany({
      where: { email: { in: accounts.map((account) => account.email) } },
      select: { email: true, role: true, area: true },
    });
    for (const account of existing) {
      const expected = accounts.find((candidate) => candidate.email === account.email);
      if (!expected || account.role !== UserRole.administrador || account.area !== expected.area) {
        throw new Error("La inicialización se detuvo: una cuenta configurada ya existe con un rol o ámbito distinto.");
      }
    }

    const hasher = new PasswordHasherService();
    const missing = accounts.filter((account) => !existing.some((row) => row.email === account.email));
    const rows = await Promise.all(missing.map(async (account) => ({
      email: account.email,
      passwordHash: await hasher.hash(account.password),
      role: UserRole.administrador,
      area: account.area,
      mustChangePassword: true,
    })));
    await prisma.$transaction(async (tx) => {
      if (rows.length) await tx.user.createMany({ data: rows, skipDuplicates: true });
      const verified = await tx.user.findMany({ where: { email: { in: accounts.map((account) => account.email) } }, select: { email: true, role: true, area: true } });
      const allConfigured = accounts.every((expected) => verified.some((actual) => actual.email === expected.email && actual.role === UserRole.administrador && actual.area === expected.area));
      if (!allConfigured) throw new Error("La inicialización no pudo verificar las cuentas de área.");
    });
    console.info(`Las cuentas administradoras configuradas (${accounts.map((account) => account.area).join(", ")}) están verificadas. Las cuentas nuevas requerirán cambio de contraseña al iniciar sesión.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Error de inicialización.";
  console.error(message);
  process.exitCode = 1;
});
