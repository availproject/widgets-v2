import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import ts from "typescript";

const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean);
const runtime = tracked.filter((path) => /^src\/.*\.[cm]?[jt]sx?$/.test(path));
const manifest = JSON.parse(readFileSync("package.json", "utf8"));
assert.deepEqual(manifest.files, ["dist"], "Publish the built library only.");
for (const [name, version] of Object.entries({
  ...manifest.dependencies,
  ...manifest.devDependencies,
})) {
  assert.match(version, /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/, `Pin the reviewed version of ${name}.`);
}
const secret =
  /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----|(?:gh[pousr]_|github_pat_)[a-zA-Z0-9_]{30,}|npm_[a-zA-Z0-9]{36}|(?:AKIA|ASIA)[A-Z0-9]{16}|\b(?:private[_-]?key|wallet[_-]?secret)\b["']?\s*[:=]\s*["']?(?:0x)?[a-f0-9]{64}(?![a-f0-9])/i;
const lockfiles = new Set(["pnpm-lock.yaml", "package-lock.json", "yarn.lock"]);
for (const path of tracked) {
  assert(
    !/^(?:\.env(?:\..+)?|.*\/\.env(?:\..+)?)$/.test(path) || basename(path) === ".env.example",
    `Review tracked environment file ${path}`,
  );
  if (lockfiles.has(basename(path)) || path === "src/api/schema.ts" || !lstatSync(path).isFile())
    continue;
  const content = readFileSync(path);
  if (!content.includes(0))
    assert(!secret.test(content.toString("utf8")), `Potential credential in ${path}`);
}

function inspectImports(file, source, report) {
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
  function visit(node) {
    let target;
    let eager = false;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      target = node.moduleSpecifier;
      eager = true;
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === "require"))
    ) {
      target = node.arguments[0];
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      target = node.argument.literal;
    } else if (ts.isExternalModuleReference(node)) {
      target = node.expression;
    }
    if (target && ts.isStringLiteralLike(target)) report(target.text, eager);
    ts.forEachChild(node, visit);
  }
  visit(ast);
}

const demo = resolve("demo");
function assertLibraryImport(target, importer) {
  const specifier = target.split(/[?#]/, 1)[0];
  const demoPath = specifier.startsWith(".") && resolve(dirname(importer), specifier);
  const forbidden =
    /(?:^|\/)(?:@reown\/|@(?:avail-project|availproject)\/(?:widgets-demo|nexus(?:-core|-sdk(?:-v2)?)?)(?:\/|$))/;
  assert(
    !forbidden.test(specifier) &&
      !specifier.startsWith("/demo/") &&
      !(demoPath && (demoPath === demo || demoPath.startsWith(demo + sep))),
    `Demo or Nexus SDK import in ${importer}: ${target}`,
  );
}

let largest = 0;
for (const path of runtime) {
  const source = readFileSync(path, "utf8");
  if (path === "src/api/schema.ts" || path.endsWith(".d.ts")) continue;
  inspectImports(path, source, (target) => assertLibraryImport(target, path));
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
const emitted = new Set();
const declared = { ...manifest.peerDependencies, ...manifest.dependencies };
for (const file of readdirSync(dist, { recursive: true, withFileTypes: true })) {
  if (!file.isFile()) continue;
  const path = join(file.parentPath, file.name);
  emitted.add(path);
  if (!/\.(?:[cm]?js)$/.test(file.name)) continue;
  const source = readFileSync(path, "utf8");
  assert(!secret.test(source), `Potential credential in the built ${file.name}`);
  const local = [];
  inspectImports(path, source, (specifier, eager) => {
    assertLibraryImport(specifier, path);
    if (specifier.startsWith(".")) {
      local.push({ target: fileURLToPath(new URL(specifier, pathToFileURL(path))), eager });
      return;
    }
    const pkg = specifier.startsWith("@")
      ? specifier.split("/").slice(0, 2).join("/")
      : specifier.split("/")[0];
    assert(Object.hasOwn(declared, pkg), `Undeclared runtime dependency ${pkg} in ${file.name}`);
  });
  chunks.set(path, gzipSync(source, { level: 9 }).length);
  imports.set(path, local);
}
for (const [owner, dependencies] of imports) {
  for (const { target } of dependencies) {
    assert(
      emitted.has(target),
      `Missing packaged dependency ${basename(target)} imported by ${basename(owner)}`,
    );
  }
}
const initial = new Set();
function visit(path) {
  if (initial.has(path)) return;
  assert(chunks.has(path), `Missing built chunk ${basename(path)}`);
  initial.add(path);
  for (const { target, eager } of imports.get(path)) {
    if (eager && chunks.has(target)) visit(target);
  }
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
