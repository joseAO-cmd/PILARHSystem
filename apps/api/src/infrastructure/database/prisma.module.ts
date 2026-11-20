import { Module } from "@nestjs/common";
import { PrismaService } from "./prisma.service.js";
import { PsdelPrismaService } from "./psdel-prisma.service.js";

@Module({ providers: [PrismaService], exports: [PrismaService] })
export class CadeDatabaseModule {}

@Module({ providers: [PsdelPrismaService], exports: [PsdelPrismaService] })
export class PsdelDatabaseModule {}
