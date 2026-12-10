# Deposit playground

From the repository root, run `pnpm install --frozen-lockfile` followed by `npm run dev`. The private workspace package imports the public widgets package entry point. Build a static deployment with `pnpm build:demo` and serve `demo/dist`.

Set `VITE_REOWN_PROJECT_ID` in `demo/.env.local` or the repository root’s `.env.local` or `.env`, then restart Vite. Add your playground origin to the Reown project’s allowed origins. The environment takes precedence over the demo file, and the demo file takes precedence over the repository root. Variables starting with `VITE_` are public in the browser. Supply a Nexus client ID or onramp client source in the demo environment if your middleware requires one.

Use **Connect Wallet** in the app header to open Reown before choosing a funding method. The widget uses the parent’s connected account and provider, including an existing session restored on page load. Alternatively, choose a funding method and click **Continue** while disconnected. The widget calls the same parent connector, then continues with that method after connection. Clicking a connected address in the header opens Reown account management.

The three examples use mainnet. The wallet examples deliver native USDC to the connected account. The Aave example supplies Base USDC to Aave V3 and credits the connected wallet as beneficiary. Live wallet actions require a supported route and network gas.

Token addresses come from [Circle's USDC deployments](https://developers.circle.com/stablecoins/usdc-contract-addresses). The pool comes from the [Aave Base address book](https://github.com/bgd-labs/aave-address-book/blob/main/src/AaveV3Base.sol).

The playground sets the deposit recipient only after the wallet supplies a connected account and signing provider.

The Aave example budgets 350,000 gas units for the Base USDC supply before a cash purchase when the wallet still needs funds or approval. Three confirmed calls to the same pool used between 175,996 and 213,385 units. Operators can override the budget with a positive integer in `VITE_AAVE_SUPPLY_GAS_LIMIT`. The wallet estimates the funded supply again after any approval. Recheck the budget after a pool or calldata change. [Supply receipts on BaseScan](https://basescan.org/tx/0x8e666e8297142ba343a157fcdfa81306f0f77ace95af54fb4373f61b9721d0ed), [second receipt](https://basescan.org/tx/0x164b9c8d109c8c7c1664c791233d5e2b97b2acbe327f17bd8f544ed7e7af9717), [third receipt](https://basescan.org/tx/0x6d549408cff803682755ba821981b26a71c0dcdf5ff9ff41c9589968863cbdac).

The provider returns to `/onramp/complete` on the demo origin. Serve that path from `demo/dist/onramp/complete/index.html` before any single-page fallback. The included Vite development and preview servers handle this path on localhost as well.
