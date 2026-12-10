import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv, type PreviewServer, type ViteDevServer } from "vite";

function servePaymentReturn(server: ViteDevServer | PreviewServer) {
  server.middlewares.use((request, _response, next) => {
    const path = request.url?.split("?")[0];
    if (path === "/onramp/complete" || path === "/onramp/complete/") {
      request.url = "/onramp/complete/index.html";
    }
    next();
  });
}

export default defineConfig(({ mode }) => {
  const projectIdKey = "VITE_REOWN_PROJECT_ID";
  const demoEnv = loadEnv(mode, fileURLToPath(new URL(".", import.meta.url)), projectIdKey);
  const rootEnv = loadEnv(mode, fileURLToPath(new URL("..", import.meta.url)), projectIdKey);
  return {
    define: {
      "import.meta.env.VITE_REOWN_PROJECT_ID": JSON.stringify(
        demoEnv[projectIdKey] ?? rootEnv[projectIdKey] ?? "",
      ),
    },
    plugins: [
      {
        name: "cash-payment-return",
        configureServer: servePaymentReturn,
        configurePreviewServer: servePaymentReturn,
      },
    ],
  };
});
