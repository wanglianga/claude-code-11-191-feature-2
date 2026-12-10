import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// 相对基址：构建产物可托管在任意静态目录 / 子路径；验收与 Docker 均以 dist 为根。
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: "dist",
    sourcemap: false,
    target: "es2020",
    assetsInlineLimit: 0,
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
  },
});
