import { readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import eslint from "vite-plugin-eslint";

// The Monaco version loaded from the CDN (see CodeWidget.tsx) is the one installed from package.json.
// monaco-editor's "exports" map does not expose its package.json, so read the file directly.
const monacoVersion: string = JSON.parse(
  readFileSync(new URL("./node_modules/monaco-editor/package.json", import.meta.url), "utf-8")
).version;

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), eslint()],
  define: {
    __MONACO_VERSION__: JSON.stringify(monacoVersion),
  },
  server: {
    port: 3000,
  },
  build: {
    target: "esnext",
  },
  test: {
    globals: true,
    environment: "jsdom",
    coverage: {
      provider: "v8", // or "istanbul"
    },
    setupFiles: ["./__tests__/setup.ts"],
  },
});
