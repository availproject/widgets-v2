# Avail Nexus Widgets

React components for EVM deposits through the Nexus Intent API. The host application supplies React and React DOM.

```sh
pnpm install --frozen-lockfile
pnpm verify:release
```

Import the ESM package with `import { NexusWidget } from "@avail-project/widgets"`.

The funding picker uses the original wallet and payment logos hosted at `https://app.paper.design`. Apps with a Content Security Policy can allow that origin in `img-src`. If a hosted image is blocked or unavailable, the widget loads the matching artwork included in the npm package. The host app can use its normal asset pipeline for the fallback.

## Release

Configure an npm trusted publisher for `@avail-project/widgets` using the GitHub repository `availproject/widgets-v2` and the workflow filename `release.yml`. A published GitHub Release tagged `v<package version>` runs verification and publishes with OIDC provenance. The release operator must have permission to configure the existing npm package.

## Configure a deposit

Wrap the widget in the provider for the connected EVM wallet. Each provider owns its account state.

```tsx
import { NexusProvider, NexusWidget } from "@avail-project/widgets";

<NexusProvider provider={walletProvider}>
  <NexusWidget config={{
    mode: "deposit",
    route: "exactIn",
    clientId: publicClientId,
    title: "Deposit USDC",
    destination: { chainId: 8453, token: usdcOnBase, recipient: appRecipient },
    onramp: { enabled: true },
    appearance: { theme: "system" },
  }} />
</NexusProvider>
```

For a contract, supply `destination.call(amount, account)` returning the call target, ABI-encoded data and optionally a spender or native value. Set `creditsBeneficiary` only when the call credits the supplied account explicitly. Address deposits credit the configured recipient. Apps that identify a depositor by transaction sender need a beneficiary-aware contract call for routed deposits. Routed contract calls require one supported Circle USDC source and a Relay quote guaranteeing the encoded amount. Other source configurations can deposit directly on the destination network when the wallet has the token and gas.

The wallet presents each approval, signature and transfer individually. The widget tracks routed deposits through the API. Direct and cash receipts are stored in the current browser for the connected account. Client IDs are public. Apps needing a secret API key should configure a server-side proxy.

Regenerate the API types with `pnpm generate:api /path/to/nexus-intent-api.json`. The supplied OpenAPI declares the successful quote response, and other response projections follow the middleware. Feature branches add exact-input, exact-output and cash flows independently for review.
