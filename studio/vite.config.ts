import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const studioRoot = fileURLToPath(new URL(".", import.meta.url));
const repoRoot = fileURLToPath(new URL("..", import.meta.url));

/**
 * Vite config for the real-time Studio Web UI (dark multi-track editor).
 *   npm run studio        → dev server (http://127.0.0.1:5173)
 *   npm run build:studio  → production bundle in studio-dist/
 */
export default defineConfig({
  root: studioRoot,
  plugins: [react()],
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
