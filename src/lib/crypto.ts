import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt } from "node:crypto";

function getKey(name: string): Buffer {
  const hex = process.env[name] ?? "";
  const buf = Buffer.from(hex, "hex");
  if (buf.length !== 32) {
    throw new Error(`Environment variable ${name} must be 64 hex characters (32 bytes).`);
  }
  return buf;
}

/** AES-256-GCM encryption: output = iv(12) | authTag(16) | ciphertext */
export function encrypt(plain: string): Buffer {
  const dataKey = getKey("DATA_ENCRYPTION_KEY");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", dataKey, iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ct]);
}

export function decrypt(blob: Buffer): string {
  const dataKey = getKey("DATA_ENCRYPTION_KEY");
  const decipher = createDecipheriv("aes-256-gcm", dataKey, blob.subarray(0, 12));
  decipher.setAuthTag(blob.subarray(12, 28));
  return Buffer.concat([decipher.update(blob.subarray(28)), decipher.final()]).toString("utf8");
}

export type CredentialPayload = {
  email?: string;
  username?: string;
  password?: string;
  accessKey?: string;
  nfCookie?: string;
  nfTokenUrl?: string;
  notes?: string;
  raw?: string;
};

/** Encodes structured credentials or plain key into encrypted JSON string, keeping backwards compatibility. */
export function serializePayload(input: string | CredentialPayload): string {
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (trimmed.startsWith("{")) {
      try {
        JSON.parse(trimmed);
        return trimmed;
      } catch {
        // treat as plain string
      }
    }
    return trimmed;
  }
  return JSON.stringify(input);
}

export function parsePayload(decrypted: string): CredentialPayload {
  const trimmed = decrypted.trim();
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object") {
        return parsed as CredentialPayload;
      }
    } catch {
      // fallback to raw
    }
  }
  return { raw: decrypted };
}

export const hmac = (v: string) => createHmac("sha256", getKey("HMAC_PEPPER")).update(v).digest();
export const sha256 = (v: string) => createHash("sha256").update(v).digest();

// 32 unambiguous symbols (no I, O, 0, 1)
export const SAFE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const randomFrom = (alphabet: string, len: number) =>
  Array.from({ length: len }, () => alphabet[randomInt(alphabet.length)]).join("");

export const randomCode = (len: number) => randomFrom(SAFE_ALPHABET, len);
export const newRecoveryCode = () => randomCode(24);
export const normalizeCode = (s: string) => s.replace(/[\s-]/g, "").toUpperCase();
export const formatRecoveryCode = (c: string) => c.match(/.{1,4}/g)?.join("-") ?? c;
export const formatKeyCode = (c: string) => c.match(/.{1,4}/g)?.join("-") ?? c;
