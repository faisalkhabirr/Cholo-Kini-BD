import { describe, expect, it } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  generateTotpToken,
  hashRecoveryCode,
  totpUri,
  verifyRecoveryCode,
  verifyTotp,
} from "@/modules/auth/crypto";

describe("TOTP and encryption", () => {
  it("generates a valid TOTP code", async () => {
    const secret = generateTotpSecret();
    const token = await generateTotpToken(secret);
    await expect(verifyTotp(secret, token)).resolves.toBe(true);
  });

  it("rejects an invalid TOTP code", async () => {
    const secret = generateTotpSecret();
    await expect(verifyTotp(secret, "000000")).resolves.toBe(false);
  });

  it("creates an otpauth URI", () => {
    const secret = generateTotpSecret();
    const uri = totpUri("staff@example.com", secret);
    expect(uri).toContain("otpauth://totp/");
    expect(uri).toContain(`secret=${secret}`);
  });

  it("encrypts and decrypts a secret", () => {
    const payload = encryptSecret("top-secret-value");
    expect(payload).not.toContain("top-secret-value");
    expect(decryptSecret(payload)).toBe("top-secret-value");
  });

  it("generates single-use recovery codes that verify", () => {
    const codes = generateRecoveryCodes(3);
    expect(codes).toHaveLength(3);
    expect(codes[0]).toMatch(/^[A-F0-9]{5}-[A-F0-9]{5}-[A-F0-9]{5}-[A-F0-9]{5}$/);

    const hashes = codes.map(hashRecoveryCode);
    expect(verifyRecoveryCode(codes[0]!, hashes)).toBe(true);
    expect(verifyRecoveryCode("AAAAA-BBBBB-CCCCC-DDDDD", hashes)).toBe(false);
  });
});
