# Deposit playground

From the repository root, run `pnpm install --frozen-lockfile` followed by `npm run dev`. The private workspace package imports the public widgets package entry point. Build a static deployment with `pnpm build:demo` and serve `demo/dist`.

Copy `demo/.env.example` to `demo/.env.local`. The widget’s **Connect wallet** button opens Reown when `VITE_REOWN_PROJECT_ID` is set. Without a project ID it connects to an installed browser wallet. If multiple wallets announce themselves, choose one in the playground settings. Supply a Nexus client ID or onramp client source if your middleware requires one. Variables starting with `VITE_` are visible in the browser.

The three examples use mainnet. The wallet examples deliver native USDC to the connected account. The Aave example supplies Base USDC to Aave V3 and credits the connected wallet as beneficiary. Live wallet actions require a supported route and network gas.

Token addresses come from [Circle's USDC deployments](https://developers.circle.com/stablecoins/usdc-contract-addresses). The pool comes from the [Aave Base address book](https://github.com/bgd-labs/aave-address-book/blob/main/src/AaveV3Base.sol).

The playground sets the deposit recipient only after the wallet supplies a connected account and signing provider.

For the Aave example, operators can set `VITE_AAVE_SUPPLY_GAS_LIMIT` to a measured positive integer gas limit for the configured Base USDC supply call. The widget uses this when pre-funding simulation is unavailable. Leave the value empty to use estimation. Re-measure after a pool or calldata change.

The provider returns to `/onramp/complete` on the demo origin. Serve that path from `demo/dist/onramp/complete/index.html` before any single-page fallback. The included Vite development and preview servers handle this path on localhost as well.
