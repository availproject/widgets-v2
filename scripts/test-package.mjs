import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { NexusWidget } from "@avail-project/widgets";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

const [{ files }] = JSON.parse(
  execFileSync("npm", ["pack", "--dry-run", "--json"], { encoding: "utf8" }),
);
for (const path of ["dist/index.js", "dist/index.d.ts"]) {
  assert(
    files.some((file) => file.path === path),
    `Missing ${path}`,
  );
}
assert(!files.some((file) => /^(src|demo|node_modules)\//.test(file.path)));
assert.equal(typeof NexusWidget, "function");
renderToString(createElement(NexusWidget));
JSON.parse(readFileSync("package.json", "utf8"));
