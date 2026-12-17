import { createCipheriv, createDecipheriv, createHmac, createHash, randomBytes, randomInt } from "node:crypto";

const dataKey = Buffer.from(process.env.DATA_ENCRYPTION_KEY ?? "", "hex"); // 32 bytes
const pepper = Buffer.from(process.env.HMAC_PEPPER ?? "", "hex");
if (dataKey.length !== 32 || pepper.length !== 32) throw new Error("Set DATA_ENCRYPTION_KEY and HMAC_PEPPER (64 hex chars each)");

/** AES-256-GCM. Output = iv(12) | tag(16) | ciphertext. Used for inventory payloads. */
export function encrypt(plain: string): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", dataKey, iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]);
}
export function decrypt(blob: Buffer): string {
  const d = createDecipheriv("aes-256-gcm", dataKey, blob.subarray(0, 12));
  d.setAuthTag(blob.subarray(12, 28));
  return Buffer.concat([d.update(blob.subarray(28)), d.final()]).toString("utf8");
}

export const hmac = (v: string) => createHmac("sha256", pepper).update(v).digest();
export const sha256 = (v: string) => createHash("sha256").update(v).digest();

// 32 symbols, no I/O/0/1 -> 5 bits each; 24 chars = 120 bits
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const randomCode = (len: number) =>
  Array.from({ length: len }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
export const newRecoveryCode = () => randomCode(24);
export const normalizeCode = (s: string) => s.replace(/[\s-]/g, "").toUpperCase();
export const formatRecoveryCode = (c: string) => c.match(/.{4}/g)!.join("-");
