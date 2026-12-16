import { describe, expect, it } from "vitest";
import { z } from "zod";
import { fieldErrorSummary, readApiError } from "@/lib/api-error";
import { handleApiError } from "@/lib/api-problem";
import { CatalogError } from "@/modules/catalog/errors";

describe("API validation errors", () => {
  it("maps Zod issues to dotted field paths while keeping a detail summary", async () => {
    const schema = z.object({
      name: z.string().min(1, "Enter a product name."),
      variants: z.array(z.object({ priceMinor: z.number().min(1, "Price is required.") })),
    });
    const parsed = schema.safeParse({ name: "", variants: [{ priceMinor: 0 }] });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;

    const response = handleApiError(parsed.error, "/api/v1/admin/products");
    expect(response.status).toBe(400);
    const body = (await response.json()) as {
      code: string;
      detail: string;
      errors: Record<string, string[]>;
    };
    expect(body.code).toBe("VALIDATION_ERROR");
    expect(body.errors.name).toEqual(["Enter a product name."]);
    expect(body.errors["variants.0.priceMinor"]).toEqual(["Price is required."]);
    expect(body.detail).toContain("Enter a product name.");
  });

  it("attaches a field hint for non-field catalogue errors", async () => {
    const response = handleApiError(
      new CatalogError("SLUG_EXISTS", 409, "A product with this slug already exists."),
      "/api/v1/admin/products/:id",
    );
    expect(response.status).toBe(409);
    const body = (await response.json()) as { errors?: Record<string, string[]> };
    expect(body.errors).toEqual({
      slug: ["A product with this slug already exists."],
    });
  });

  it("reads field errors from a problem response and counts fields", async () => {
    const response = new Response(
      JSON.stringify({
        title: "VALIDATION_ERROR",
        detail: "Two things need attention.",
        errors: {
          name: ["Enter a product name."],
          price: "Enter a valid price.",
        },
      }),
      { status: 400, headers: { "content-type": "application/problem+json" } },
    );
    const parsed = await readApiError(response);
    expect(parsed.message).toBe("Two things need attention.");
    expect(parsed.errors).toEqual({
      name: ["Enter a product name."],
      price: ["Enter a valid price."],
    });
    expect(fieldErrorSummary(parsed.errors)).toBe("2 fields need attention.");
  });
});
