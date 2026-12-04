import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: {
    target: "es2022",
    lib: { entry: "src/index.ts", formats: ["es"], fileName: "index" },
    rollupOptions: { external: (id) => /^(react|react-dom|viem|loglevel)(\/|$)/.test(id) },
  },
});
