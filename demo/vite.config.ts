import { defineConfig, type PreviewServer, type ViteDevServer } from "vite";

function servePaymentReturn(server: ViteDevServer | PreviewServer) {
  server.middlewares.use((request, _response, next) => {
    const path = request.url?.split("?")[0];
    if (path === "/onramp/complete" || path === "/onramp/complete/") {
      request.url = "/onramp/complete/index.html";
    }
    next();
  });
}

export default defineConfig({
  plugins: [
    {
      name: "cash-payment-return",
      configureServer: servePaymentReturn,
      configurePreviewServer: servePaymentReturn,
    },
  ],
});
