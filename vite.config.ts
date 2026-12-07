import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: {
    target: "es2022",
    lib: { entry: "src/index.ts", formats: ["es"], fileName: "index" },
    rolldownOptions: {
      output: { minify: { codegen: true } },
      external: (id) => /^(react|react-dom|loglevel)(\/|$)/.test(id),
    },
  },
});
