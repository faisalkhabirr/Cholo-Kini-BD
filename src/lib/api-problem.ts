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

export type ProblemFieldErrors = Record<string, string[]>;

const ERROR_FIELD_BY_CODE: Record<string, string> = {
  SLUG_EXISTS: "slug",
  INVALID_SLUG: "slug",
  SKU_EXISTS: "sku",
  DUPLICATE_SKU: "sku",
  DUPLICATE_VARIANT: "options",
  CATEGORY_NOT_FOUND: "categoryId",
  VARIANT_NOT_FOUND: "variantId",
  COMPARE_AT_BELOW_PRICE: "compareAtPriceMinor",
  NO_ACTIVE_VARIANT: "variants",
  NO_IMAGES: "photos",
  NO_FILES: "photos",
  TOO_MANY_IMAGES: "photos",
  TOO_MANY_FILES: "photos",
  FILE_TOO_LARGE: "photos",
  UNSUPPORTED_TYPE: "photos",
  IMAGE_TOO_SMALL: "photos",
  IMAGE_TOO_LARGE: "photos",
  INVALID_IMAGE: "photos",
  EMPTY_FILE: "photos",
};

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
  fieldErrors?: ProblemFieldErrors,
) {
  const payload: Record<string, unknown> = {
    type: problemType(code),
    title,
    status,
    detail,
    code,
    instance,
  };
  if (fieldErrors && Object.keys(fieldErrors).length > 0) {
    payload.errors = fieldErrors;
  }
  return NextResponse.json(payload, {
    status,
    headers: {
      "content-type": "application/problem+json",
    },
  });
}

function zodFieldErrors(error: ZodError): ProblemFieldErrors {
  const errors: ProblemFieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_form";
    const messages = errors[key] ?? [];
    messages.push(issue.message);
    errors[key] = messages;
  }
  return errors;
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
    const field = ERROR_FIELD_BY_CODE[error.code];
    return problem(
      error.status,
      error.code,
      error.code,
      error.message,
      instance,
      field ? { [field]: [error.message] } : undefined,
    );
  }

  if (error instanceof ZodError) {
    const errors = zodFieldErrors(error);
    return problem(
      400,
      "VALIDATION_ERROR",
      "Validation error",
      error.issues.map((issue) => issue.message).join("; "),
      instance,
      errors,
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
