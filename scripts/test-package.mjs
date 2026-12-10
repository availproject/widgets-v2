import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const manifest = JSON.parse(await readFile("package.json", "utf8"));
const fixture = await mkdtemp(join(tmpdir(), "nexus-widgets-consumer-"));
try {
  const [tarball] = JSON.parse(
    execFileSync("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", fixture], {
      encoding: "utf8",
    }),
  );
  assert.equal(tarball.name, "@avail-project/widgets");
  assert.ok(tarball.files.some((file) => file.path.endsWith(".d.ts")));
  assert.ok(
    tarball.files.some((file) => file.path === "dist/funding-brands.webp"),
    "Missing packaged funding artwork fallback",
  );
  for (const file of tarball.files) {
    assert.doesNotMatch(file.path, /^(?:src|demo|tests|scripts|\.github)\//);
  }

  const modules = join(fixture, "node_modules");
  const installed = join(modules, manifest.name);
  await mkdir(installed, { recursive: true });
  execFileSync("tar", [
    "-xzf",
    join(fixture, tarball.filename),
    "--strip-components=1",
    "-C",
    installed,
  ]);
  // Reuse just the dependency roots consumers receive, without a second network install.
  const required = { ...manifest.dependencies, ...manifest.peerDependencies };
  for (const name of [...Object.keys(required), "@types/react", "@types/react-dom"]) {
    const entry = join(modules, name);
    await mkdir(dirname(entry), { recursive: true });
    await symlink(resolve("node_modules", name), entry, "dir");
  }

  const publicImport = `import { NexusWidget } from "@avail-project/widgets";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
renderToString(createElement(NexusWidget));`;
  const consumer = join(fixture, "consumer.mjs");
  await writeFile(consumer, publicImport);
  execFileSync(process.execPath, [consumer], { stdio: "inherit" });

  const typedConsumer = join(fixture, "consumer.mts");
  await writeFile(
    typedConsumer,
    `import { createElement } from "react";
import { NexusProvider, NexusWidget, useNexus, type HostWallet, type WidgetConfig, type NexusWidgetDepositConfig } from "@avail-project/widgets";

const account = "0x1234567890123456789012345678901234567890";
const config: WidgetConfig = {
  route: "exactOut",
  appearance: { theme: "dark" },
  diagnostics: "warnings",
  destination: {
    chainId: 8453, token: account, recipient: account, creditsBeneficiary: true,
    call: (amount, beneficiary) => ({ to: beneficiary, data: "0x", value: amount }),
  },
};
const provider: HostWallet = { request: async () => [] };
createElement(NexusProvider, { provider, children: createElement(NexusWidget, { config }) });

const documented = {
  mode: "deposit",
  destination: { chain: 8453, tokens: [{ address: account, symbol: "USDC", decimals: 6 }] },
  depositAddress: account,
  executeDeposit: (_symbol, tokenAddress, amount, _chain, _user) => ({
    to: account, data: "0x1234", gas: 100000n,
    tokenApproval: { toTokenAddress: tokenAddress, amount, spender: account },
  }),
  prefill: { amount: "10" }, validation: { minAmount: "1", maxAmount: "100" },
  appearance: { appName: "Vault", heading: "Deposit", mode: "system" },
  onConnect: async () => {},
} satisfies NexusWidgetDepositConfig;

function HostWidget() {
  const { handleInit, handleDisconnect } = useNexus();
  return createElement(NexusWidget, {
    config: documented, connectedAddress: account, embed: false, defaultOpen: true,
    onConnectClick: () => handleInit(provider), onClose: handleDisconnect,
  });
}
createElement(NexusProvider, {
  config: { network: "mainnet", apiBaseUrl: "https://middleware.example", identity: { clientId: "consumer" }, observability: { disableLogging: true } },
  children: createElement(HostWidget),
});
`,
  );
  execFileSync(
    process.execPath,
    [
      resolve("node_modules/typescript/bin/tsc"),
      "--noEmit",
      "--strict",
      "--target",
      "ES2022",
      "--module",
      "NodeNext",
      "--moduleResolution",
      "NodeNext",
      "--types",
      "react,react-dom",
      typedConsumer,
    ],
    { cwd: fixture, stdio: "inherit" },
  );
} finally {
  await rm(fixture, { recursive: true, force: true });
}
