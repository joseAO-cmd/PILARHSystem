import "reflect-metadata";
import { existsSync } from "node:fs";
import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";
import { loadApiEnvironment } from "./config/environment.js";

async function bootstrap(): Promise<void> {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const environment = loadApiEnvironment();
  const app = await NestFactory.create(AppModule, { bufferLogs: true });

  app.setGlobalPrefix("api");
  const http = app.getHttpAdapter().getInstance();
  http.disable("x-powered-by");
  if (process.env.API_TRUST_LOOPBACK_PROXY === "true") {
    if (environment.host !== "127.0.0.1") throw new Error("El proxy confiable requiere API_HOST=127.0.0.1.");
    http.set("trust proxy", "loopback");
  }
  app.use((_request: unknown, response: { setHeader(name: string, value: string): void }, next: () => void) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("X-Frame-Options", "DENY");
    response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    response.setHeader("Cache-Control", "no-store");
    next();
  });
  app.enableCors({
    origin: environment.webOrigin,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "X-Dcm-Request"],
  });
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    validationError: { target: false, value: false },
  }));
  app.enableShutdownHooks();

  await app.listen(environment.port, environment.host);
}

void bootstrap();
