import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { env } from "@/lib/env";
import { AuthError } from "@/modules/auth/errors";
import { CatalogError } from "@/modules/catalog/errors";
import { CheckoutError } from "@/modules/checkout/errors";
import { InventoryError } from "@/modules/inventory/errors";
import { MediaError } from "@/modules/media/errors";
import { EmailError } from "@/modules/notifications/types";
import { OrderError } from "@/modules/orders/errors";

const BASE = new URL("/problems", env.APP_URL).toString().replace(/\/+$/, "");

/** Absolute RFC 7807 `type` URI for a problem code. */
export function problemType(code: string): string {
  return `${BASE}/${code.toLowerCase()}`;
}

export function problem(
  status: number,
  code: string,
  title: string,
  detail: string,
  instance?: string,
) {
  return NextResponse.json(
    {
      type: problemType(code),
      title,
      status,
      detail,
      code,
      instance,
    },
    {
      status,
      headers: {
        "content-type": "application/problem+json",
      },
    },
  );
}

export function handleApiError(error: unknown, instance: string) {
  if (
    error instanceof AuthError ||
    error instanceof CatalogError ||
    error instanceof CheckoutError ||
    error instanceof InventoryError ||
    error instanceof MediaError ||
    error instanceof EmailError ||
    error instanceof OrderError
  ) {
    return problem(error.status, error.code, error.code, error.message, instance);
  }

  if (error instanceof ZodError) {
    return problem(
      400,
      "VALIDATION_ERROR",
      "Validation error",
      error.issues.map((issue) => issue.message).join("; "),
      instance,
    );
  }

  console.error("Unhandled API error", error instanceof Error ? error.message : error);
  return problem(
    500,
    "INTERNAL_ERROR",
    "Internal server error",
    "An unexpected error occurred.",
    instance,
  );
}
