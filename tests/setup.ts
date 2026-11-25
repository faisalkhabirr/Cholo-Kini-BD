const testEnv = process.env as Record<string, string | undefined>;

testEnv.NODE_ENV ??= "test";
testEnv.DATABASE_URL ??=
  "postgresql://cholokini:cholokini_dev_password@localhost:5432/cholokini";
testEnv.APP_URL ??= "http://localhost:3000";
testEnv.NEXT_PUBLIC_APP_URL ??= "http://localhost:3000";
testEnv.AUTH_ENCRYPTION_KEY ??= "BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=";
testEnv.TOTP_ISSUER ??= "Cholo Kini";
testEnv.EMAIL_FROM ??= "Cholo Kini <orders@test.local>";
