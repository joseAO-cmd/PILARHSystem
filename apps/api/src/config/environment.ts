type ApiEnvironment = {
  port: number;
  webOrigin: string;
};

function readPort(value: string | undefined): number {
  const parsed = Number(value ?? "8101");

  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error("La configuración API_PORT debe ser un puerto válido (1–65535).");
  }

  return parsed;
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

export function loadApiEnvironment(): ApiEnvironment {
  return {
    port: readPort(process.env.API_PORT),
    webOrigin: readWebOrigin(process.env.WEB_ORIGIN),
  };
}
