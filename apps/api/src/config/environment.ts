export type RecoveryMailbox = "CADE" | "PSDEL" | "GENERAL";
const recoveryMailboxes = ["CADE", "PSDEL", "GENERAL"] as const;

type ApiEnvironment = {
  port: number;
  host: string;
  webOrigin: string;
  databaseUrl: string;
  cookieSecure: boolean;
  sessionIdleMinutes: number;
  sessionAbsoluteHours: number;
  recoverySmtp: Record<RecoveryMailbox, null | { host: string; port: number; secure: boolean; user: string; password: string }>;
};

function readPort(value: string | undefined): number {
  const parsed = Number(value ?? "8101");

  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error("La configuración API_PORT debe ser un puerto válido (1–65535).");
  }

  return parsed;
}

function readHost(value: string | undefined): string {
  const host = value ?? "127.0.0.1";
  if (!["127.0.0.1", "localhost", "0.0.0.0"].includes(host)) {
    throw new Error("La configuración API_HOST debe ser localhost, 127.0.0.1 o 0.0.0.0.");
  }
  return host;
}

function readWebOrigin(value: string | undefined): string {
  const candidate = value ?? "http://localhost:8100";

  try {
    const parsed = new URL(candidate);
    if (!(["http:", "https:"].includes(parsed.protocol)) || parsed.origin !== candidate) {
      throw new Error();
    }
    return parsed.origin;
  } catch {
    throw new Error("La configuración WEB_ORIGIN debe ser un origen HTTP o HTTPS válido.");
  }
}

function readPositiveInteger(value: string | undefined, fallback: number, name: string): number {
  const parsed = Number(value ?? fallback);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new Error(`La configuración ${name} debe ser un entero positivo.`);
  }
  return parsed;
}

function readDatabaseUrl(value: string | undefined): string {
  if (!value) throw new Error("La configuración DATABASE_URL es obligatoria.");
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") throw new Error();
    if (!parsed.hostname || !parsed.pathname || parsed.pathname === "/") throw new Error();
    return value;
  } catch {
    throw new Error("La configuración DATABASE_URL debe ser una URL PostgreSQL válida.");
  }
}

function readBoolean(value: string | undefined, fallback: boolean, name: string): boolean {
  if (value === undefined || value === "") return fallback;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new Error(`La configuración ${name} debe ser true o false.`);
}

export function loadApiEnvironment(): ApiEnvironment {
  const smtpHost = process.env.SMTP_HOST?.trim() ?? "";
  const smtpPortValue = process.env.SMTP_PORT?.trim() ?? "";
  const smtpSecureValue = process.env.SMTP_SECURE?.trim() ?? "";
  const recoverySmtp = Object.fromEntries(recoveryMailboxes.map((area) => {
    const user = process.env[`SMTP_USER_${area}`]?.trim() ?? "";
    const password = process.env[`SMTP_PASSWORD_${area}`]?.trim() ?? "";
    if (!user && !password) return [area, null];
    if (!user || !password || !/^[^\s@]+@pilarh\.org$/i.test(user)) {
      throw new Error(`La configuración SMTP_${area} requiere usuario institucional y contraseña.`);
    }
    const port = Number(smtpPortValue);
    const secure = readBoolean(smtpSecureValue || undefined, true, "SMTP_SECURE");
    if (!smtpHost || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error(`La configuración SMTP común debe incluir host y puerto para ${area}.`);
    }
    return [area, { host: smtpHost, port, secure, user, password }];
  })) as ApiEnvironment["recoverySmtp"];
  const host = readHost(process.env.API_HOST);
  const webOrigin = readWebOrigin(process.env.WEB_ORIGIN);
  const cookieSecure = readBoolean(process.env.AUTH_COOKIE_SECURE, true, "AUTH_COOKIE_SECURE");
  if (process.env.NODE_ENV === "production") {
    if (webOrigin.startsWith("http:")) {
      if (process.env.DCM_HTTP_PILOT !== "true" || host !== "127.0.0.1" || cookieSecure) {
        throw new Error("El piloto HTTP requiere DCM_HTTP_PILOT=true, API_HOST=127.0.0.1 y AUTH_COOKIE_SECURE=false.");
      }
    } else if (!cookieSecure) {
      throw new Error("AUTH_COOKIE_SECURE debe ser true para HTTPS en producción.");
    }
  }
  return {
    port: readPort(process.env.API_PORT),
    host,
    webOrigin,
    databaseUrl: readDatabaseUrl(process.env.DATABASE_URL),
    cookieSecure,
    sessionIdleMinutes: readPositiveInteger(process.env.AUTH_SESSION_IDLE_MINUTES, 60, "AUTH_SESSION_IDLE_MINUTES"),
    sessionAbsoluteHours: readPositiveInteger(process.env.AUTH_SESSION_ABSOLUTE_HOURS, 12, "AUTH_SESSION_ABSOLUTE_HOURS"),
    recoverySmtp,
  };
}
