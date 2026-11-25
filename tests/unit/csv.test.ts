import { describe, expect, it } from "vitest";
import { csvCell, dhakaDateStamp, toCsv } from "@/lib/csv";

describe("csvCell", () => {
  it("quotes commas, quotes, and newlines", () => {
    expect(csvCell("House 1, Road 2")).toBe('"House 1, Road 2"');
    expect(csvCell('Say "hello"')).toBe('"Say ""hello"""');
    expect(csvCell("Line 1\nLine 2")).toBe('"Line 1\nLine 2"');
  });

  it("prefixes spreadsheet formula characters", () => {
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell("+8801812345678")).toBe("'+8801812345678");
    expect(csvCell("-2")).toBe("'-2");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell("\tvalue")).toBe("'\tvalue");
    expect(csvCell("\rvalue")).toBe('"\'\rvalue"');
  });

  it("leaves ordinary values alone", () => {
    expect(csvCell("CK-20261126-0001")).toBe("CK-20261126-0001");
    expect(csvCell(42)).toBe("42");
    expect(csvCell(null)).toBe("");
  });
});

describe("toCsv", () => {
  it("adds a UTF-8 BOM and CRLF rows", () => {
    const csv = toCsv([
      ["a", "b"],
      ["1", "2"],
    ]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toBe("\uFEFFa,b\r\n1,2\r\n");
  });
});

describe("dhakaDateStamp", () => {
  it("formats an ISO date in Asia/Dhaka", () => {
    expect(dhakaDateStamp(new Date("2026-11-25T20:00:00.000Z"))).toBe("2026-11-26");
  });
});
