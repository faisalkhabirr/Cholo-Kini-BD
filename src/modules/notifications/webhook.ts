import { createHmac, timingSafeEqual } from "node:crypto";

export function verifySvixSignature(input: {
  rawBody: string;
  headers: Headers;
  secret: string;
  now?: Date;
  toleranceSeconds?: number;
}): boolean {
  const id = input.headers.get("svix-id");
  const timestamp = input.headers.get("svix-timestamp");
  const signatureHeader = input.headers.get("svix-signature");

  if (!id || !timestamp || !signatureHeader) return false;

  const timestampSeconds = Number(timestamp);
  if (!Number.isFinite(timestampSeconds)) return false;

  const nowSeconds = Math.floor((input.now ?? new Date()).getTime() / 1000);
  const tolerance = input.toleranceSeconds ?? 300;
  if (Math.abs(nowSeconds - timestampSeconds) > tolerance) return false;

  const secretValue = input.secret.startsWith("whsec_")
    ? input.secret.slice("whsec_".length)
    : input.secret;

  let key: Buffer;
  try {
    key = Buffer.from(secretValue, "base64");
  } catch {
    return false;
  }
  if (key.length === 0) return false;

  const signedContent = `${id}.${timestamp}.${input.rawBody}`;
  const expected = createHmac("sha256", key).update(signedContent).digest("base64");
  const expectedBuffer = Buffer.from(expected);
  const candidates = signatureHeader.split(" ").map((part) => {
    const [version, signature] = part.split(",", 2);
    return version === "v1" && signature ? signature : null;
  });

  return candidates.some((candidate) => {
    if (!candidate) return false;
    const actual = Buffer.from(candidate);
    return (
      actual.length === expectedBuffer.length &&
      timingSafeEqual(actual, expectedBuffer)
    );
  });
}
