# Nexus Widgets development rules

This repository ships the React package `@avail-project/widgets`. Each widget instance owns its state. Keep React and React DOM external and keep demo and wallet-connection packages out of the shipped library.

## Intent API and wallet

- Use the generated OpenAPI types and the Intent API directly. Changes to the contract belong in the schema and generator. Keep wallet and network operations out of screen components.
- Render the backend's chains, tokens, balances, fees, prices, amounts and route capabilities. Refresh an expired quote or a quote whose inputs changed. Show a loading state until it arrives. Let the backend enforce provider limits.
- In exact-input and exact-output deposit flows, derive calldata from confirmed values and the configured contract. Check the quoted route supports those calls. Require an explicit beneficiary when a relay will make a deposit on the user's behalf.
- Follow the quote's approval, permit, signature, deposit and submission steps in order. Present one wallet request at a time. Verify the active account and chain, wait for required receipts and avoid repeating a submitted transaction on retry.
- Use the connected wallet for direct deposits of the destination asset on the destination chain. Check funds and gas before requesting a signature. Poll contract receipts for direct transactions and the Intent API for routed transactions.
- Keep unsupported capabilities unavailable until the API or the configured provider documents them. Preserve pending, failed, refunded and partially completed states the backend can identify.

## UI and data

- Keep the widget's styles encapsulated. Expose customization through the public configuration. Preserve keyboard operation, accessible focus, readable progress, reduced motion and clear error recovery.
- Keep provider objects, addresses, transaction hashes, balances, signatures, calldata and unfiltered errors out of diagnostics and telemetry. Expose explorer links only through the relevant UI.
- Use stable public event names and centrally mapped errors. Release builds start with diagnostics disabled. Abort stale requests and stop timers when users leave or switch accounts.

## Changes and verification

- Use the pinned Node and pnpm versions, exact dependencies and the checked-in lockfile. Review the install policy before approving lifecycle scripts.
- Keep modules focused and imports tree-shakable. Add a focused regression test when custom state, money handling, retries or a public API contract can regress.
- Run the applicable package checks before committing. Run `pnpm verify:release` before requesting review. Preserve the public entry point, types, styles and package-consumer import.
