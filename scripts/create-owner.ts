import "dotenv/config";
import { pool } from "../src/db";
import { createOwner } from "../src/modules/auth/service";

async function main() {
  const email = process.env.OWNER_EMAIL;
  const password = process.env.OWNER_PASSWORD;
  const name = process.env.OWNER_NAME ?? "Owner";

  if (!email || !password) {
    console.error(
      "Set OWNER_EMAIL and OWNER_PASSWORD (12+ chars) in the shell. Do not commit them.",
    );
    process.exitCode = 1;
    return;
  }

  if (password.length < 12) {
    console.error("OWNER_PASSWORD must be at least 12 characters.");
    process.exitCode = 1;
    return;
  }

  const result = await createOwner({ email, password, name });

  console.log(`Owner created: ${result.user.email}`);
  console.log("");
  console.log("TOTP secret (enter manually if the QR is unavailable):");
  console.log(result.secret);
  console.log("");
  console.log("otpauth URI:");
  console.log(result.otpauthUri);
  console.log("");
  console.log("Recovery codes (store offline; shown once):");
  for (const code of result.recoveryCodes) {
    console.log(`  ${code}`);
  }
  console.log("");
  console.log("Add the TOTP secret to your authenticator before signing in.");
}

main()
  .catch((error: unknown) => {
    console.error(
      "Owner creation failed:",
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
