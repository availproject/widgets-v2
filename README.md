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
