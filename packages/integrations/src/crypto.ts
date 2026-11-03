import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const VERSION = "v1";
function keyFrom(secret: string): Buffer {
  return createHash("sha256").update(secret, "utf8").digest();
}

export function encryptSecret(plaintext: string, secret: string, associatedData?: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(secret), iv);
  if (associatedData) {
    cipher.setAAD(Buffer.from(associatedData, "utf8"));
  }
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    VERSION,
    iv.toString("base64url"),
    tag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

export function decryptSecret(value: string, secret: string, associatedData?: string): string {
  const [version, ivText, tagText, cipherText] = value.split(".");
  if (version !== VERSION || !ivText || !tagText || !cipherText)
    throw new Error("invalid_encrypted_secret");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    keyFrom(secret),
    Buffer.from(ivText, "base64url"),
  );
  if (associatedData) {
    decipher.setAAD(Buffer.from(associatedData, "utf8"));
  }
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  try {
    return Buffer.concat([
      decipher.update(Buffer.from(cipherText, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new Error("invalid_encrypted_secret");
  }
}

export function computeContentHash(subject: string, bodyText: string): string {
  return createHash("sha256")
    .update(`${subject.trim().toLowerCase()}\n${bodyText.trim()}`, "utf8")
    .digest("hex");
}

export function computeSubjectHash(subject: string): string {
  return createHash("sha256")
    .update(subject.trim().toLowerCase(), "utf8")
    .digest("hex");
}

export function generateSendIdempotencyKey(
  identityId: string,
  draftId: string,
  contentHash: string,
): string {
  return `send:${identityId}:${draftId}:${contentHash.slice(0, 16)}`;
}

