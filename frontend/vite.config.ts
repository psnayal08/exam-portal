import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Proxy API + media to the Django dev server so the SPA can use same-origin paths.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:8000",
      "/media": "http://127.0.0.1:8000",
    },
  },
});
