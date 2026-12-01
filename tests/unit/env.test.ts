import { describe, expect, it } from "vitest";
import { envSchema } from "@/lib/env";

describe("envSchema", () => {
  it("accepts a valid PostgreSQL configuration", () => {
    const result = envSchema.safeParse({
      NODE_ENV: "development",
      DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
      APP_URL: "http://localhost:3000",
      AUTH_ENCRYPTION_KEY: "BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=",
      TOTP_ISSUER: "Cholo Kini",
    });

    expect(result.success).toBe(true);
  });

  it("treats empty optional URLs as unset", () => {
    const result = envSchema.safeParse({
      NODE_ENV: "development",
      DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
      APP_URL: "http://localhost:3000",
      AUTH_ENCRYPTION_KEY: "BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=",
      NEXT_PUBLIC_APP_URL: "",
      R2_PUBLIC_BASE_URL: "",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.NEXT_PUBLIC_APP_URL).toBeUndefined();
      expect(result.data.R2_PUBLIC_BASE_URL).toBeUndefined();
    }
  });

  it("rejects an encryption key that is not 32 bytes", () => {
    const result = envSchema.safeParse({
      NODE_ENV: "development",
      DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
      APP_URL: "http://localhost:3000",
      AUTH_ENCRYPTION_KEY: "too-short",
    });

    expect(result.success).toBe(false);
  });

  it("rejects a non-PostgreSQL database URL", () => {
    const result = envSchema.safeParse({
      NODE_ENV: "development",
      DATABASE_URL: "mysql://localhost/db",
      APP_URL: "http://localhost:3000",
    });

    expect(result.success).toBe(false);
  });

  it("rejects a missing DATABASE_URL", () => {
    const result = envSchema.safeParse({
      NODE_ENV: "development",
      APP_URL: "http://localhost:3000",
    });

    expect(result.success).toBe(false);
  });
});
