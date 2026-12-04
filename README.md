# Avail Nexus Widgets

React components for EVM deposits through the Nexus Intent API. The host application supplies React and React DOM.

```sh
pnpm install --frozen-lockfile
pnpm verify:release
```

Import the ESM package with `import { NexusWidget } from "@avail-project/widgets"`.

## Release

Configure an npm trusted publisher for `@avail-project/widgets` using the GitHub repository `availproject/widgets-v2` and the workflow filename `release.yml`. A published GitHub Release tagged `v<package version>` runs verification and publishes with OIDC provenance. The release operator must have permission to configure the existing npm package.
