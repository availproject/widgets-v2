import { defineConfig } from "vite";

const depositStyles =
  /[\\/](?:flows[\\/](?:exact-|cash[\\/]|review)|ui[\\/](?:result|progress|selector|deposit|history|balance-freshness|artwork))\S*\.css\?inline$/;
const depositControls =
  /[\\/](AssetSelector|ChainSelector|DepositAmountInput|SelectorSheet|local-history|receipt-url)\.[jt]sx?$/;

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
              // The lazy deposit screens share these controls and styles.
              name: "deposit-shared",
              test: (id) => depositStyles.test(id) || depositControls.test(id),
            },
          ],
        },
      },
      external: (id) => /^(react|react-dom|loglevel|decimal\.js)(\/|$)/.test(id),
    },
  },
});
