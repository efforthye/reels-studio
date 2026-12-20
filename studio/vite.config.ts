import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { reelsStudioApiPlugin } from "./apiPlugin.ts";

const studioRoot = fileURLToPath(new URL(".", import.meta.url));
const repoRoot = fileURLToPath(new URL("..", import.meta.url));

/**
 * Vite config for the real-time Studio Web UI (dark multi-track editor).
 *   npm run studio        → dev server + AI API (http://127.0.0.1:5173)
 *   npm run build:studio  → production bundle in studio-dist/
 *
 * v3 adds the local generation API plugin:
 *   GET  /api/providers → which API keys are configured (booleans only)
 *   POST /api/generate-script → one-line topic → ReelScript JSON
 */
export default defineConfig({
  root: studioRoot,
  plugins: [react(), reelsStudioApiPlugin()],
  // Only VITE_* vars may reach the client bundle; server API keys stay in process.env.
  envPrefix: "VITE_",
  server: {
    host: "127.0.0.1",
    port: 5173,
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
  },
  build: {
    outDir: `${repoRoot}studio-dist`,
    emptyOutDir: true,
    sourcemap: false,
  },
});
