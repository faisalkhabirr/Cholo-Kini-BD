import { describe, expect, it } from "vitest";
import { resolveReportRange } from "@/modules/reports/range";

describe("resolveReportRange", () => {
  it("defaults to a single Dhaka day", () => {
    const result = resolveReportRange();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.range.from).toBe(result.range.to);
    expect(result.range.dateKeys).toHaveLength(1);
    expect(result.range.start.toISOString()).toContain("T18:00:00.000Z");
  });

  it("builds an exclusive end and date keys", () => {
    const result = resolveReportRange({
      from: "2026-11-25",
      to: "2026-11-27",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.range.dateKeys).toEqual([
      "2026-11-25",
      "2026-11-26",
      "2026-11-27",
    ]);
    expect(result.range.endExclusive.toISOString()).toBe(
      "2026-11-27T18:00:00.000Z",
    );
  });

  it("rejects invalid, reversed, and over-90-day ranges", () => {
    expect(resolveReportRange({ from: "2026-02-30" }).ok).toBe(false);
    expect(
      resolveReportRange({ from: "2026-11-27", to: "2026-11-26" }).ok,
    ).toBe(false);
    expect(
      resolveReportRange({ from: "2026-01-01", to: "2026-04-01" }).ok,
    ).toBe(false);
  });

  it("accepts exactly 90 days", () => {
    const result = resolveReportRange({
      from: "2026-01-01",
      to: "2026-03-31",
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.range.dateKeys).toHaveLength(90);
  });
});
