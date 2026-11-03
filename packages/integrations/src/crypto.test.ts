import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decryptSecret, encryptSecret } from "./crypto.js";

describe("Authenticated cryptographic token protection", () => {
  const secretKey = "test-master-data-encryption-key-32ch";
  const token = "ya29.a0ARrdaM_test_gmail_refresh_token_example";
  const tenantA = "identity-tenant-uuid-1111";
  const tenantB = "identity-tenant-uuid-2222";

  it("encrypts and decrypts secret with tenant-bound associated data", () => {
    const encrypted = encryptSecret(token, secretKey, tenantA);
    assert.notEqual(encrypted, token);
    assert.match(encrypted, /^v1\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+$/);

    const decrypted = decryptSecret(encrypted, secretKey, tenantA);
    assert.equal(decrypted, token);
  });

  it("fails closed when attempting cross-tenant decryption (different associated data)", () => {
    const encryptedForTenantA = encryptSecret(token, secretKey, tenantA);

    assert.throws(
      () => {
        decryptSecret(encryptedForTenantA, secretKey, tenantB);
      },
      (err: Error) => err.message === "invalid_encrypted_secret",
      "Cross-tenant token decryption must fail authentication check",
    );
  });

  it("fails closed when associated data is omitted on a tenant-bound secret", () => {
    const encryptedForTenantA = encryptSecret(token, secretKey, tenantA);

    assert.throws(
      () => {
        decryptSecret(encryptedForTenantA, secretKey);
      },
      (err: Error) => err.message === "invalid_encrypted_secret",
      "Decryption without required associated data must fail",
    );
  });

  it("fails closed on tampered ciphertext or corrupted auth tag", () => {
    const encrypted = encryptSecret(token, secretKey, tenantA);
    const parts = encrypted.split(".");
    // Tamper with ciphertext
    const tampered = [parts[0], parts[1], parts[2], parts[3] + "corrupted"].join(".");

    assert.throws(
      () => {
        decryptSecret(tampered, secretKey, tenantA);
      },
      (err: Error) => err.message === "invalid_encrypted_secret",
    );
  });

  it("works with legacy non-associated secrets for backwards compatibility", () => {
    const encrypted = encryptSecret(token, secretKey);
    const decrypted = decryptSecret(encrypted, secretKey);
    assert.equal(decrypted, token);
  });
});
