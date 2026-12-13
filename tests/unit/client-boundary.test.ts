import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as ts from "typescript";

/**
 * Guards the boundary that broke production once: a client component
 * (`product-purchase-panel`) imported `lib/contact`, which had started
 * importing `lib/env`. The browser then parsed server-only variables at
 * module load and every product page died with a client-side exception.
 *
 * The build does not catch this because `env` is valid TypeScript; only the
 * browser fails. This test walks every client component's local import graph
 * and fails if it can reach `@/lib/env` or a `server-only` module.
 */

const ROOT = path.resolve(process.cwd(), "src");
const SOURCE_RE = /\.(ts|tsx)$/;

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (SOURCE_RE.test(entry.name)) out.push(full);
  }
  return out;
}

function isClientComponent(file: string): boolean {
  return /^\s*["']use client["']/.test(fs.readFileSync(file, "utf8"));
}

function importSpecifiers(file: string): string[] {
  const source = fs.readFileSync(file, "utf8");
  const scriptKind = file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, scriptKind);
  const specifiers: string[] = [];

  sourceFile.forEachChild((node) => {
    if (!ts.isImportDeclaration(node) || !ts.isStringLiteral(node.moduleSpecifier)) return;
    // `import type` is erased at build time and cannot execute in the browser.
    if (node.importClause?.isTypeOnly) return;
    specifiers.push(node.moduleSpecifier.text);
  });

  return specifiers;
}

describe("client component boundary", () => {
  it("never reaches server-only environment modules", () => {
    const files = walk(ROOT);
    const known = new Set(files.map((file) => path.resolve(file)));

    function resolveLocal(from: string, specifier: string): string | null {
      let base: string;
      if (specifier.startsWith("@/")) base = path.join(ROOT, specifier.slice(2));
      else if (specifier.startsWith(".")) base = path.resolve(path.dirname(from), specifier);
      else return null;

      for (const suffix of ["", ".ts", ".tsx", ".d.ts", "/index.ts", "/index.tsx"]) {
        const candidate = path.resolve(`${base}${suffix}`);
        if (known.has(candidate)) return candidate;
      }
      return null;
    }

    const violations: string[] = [];

    for (const client of files.filter(isClientComponent)) {
      const seen = new Set([client]);
      const queue: Array<[string, number]> = [[client, 0]];

      while (queue.length > 0) {
        const [file, depth] = queue.shift()!;
        for (const specifier of importSpecifiers(file)) {
          if (specifier === "server-only") {
            violations.push(`${path.relative(ROOT, client)} -> ${path.relative(ROOT, file)} imports server-only`);
          }
          if (specifier === "@/lib/env") {
            violations.push(
              `${path.relative(ROOT, client)} -> ${path.relative(ROOT, file)} imports @/lib/env (depth ${depth + 1})`,
            );
          }
          const next = resolveLocal(file, specifier);
          if (next && !seen.has(next)) {
            seen.add(next);
            queue.push([next, depth + 1]);
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
