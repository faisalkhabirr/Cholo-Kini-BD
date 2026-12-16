export type BasicFields = {
  name: string;
  slug: string;
  categoryId: string;
  brand: string;
  shortDescription: string;
  description: string;
  isFeatured: boolean;
  seoTitle: string;
  seoDescription: string;
};

export type BasicProductInput = {
  name: string;
  slug: string;
  categoryId: string;
  brand: string | null;
  shortDescription: string | null;
  description: string | null;
  isFeatured: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
};

export type BasicState = {
  draft: BasicFields;
  saved: BasicFields;
};

export type ServerReloadReason =
  | "upload"
  | "variant"
  | "publish"
  | "archive"
  | "image";

export type BasicAction =
  | { type: "edit"; field: keyof BasicFields; value: string | boolean }
  | { type: "server-reload"; product: BasicProductInput; reason: ServerReloadReason }
  | { type: "basic-saved"; product: BasicProductInput }
  | { type: "discard" };

export type BasicFieldErrors = Partial<Record<keyof BasicFields, string>>;

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function basicFieldsFromProduct(product: BasicProductInput): BasicFields {
  return {
    name: product.name,
    slug: product.slug,
    categoryId: product.categoryId,
    brand: product.brand ?? "",
    shortDescription: product.shortDescription ?? "",
    description: product.description ?? "",
    isFeatured: product.isFeatured,
    seoTitle: product.seoTitle ?? "",
    seoDescription: product.seoDescription ?? "",
  };
}

export function createBasicState(product: BasicProductInput): BasicState {
  const fields = basicFieldsFromProduct(product);
  return { draft: fields, saved: fields };
}

export function sameBasicFields(a: BasicFields, b: BasicFields): boolean {
  return (
    a.name === b.name &&
    a.slug === b.slug &&
    a.categoryId === b.categoryId &&
    a.brand === b.brand &&
    a.shortDescription === b.shortDescription &&
    a.description === b.description &&
    a.isFeatured === b.isFeatured &&
    a.seoTitle === b.seoTitle &&
    a.seoDescription === b.seoDescription
  );
}

export function basicStateReducer(state: BasicState, action: BasicAction): BasicState {
  switch (action.type) {
    case "edit":
      return {
        ...state,
        draft: { ...state.draft, [action.field]: action.value } as BasicFields,
      };
    case "server-reload": {
      // Variant edits, publish/archive and image uploads refresh the server
      // snapshot. Never wipe an unsaved basic-details draft during those reloads.
      const nextSaved = basicFieldsFromProduct(action.product);
      const wasClean = sameBasicFields(state.draft, state.saved);
      return {
        saved: nextSaved,
        draft: wasClean ? nextSaved : state.draft,
      };
    }
    case "basic-saved": {
      const next = basicFieldsFromProduct(action.product);
      return { draft: next, saved: next };
    }
    case "discard":
      return { ...state, draft: state.saved };
  }
}

export function validateBasicFields(fields: BasicFields): BasicFieldErrors {
  const errors: BasicFieldErrors = {};
  const name = fields.name.trim();
  const slug = fields.slug.trim();
  const brand = fields.brand.trim();
  const shortDescription = fields.shortDescription.trim();
  const seoTitle = fields.seoTitle.trim();
  const seoDescription = fields.seoDescription.trim();

  if (name.length < 1) {
    errors.name = "Enter a product name.";
  } else if (name.length > 200) {
    errors.name = "Name must be 200 characters or fewer.";
  }

  if (slug.length === 0) {
    errors.slug = "Enter a slug.";
  } else if (!SLUG_PATTERN.test(slug)) {
    errors.slug = "Use lowercase letters, numbers, and hyphens.";
  }

  if (fields.categoryId.trim().length === 0) {
    errors.categoryId = "Choose a category.";
  }

  if (brand.length > 120) {
    errors.brand = "Brand must be 120 characters or fewer.";
  }
  if (shortDescription.length > 600) {
    errors.shortDescription = "Short description must be 600 characters or fewer.";
  }
  if (fields.description.length > 20000) {
    errors.description = "Description must be 20,000 characters or fewer.";
  }
  if (seoTitle.length > 200) {
    errors.seoTitle = "SEO title must be 200 characters or fewer.";
  }
  if (seoDescription.length > 500) {
    errors.seoDescription = "SEO description must be 500 characters or fewer.";
  }

  return errors;
}

export function buildProductUpdatePayload(fields: BasicFields) {
  const brand = fields.brand.trim();
  const shortDescription = fields.shortDescription.trim();
  const seoTitle = fields.seoTitle.trim();
  const seoDescription = fields.seoDescription.trim();
  return {
    name: fields.name.trim(),
    slug: fields.slug.trim(),
    categoryId: fields.categoryId,
    // Optional columns send null so PATCH can clear them. Absent keys are
    // ignored by updateProduct(), preserving unchanged values.
    brand: brand.length > 0 ? brand : null,
    shortDescription: shortDescription.length > 0 ? shortDescription : null,
    description: fields.description.trim().length > 0 ? fields.description : null,
    isFeatured: fields.isFeatured,
    seoTitle: seoTitle.length > 0 ? seoTitle : null,
    seoDescription: seoDescription.length > 0 ? seoDescription : null,
  };
}
