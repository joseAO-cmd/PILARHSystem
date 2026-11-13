import { Injectable } from "@nestjs/common";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const COST = 2 ** 17;
const BLOCK_SIZE = 8;
const PARALLELIZATION = 1;
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;
const MAX_MEMORY = 256 * 1024 * 1024;

@Injectable()
export class PasswordHasherService {
  private derive(password: string, salt: Buffer): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      scrypt(password, salt, KEY_LENGTH, {
        N: COST,
        r: BLOCK_SIZE,
        p: PARALLELIZATION,
        maxmem: MAX_MEMORY,
      }, (error, derivedKey) => error ? reject(error) : resolve(derivedKey));
    });
  }

  async hash(password: string): Promise<string> {
    const salt = randomBytes(SALT_LENGTH);
    const key = await this.derive(password, salt);
    return `scrypt$${COST}$${BLOCK_SIZE}$${PARALLELIZATION}$${salt.toString("base64url")}$${key.toString("base64url")}`;
  }

  async verify(storedHash: string, password: string): Promise<boolean> {
    const [algorithm, cost, blockSize, parallelization, saltValue, keyValue, ...extra] = storedHash.split("$");
    if (algorithm !== "scrypt" || extra.length || !saltValue || !keyValue) return false;
    if (cost !== String(COST) || blockSize !== String(BLOCK_SIZE) || parallelization !== String(PARALLELIZATION)) return false;

    try {
      const salt = Buffer.from(saltValue, "base64url");
      const expected = Buffer.from(keyValue, "base64url");
      if (salt.length !== SALT_LENGTH || expected.length !== KEY_LENGTH) return false;
      const actual = await this.derive(password, salt);
      return timingSafeEqual(actual, expected);
    } catch {
      return false;
    }
  }
}
