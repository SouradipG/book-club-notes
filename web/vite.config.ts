import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Same origin in dev: the browser only ever talks to Vite, which forwards
    // API and video requests to the Express server. No CORS needed.
    proxy: {
      "/api": "http://localhost:3000",
      "/videos": "http://localhost:3000",
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
  },
});
