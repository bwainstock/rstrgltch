import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

/** Preview with the live site's security headers, so tests catch anything they block. */
function productionHeaders(): Record<string, string> {
  const lines = readFileSync(new URL("./public/_headers", import.meta.url), "utf8")
    .split("\n")
    .filter((line) => line.startsWith("  "));
  return Object.fromEntries(
    lines.map((line) => {
      const separator = line.indexOf(":");
      return [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
    }),
  );
}

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5199,
    strictPort: true,
  },
  preview: { headers: productionHeaders() },
  worker: { format: "es" },
  test: { include: ["src/**/*.test.ts"] },
});
