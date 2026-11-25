"use client";

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex min-h-11 items-center rounded-lg border border-line px-4 text-sm print:hidden"
    >
      Print packing slip
    </button>
  );
}
