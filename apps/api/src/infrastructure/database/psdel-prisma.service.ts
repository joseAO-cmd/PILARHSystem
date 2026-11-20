import { Injectable, OnModuleDestroy, ServiceUnavailableException } from "@nestjs/common";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/psdel/client.js";

const FALLBACK_URL = "postgresql://psdel_unconfigured:unconfigured@127.0.0.1:5435/psdel_unconfigured";

@Injectable()
export class PsdelPrismaService extends PrismaClient implements OnModuleDestroy {
  private readonly configured = Boolean(process.env.PSDEL_DATABASE_URL);

  constructor() {
    super({ adapter: new PrismaPg({ connectionString: process.env.PSDEL_DATABASE_URL ?? FALLBACK_URL, connectionTimeoutMillis: 3000 }) });
  }

  isConfigured(): boolean { return this.configured; }

  async onModuleDestroy(): Promise<void> {
    if (this.configured) await this.$disconnect();
  }

  assertConfigured(): void {
    if (!this.configured) throw new ServiceUnavailableException("La base de datos PSDEL aún no está configurada.");
  }
}
