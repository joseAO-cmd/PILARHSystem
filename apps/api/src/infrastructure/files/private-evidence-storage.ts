import { createReadStream } from "node:fs";
import { mkdir, open, unlink } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { NotFoundException } from "@nestjs/common";

export class PrivateEvidenceStorage {
  private readonly root: string;

  constructor(configuredPath: string | undefined, defaultDirectory: string) {
    this.root = resolve(configuredPath || join(process.cwd(), "private", defaultDirectory));
  }

  async write(key: string, bytes: Buffer): Promise<void> {
    await mkdir(this.root, { recursive: true });
    const path = this.path(key);
    const file = await open(path, "wx", 0o600);
    try {
      try {
        await file.writeFile(bytes);
      } finally {
        await file.close();
      }
    } catch (error) {
      await unlink(path).catch(() => undefined);
      throw error;
    }
  }

  async remove(key: string): Promise<void> {
    await unlink(this.path(key));
  }

  open(key: string) {
    return createReadStream(this.path(key));
  }

  private path(key: string): string {
    if (!key || basename(key) !== key || key === "." || key === "..") {
      throw new NotFoundException("No se encontró el archivo.");
    }
    return join(this.root, key);
  }
}
