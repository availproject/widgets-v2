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
          groups: [{ name: "widget-runtime", tags: ["$initial"], minShareCount: 4 }],
        },
      },
      external: (id) => /^(react|react-dom|loglevel|decimal\.js)(\/|$)/.test(id),
    },
  },
});
