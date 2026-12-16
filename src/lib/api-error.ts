export type ApiFieldErrors = Record<string, string[]>;

export type ParsedApiError = {
  message: string;
  errors: ApiFieldErrors;
};

export async function readApiError(response: Response): Promise<ParsedApiError> {
  const body = (await response.json().catch(() => null)) as
    | {
        detail?: string;
        title?: string;
        errors?: Record<string, unknown>;
      }
    | null;
  const errors: ApiFieldErrors = {};
  if (body?.errors && typeof body.errors === "object") {
    for (const [key, value] of Object.entries(body.errors)) {
      const messages = (Array.isArray(value) ? value : [value])
        .filter((entry) => typeof entry === "string" && entry.trim().length > 0)
        .map((entry) => String(entry));
      if (messages.length > 0) errors[key] = messages;
    }
  }
  const firstError = Object.values(errors).flat()[0];
  return {
    message: body?.detail ?? firstError ?? body?.title ?? "Request failed.",
    errors,
  };
}

export function fieldErrorSummary(errors: Record<string, unknown>): string {
  const count = Object.values(errors).filter(Boolean).length;
  return `${count} field${count === 1 ? " needs" : "s need"} attention.`;
}
