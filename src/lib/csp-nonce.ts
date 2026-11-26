import { headers } from "next/headers";

export async function getCspNonce(): Promise<string | undefined> {
  const headerStore = await headers();
  return headerStore.get("x-nonce") ?? undefined;
}
