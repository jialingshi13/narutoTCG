import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// `BASE_PATH` lets the same build be published under a sub-path (e.g. GitHub Pages)
// without touching source: BASE_PATH=/narutoTCG/ npm run build:web
const base = process.env.BASE_PATH ?? "/";

export default defineConfig({
  plugins: [react()],
  base,
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: true,
    watch: {
      ignored: ["**/src-tauri/**", "**/public/audio/**"]
    }
  },
  build: {
    outDir: "dist",
    target: "es2022"
  }
});
