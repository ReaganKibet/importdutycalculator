import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // KRA's list is one ~750 kB chunk (100 kB gzipped), loaded on demand.
  build: { chunkSizeWarningLimit: 800 },
  test: { environment: "node" },
} as Parameters<typeof defineConfig>[0]);
