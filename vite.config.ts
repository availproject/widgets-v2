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
              // Share the lazy catalogue controls between wallet and cash selectors.
              name: "deposit-catalog",
              test: /[\\/](AssetSelector|ChainSelector|SelectorSheet|funding-metadata|funding-ui)/,
              minShareCount: 2,
            },
          ],
        },
      },
      external: (id) => /^(react|react-dom|loglevel|decimal\.js)(\/|$)/.test(id),
    },
  },
});
