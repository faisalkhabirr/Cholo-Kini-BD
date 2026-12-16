import { describe, expect, it } from "vitest";
import {
  basicStateReducer,
  buildProductUpdatePayload,
  createBasicState,
  sameBasicFields,
  validateBasicFields,
  type BasicProductInput,
  type ServerReloadReason,
} from "@/components/admin/product-editor-state";
import { productUpdateSchema } from "@/modules/catalog/schemas";

const baseProduct: BasicProductInput = {
  name: "Original product",
  slug: "original-product",
  categoryId: "11111111-1111-4111-8111-111111111111",
  brand: null,
  shortDescription: null,
  description: null,
  isFeatured: false,
  seoTitle: null,
  seoDescription: null,
};

const reloadReasons: ServerReloadReason[] = [
  "upload",
  "variant",
  "publish",
  "archive",
  "image",
];

describe("product editor state", () => {
  it.each(reloadReasons)(
    "preserves an unsaved basic edit when a %s reload returns the saved product",
    (reason) => {
      let state = createBasicState(baseProduct);
      state = basicStateReducer(state, {
        type: "edit",
        field: "name",
        value: "Unsaved draft name",
      });
      state = basicStateReducer(state, {
        type: "server-reload",
        reason,
        product: {
          ...baseProduct,
          name: "Original product",
          slug: "original-product-2",
        },
      });

      expect(state.draft.name).toBe("Unsaved draft name");
      expect(state.saved.name).toBe("Original product");
      expect(state.saved.slug).toBe("original-product-2");
      expect(sameBasicFields(state.draft, state.saved)).toBe(false);
    },
  );

  it("syncs a clean draft from the server and stays clean", () => {
    let state = createBasicState(baseProduct);
    state = basicStateReducer(state, {
      type: "server-reload",
      reason: "publish",
      product: { ...baseProduct, name: "Renamed on server" },
    });

    expect(state.draft.name).toBe("Renamed on server");
    expect(state.saved.name).toBe("Renamed on server");
    expect(sameBasicFields(state.draft, state.saved)).toBe(true);
  });

  it("discards only the draft, restoring the last saved snapshot", () => {
    let state = createBasicState(baseProduct);
    state = basicStateReducer(state, {
      type: "edit",
      field: "brand",
      value: "Draft brand",
    });
    state = basicStateReducer(state, { type: "discard" });

    expect(state.draft).toEqual(state.saved);
    expect(sameBasicFields(state.draft, state.saved)).toBe(true);
  });

  it("save flow: validates, becomes clean after save, then keeps details across upload reloads", () => {
    let state = createBasicState(baseProduct);
    state = basicStateReducer(state, {
      type: "edit",
      field: "name",
      value: "   ",
    });

    const invalid = validateBasicFields(state.draft);
    expect(invalid.name).toBeTruthy();

    state = basicStateReducer(state, {
      type: "edit",
      field: "name",
      value: "  Saved product  ",
    });
    state = basicStateReducer(state, {
      type: "edit",
      field: "slug",
      value: "saved-product",
    });
    expect(validateBasicFields(state.draft)).toEqual({});

    const payload = buildProductUpdatePayload(state.draft);
    expect(payload.name).toBe("Saved product");
    expect(payload.slug).toBe("saved-product");
    expect(payload.brand).toBeNull();

    state = basicStateReducer(state, {
      type: "basic-saved",
      product: {
        ...baseProduct,
        name: "Saved product",
        slug: "saved-product",
      },
    });
    expect(sameBasicFields(state.draft, state.saved)).toBe(true);

    state = basicStateReducer(state, {
      type: "server-reload",
      reason: "upload",
      product: {
        ...baseProduct,
        name: "Saved product",
        slug: "saved-product",
      },
    });
    expect(state.draft.name).toBe("Saved product");
    expect(sameBasicFields(state.draft, state.saved)).toBe(true);
  });

  it("rejects an empty slug so clearing a required URL never silently resets", () => {
    const state = basicStateReducer(
      { draft: { ...createBasicState(baseProduct).draft, slug: "" }, saved: createBasicState(baseProduct).draft },
      { type: "edit", field: "name", value: "Original product" },
    );
    expect(validateBasicFields(state.draft).slug).toBe("Enter a slug.");
  });

  it("accepts null clears and absent keys in the PATCH schema", () => {
    expect(productUpdateSchema.parse({ brand: null, description: null })).toEqual({
      brand: null,
      description: null,
    });
    expect(productUpdateSchema.parse({ seoTitle: "Only SEO" })).toEqual({
      seoTitle: "Only SEO",
    });
  });

  it("validates slug, required category, and field length limits like the API schema", () => {
    expect(validateBasicFields(createBasicState(baseProduct).draft)).toEqual({});
    expect(
      validateBasicFields({
        ...createBasicState(baseProduct).draft,
        slug: "Not A Slug",
        categoryId: "",
        brand: "b".repeat(121),
        shortDescription: "s".repeat(601),
        description: "d".repeat(20001),
        seoTitle: "t".repeat(201),
        seoDescription: "x".repeat(501),
      }),
    ).toMatchObject({
      slug: expect.any(String),
      categoryId: expect.any(String),
      brand: expect.any(String),
      shortDescription: expect.any(String),
      description: expect.any(String),
      seoTitle: expect.any(String),
      seoDescription: expect.any(String),
    });
  });

  it("builds a trimmed update payload with empty optional fields cleared", () => {
    expect(
      buildProductUpdatePayload({
        name: "  Name  ",
        slug: "  ",
        categoryId: "cat-id",
        brand: "  Brand ",
        shortDescription: " ",
        description: "line one\nline two",
        isFeatured: true,
        seoTitle: " Title ",
        seoDescription: "",
      }),
    ).toEqual({
      name: "Name",
      slug: "",
      categoryId: "cat-id",
      brand: "Brand",
      shortDescription: null,
      description: "line one\nline two",
      isFeatured: true,
      seoTitle: "Title",
      seoDescription: null,
    });
  });
});
