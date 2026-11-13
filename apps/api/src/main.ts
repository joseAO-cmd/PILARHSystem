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

  await app.listen(environment.port, "127.0.0.1");
}

void bootstrap();
