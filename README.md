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

Use the same wallet session for your app header and the widget. Pass the host’s EIP-1193 provider to `NexusProvider` and its popup handler in `config.onConnect`. An account connected from the header can fund a deposit immediately. If the user is disconnected when they select a funding method and press **Continue**, the widget opens the host’s popup from that click. It keeps the funding picker visible and continues with the chosen method once the host supplies the connected provider.

Once the provider confirms an account, it starts one balance read while the tab is visible and online. A closed deposit widget can also preload its configured token and chains. Opening **Deposit with Wallet** reuses the in-memory balance or joins the pending read. If the balance is over 30 seconds old, the funding screen displays it while refreshing in the background. A closed widget does no periodic polling.

If you mount the widget later and use a custom middleware or client ID, set `apiBaseUrl` and `identity.clientId` on `NexusProvider.config` so the first read uses that service. A mounted widget can override either value. Balance snapshots are scoped to the endpoint, client ID and wallet account.

```tsx
import { NexusProvider, NexusWidget } from "@avail-project/widgets";

<NexusProvider provider={walletProvider /* undefined until connected */}>
  <NexusWidget config={{
    mode: "deposit",
    onConnect: openWalletModal,
    route: "exactIn",
    clientId: publicClientId,
    title: "Deposit USDC",
    destination: { chainId: 8453, token: usdcOnBase, recipient: appRecipient },
    onramp: { enabled: true },
    appearance: { theme: "system" },
  }} />
</NexusProvider>
```

For a contract, supply `destination.call(amount, account)` returning the call target, ABI-encoded data and optionally a spender or native value. Set `creditsBeneficiary` only when the call credits the supplied account explicitly. Address deposits credit the configured recipient. Apps that identify a depositor by transaction sender need a beneficiary-aware contract call for routed deposits. The Intent API determines which funding assets can pay for a routed contract deposit. The widget verifies that the single-source Relay quote supports destination calls and guarantees the encoded amount.

The wallet presents each approval, signature and transfer individually. The widget tracks routed deposits through the API. Direct and cash receipts are stored in the current browser for the connected account. Client IDs are public. Apps needing a secret API key should configure a server-side proxy.

Regenerate the API types with `pnpm generate:api /path/to/nexus-intent-api.json`. The supplied OpenAPI declares the successful quote response, and other response projections follow the middleware. Feature branches add exact-input, exact-output and cash flows independently for review.

## Published deposit configuration

Existing deposit integrations can keep their fixed destination chain, accepted token list and transaction builder. The example below assumes the host owns the wallet session and exports its application-specific `buildDeposit` function. The widget can mount before the host has an address or provider.

```tsx
import { NexusProvider, NexusWidget, type NexusWidgetDepositConfig } from "@avail-project/widgets";

const deposit = {
  mode: "deposit",
  route: "exactOutput",
  destination: { chain: 8453, tokens: [{ address: usdcOnBase, symbol: "USDC", decimals: 6 }] },
  depositAddress: vaultAddress,
  executeDeposit: buildDeposit,
  enableOnRamp: true,
  prefill: { amount: "10" },
  validation: { minAmount: "1", maxAmount: "1000" },
  appearance: { heading: "Fund your vault", appName: "Vault", mode: "system" },
} satisfies NexusWidgetDepositConfig;

<NexusProvider provider={wallet.provider} config={{ network: "mainnet", identity: { clientId } }}>
  <NexusWidget
    connectedAddress={wallet.address}
    config={{ ...deposit, onConnect: openWalletModal }}
    onComplete={showReceipt}
    onError={showError}
  />
</NexusProvider>
```

| Integration setting | Behavior |
| --- | --- |
| Wallet connection | Continue invokes `onConnectClick` when supplied, then falls back to `onConnectWallet` or `config.onConnect`. The host supplies the provider prop or calls `useNexus().handleInit(provider)` inside the provider tree. `handleDisconnect()` clears an imperatively attached wallet. An optional `connectedAddress` must match the active EIP-1193 account. |
| Deposit route and assets | The documented shape defaults to `exactOutput`. Use `exactInput` to spend specific amounts. After wallet funding, exact input opens the source token selector and exact output opens the destination amount form. Exact output starts with the first configured destination token. Its token button can switch among the host’s allowed destinations. The compact v3 shape continues to support `exactIn` and `exactOut`. |
| Limits and prefill | Decimal strings use destination-token units. Exact-output prefill populates the amount field. Minimum and maximum apply to the reviewed deposit amount, including a routed exact-input contract call’s guaranteed amount. The widget checks the selected token’s precision against the funding source. |
| Transaction builder | `executeDeposit(symbol, address, amount, chainId, user)` returns the call to the configured deposit contract, positive bigint gas and optional calldata, native value or token approval. The approval must use the selected ERC-20 and fit within the reviewed amount. Wallet execution uses the supplied gas. Relay estimates destination gas on routed calls. |
| Funding | `enableOnRamp` enables the cash option. With cash disabled, the documented configuration opens the wallet flow directly for a connected account. A disconnected user can choose wallet funding to open the host connector. Direct deposits use wallet RPC. Routed ERC-20 contract deposits require a single source accepted by Relay, a verified minimum, zero native call value, and explicit `creditsBeneficiary: true` for a contract that credits the supplied user. |
| Presentation | `theme` takes precedence over `appearance.mode`. Branding supports `heading`, `appName`, `appLogoURL` and `primaryColor`. The documented default is light. `embed={false}` enables a modal with controlled `open` / `onOpenChange` or uncontrolled `defaultOpen`. Its close button invokes `onClose`. |
| Notifications and privacy | `onStart`, `onComplete(explorerUrl?)` and `onError(message)` notify the host about execution. A direct receipt URL is supplied when an HTTPS explorer is known. Documented integrations export telemetry only with an explicit client ID and configured collector. Provider-level `observability.disableLogging` disables widget diagnostics and telemetry. |
| SDK and network | This build implements mainnet EVM deposits using the Intent API. A Wagmi host can pass its connector’s EIP-1193 provider to `handleInit`. Automatic Wagmi discovery, SDK methods, the shadcn installer, Send and Swap remain outside this package. |

See the [provider guide](https://docs.availproject.org/docs/nexus/widgets), [exact-output configuration](https://docs.availproject.org/docs/nexus/widgets/deposit) and [exact-input configuration](https://docs.availproject.org/docs/nexus/widgets/deposit-exact-input).

## Telemetry

Configure either or both destinations on the widget. Use a public PostHog project token and a browser-facing SigNoz OTLP endpoint. For collectors requiring private credentials, point the widget at your server's forwarding endpoint.

```tsx
<NexusWidget config={{
  telemetry: {
    posthog: { projectToken: "your-public-project-token" },
    signoz: { logsUrl: "/telemetry/v1/logs" }
  }
}} />
```

The widget batches action names, operation results and durations. An in-memory random ID groups events from one mounted widget. Wallet addresses, balances, transaction identifiers, signatures, calldata and raw exceptions stay out of the exported records. Each collector must allow requests from your application's origin.
