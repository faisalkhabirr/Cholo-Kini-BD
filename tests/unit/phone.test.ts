import { describe, expect, it } from "vitest";
import { maskBdPhone, normalizeBdPhone } from "@/lib/phone";

describe("normalizeBdPhone", () => {
  it.each([
    ["01812345678", "01812345678"],
    ["+8801812345678", "01812345678"],
    ["8801812345678", "01812345678"],
    ["008801812345678", "01812345678"],
    ["1812345678", "01812345678"],
    ["01812 345678", "01812345678"],
    ["01812-345678", "01812345678"],
  ])("normalizes %s to %s", (input, expected) => {
    expect(normalizeBdPhone(input)).toEqual({ ok: true, phone: expected });
  });

  it.each(["", "   ", "0171234567", "018123456789", "02-1234567", "+1 555 0100", "abcdefghijk"])(
    "rejects %s",
    (input) => {
      expect(normalizeBdPhone(input).ok).toBe(false);
    },
  );

  it("masks the middle digits", () => {
    expect(maskBdPhone("01812345678")).toBe("018****678");
  });
});
