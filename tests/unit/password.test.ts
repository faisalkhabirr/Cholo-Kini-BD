import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/modules/auth/crypto";

describe("password hashing", () => {
  it("hashes and verifies an argon2id password", async () => {
    const digest = await hashPassword("correct horse battery staple");
    expect(digest).toMatch(/^\$argon2id\$/);
    await expect(verifyPassword("correct horse battery staple", digest)).resolves.toBe(true);
  });

  it("rejects the wrong password", async () => {
    const digest = await hashPassword("correct horse battery staple");
    await expect(verifyPassword("wrong password", digest)).resolves.toBe(false);
  });

  it("uses a unique salt per hash", async () => {
    const first = await hashPassword("same password");
    const second = await hashPassword("same password");
    expect(first).not.toBe(second);
  });
});
