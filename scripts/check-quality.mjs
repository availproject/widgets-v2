import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import ts from "typescript";

const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean);
const runtime = tracked.filter((path) => /^src\/.*\.(?:ts|tsx)$/.test(path));
const manifest = JSON.parse(readFileSync("package.json", "utf8"));
assert.deepEqual(manifest.files, ["dist"], "Publish the built library only.");
for (const [name, version] of Object.entries({
  ...manifest.dependencies,
  ...manifest.devDependencies,
})) {
  assert.match(version, /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/, `Pin the reviewed version of ${name}.`);
}
for (const path of tracked) {
  assert(
    !/^(?:\.env(?:\..+)?|.*\/\.env(?:\..+)?)$/.test(path) || basename(path) === ".env.example",
    `Review tracked environment file ${path}`,
  );
}
const secret =
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|(?:ghp_|github_pat_)[a-zA-Z0-9_]{30,}|AKIA[A-Z0-9]{16}/;
let largest = 0;
for (const path of runtime) {
  const source = readFileSync(path, "utf8");
  assert(!secret.test(source), `Potential credential in ${path}`);
  if (path === "src/api/schema.ts" || path.endsWith(".d.ts")) continue;
  const lines = source.split("\n").filter((line) => line.trim()).length;
  largest = Math.max(largest, lines);
  assert(
    lines <= 350,
    `${path} has ${lines} nonblank lines. Review its responsibilities or split it.`,
  );
  assert(
    !/dangerouslySetInnerHTML|\beval\s*\(|new Function\s*\(/.test(source),
    `Review executable or raw HTML content in ${path}`,
  );
  if (path.startsWith("src/ui/")) {
    assert(
      !/\bfetch\s*\(|\blocalStorage\b|eth_sendTransaction|eth_signTypedData/.test(source),
      `Move wallet, storage or network operations out of ${path}`,
    );
  }
}

const dist = resolve("dist");
const chunks = new Map();
const imports = new Map();
for (const file of readdirSync(dist, { recursive: true, withFileTypes: true })) {
  if (!file.isFile() || !file.name.endsWith(".js")) continue;
  const name = file.name;
  const path = join(file.parentPath, name);
  const source = readFileSync(path, "utf8");
  assert(!secret.test(source), `Potential credential in the built ${name}`);
  const dependencies = [];
  const ast = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  for (const statement of ast.statements) {
    if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
    const target = statement.moduleSpecifier;
    if (!target || !ts.isStringLiteral(target)) continue;
    if (target.text.startsWith(".")) dependencies.push(resolve(dirname(path), target.text));
    else {
      const pkg = target.text.startsWith("@")
        ? target.text.split("/").slice(0, 2).join("/")
        : target.text.split("/")[0];
      assert(
        Object.hasOwn({ ...manifest.peerDependencies, ...manifest.dependencies }, pkg),
        `Undeclared runtime dependency ${pkg} in ${name}`,
      );
      assert(
        !/^(?:@reown\/|@avail-project\/nexus-core$)/.test(pkg),
        `Demo or SDK code leaked into the package: ${pkg}`,
      );
    }
  }
  chunks.set(path, gzipSync(source, { level: 9 }).length);
  imports.set(path, dependencies);
}
const initial = new Set();
function visit(path) {
  if (initial.has(path)) return;
  assert(chunks.has(path), `Missing built chunk ${basename(path)}`);
  initial.add(path);
  for (const next of imports.get(path)) visit(next);
}
visit(join(dist, "index.js"));
const size = (paths) => Array.from(paths).reduce((total, path) => total + chunks.get(path), 0);
const startup = size(initial);
const total = size(chunks.keys());
assert(
  startup <= 40 * 1024,
  `Initial widget JavaScript exceeds its 40 KiB gzip budget: ${startup} bytes`,
);
assert(total <= 96 * 1024, `Widget JavaScript exceeds its 96 KiB gzip budget: ${total} bytes`);
process.stdout.write(
  `Quality gate: ${runtime.length} source files, largest handwritten module ${largest} nonblank lines, ${startup} initial and ${total} total gzip bytes.\n`,
);
