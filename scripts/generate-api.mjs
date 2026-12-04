import { execFileSync } from "node:child_process";

const source = process.argv[2];
if (!source) throw new Error("Pass the path or URL to the Nexus Intent OpenAPI JSON snapshot.");
execFileSync("pnpm", ["exec", "openapi-typescript", source, "-o", "src/api/schema.ts"], {
  stdio: "inherit",
});
