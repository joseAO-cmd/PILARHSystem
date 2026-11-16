type ApiEnvironment = {
  port: number;
  host: string;
  webOrigin: string;
  databaseUrl: string;
  cookieSecure: boolean;
  sessionIdleMinutes: number;
  sessionAbsoluteHours: number;
  smtp: null | {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    password: string;
    from: string;
  };
  recoverySmtp: Record<"CADE" | "PSDEL", null | { host: string; port: number; secure: boolean; user: string; password: string }>;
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
    if (process.env.NODE_ENV === "production" && parsed.protocol !== "https:") throw new Error();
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

function readSmtp(): ApiEnvironment["smtp"] {
  if (!readBoolean(process.env.SMTP_ENABLED, false, "SMTP_ENABLED")) return null;

  const keys = ["SMTP_HOST", "SMTP_PORT", "SMTP_SECURE", "SMTP_USER", "SMTP_PASSWORD", "SMTP_FROM"] as const;
  const [host, portValue, secureValue, user, password, from] = keys.map((key) => process.env[key]?.trim() ?? "");
  const port = Number(portValue);
  const secure = secureValue === "true";
  const email = from.match(/<([^<>]+)>/)?.[1] ?? from;

  if (!host || !Number.isInteger(port) || port < 1 || port > 65535 || !user || !password || !email) {
    throw new Error("La configuración SMTP está incompleta; completa host, puerto, modo seguro, usuario, contraseña y remitente.");
  }
  if (secureValue !== "true" && secureValue !== "false") {
    throw new Error("SMTP_SECURE debe ser true o false.");
  }
  if (!/^[^\s@]+@pilarh\.org$/i.test(email)) {
    throw new Error("SMTP_FROM debe pertenecer al dominio institucional @pilarh.org.");
  }

  return { host, port, secure, user, password, from };
}

export function loadApiEnvironment(): ApiEnvironment {
  const smtpHost = process.env.SMTP_HOST?.trim() ?? "";
  const smtpPortValue = process.env.SMTP_PORT?.trim() ?? "";
  const smtpSecureValue = process.env.SMTP_SECURE?.trim() ?? "";
  const recoverySmtp = Object.fromEntries((["CADE", "PSDEL"] as const).map((area) => {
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
  const cookieSecure = readBoolean(process.env.AUTH_COOKIE_SECURE, true, "AUTH_COOKIE_SECURE");
  if (process.env.NODE_ENV === "production" && !cookieSecure) {
    throw new Error("AUTH_COOKIE_SECURE debe ser true en producción.");
  }
  return {
    port: readPort(process.env.API_PORT),
    host: readHost(process.env.API_HOST),
    webOrigin: readWebOrigin(process.env.WEB_ORIGIN),
    databaseUrl: readDatabaseUrl(process.env.DATABASE_URL),
    cookieSecure,
    sessionIdleMinutes: readPositiveInteger(process.env.AUTH_SESSION_IDLE_MINUTES, 60, "AUTH_SESSION_IDLE_MINUTES"),
    sessionAbsoluteHours: readPositiveInteger(process.env.AUTH_SESSION_ABSOLUTE_HOURS, 12, "AUTH_SESSION_ABSOLUTE_HOURS"),
    smtp: readSmtp(),
    recoverySmtp,
  };
}
