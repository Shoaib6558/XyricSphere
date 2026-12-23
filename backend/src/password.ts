import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const options = { N: 32768, r: 8, p: 3, maxmem: 40 * 1024 * 1024 };
const keyLength = 32;
const fallbackSalt = randomBytes(16);
const fallbackKey = Buffer.alloc(keyLength);

function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, keyLength, options, (error, key) => error ? reject(error) : resolve(key));
  });
}

export async function createPasswordHash(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return ["scrypt-v1", salt.toString("hex"), key.toString("hex")].join("$");
}

export async function checkPassword(password: string, hash?: string) {
  const parts = hash?.split("$") ?? [];
  const valid = parts.length === 3 && parts[0] === "scrypt-v1"
    && /^[0-9a-f]{32}$/.test(parts[1]) && /^[0-9a-f]{64}$/.test(parts[2]);
  const salt = valid ? Buffer.from(parts[1], "hex") : fallbackSalt;
  const expected = valid ? Buffer.from(parts[2], "hex") : fallbackKey;
  const key = await derive(password, salt);
  return timingSafeEqual(key, expected) && valid;
}
