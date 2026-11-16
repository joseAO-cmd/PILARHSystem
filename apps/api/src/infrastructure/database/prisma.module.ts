import { Global, Module } from "@nestjs/common";
import { PrismaService } from "./prisma.service.js";
import { PsdelPrismaService } from "./psdel-prisma.service.js";

@Global()
@Module({
  providers: [PrismaService, PsdelPrismaService],
  exports: [PrismaService, PsdelPrismaService],
})
export class PrismaModule {}
