# Cash deposits

Enable `onramp: { enabled: true }` and configure the destination chain, token, recipient and optional call. The middleware must have a cash provider enabled. Its public attribution value defaults to `nexus-widgets` and may be set through `onramp.clientSource`.

Serve the host app at `/onramp/complete` on the same origin. The payment provider opens in a new tab, and the original widget polls the session. Returning visitors can reopen Deposit with Cash using the same wallet, destination and browser to resume. Keep production origins on HTTPS. Middleware accepts HTTP loopback for local development.

The widget checks gas before creating the checkout. A contract can reject gas estimation until the wallet owns the onramped asset or has approved the spender. For these destinations supply a measured `destination.gasLimit` in gas units. Obtain it from the integration’s contract simulation. The widget checks balances and estimates the actual transaction again after funding.

Settlement is reported by the middleware. The user explicitly confirms the subsequent wallet deposit. Native deposits reserve the estimated network fee from the funded amount. ERC-20 contract deposits request approval when the current allowance is insufficient. A failed wallet deposit leaves the purchased assets at the funded wallet until the user completes a new confirmed transaction.

The browser stores the payment reference, the original checkout request for idempotent retries, and broadcast transaction hashes for recovery. It stores no provider login tokens, signatures or checkout URLs. The middleware exposes the public options, routes, quote and sessions endpoints even though their response declarations are absent from the supplied intent OpenAPI file.
