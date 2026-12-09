import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: {
    target: "es2022",
    lib: { entry: "src/index.ts", formats: ["es"], fileName: "index" },
    rolldownOptions: {
      output: {
        minify: { codegen: true },
        // Combine startup modules reused across screens while keeping the screens themselves lazy.
        codeSplitting: {
          groups: [
            { name: "widget-runtime", tags: ["$initial"], minShareCount: 3 },
            {
              // Share lazy deposit controls and history helpers across the funding flows.
              name: "deposit-catalog",
              test: /[\\/](AssetSelector|ChainSelector|DepositAmountInput|SelectorSheet|funding-metadata|local-history)/,
              minShareCount: 2,
            },
            {
              // Compress related screen styles together without loading other flow code.
              name: "deposit-flow-styles",
              test: /[\\/](?:flows[\\/](?:exact-|cash[\\/]|review)|ui[\\/](?:result|progress|selector|deposit))\S*\.css\?inline$/,
            },
          ],
        },
      },
      external: (id) => /^(react|react-dom|loglevel|decimal\.js)(\/|$)/.test(id),
    },
  },
});
