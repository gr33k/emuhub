import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

function getVendorChunkName(id: string): string | undefined {
  if (!id.includes("node_modules")) return undefined;
  if (id.includes("/react-dom/") || id.includes("/react/") || id.includes("/scheduler/")) return "react-vendor";
  if (id.includes("/react-router/") || id.includes("/react-router-dom/")) return "router-vendor";
  if (id.includes("/@radix-ui/")) return "radix-vendor";
  if (id.includes("/lucide-react/")) return "icons-vendor";
  if (id.includes("/@tanstack/react-query/")) return "query-vendor";
  if (id.includes("/class-variance-authority/") || id.includes("/clsx/") || id.includes("/tailwind-merge/")) return "ui-utils-vendor";
  if (id.includes("/date-fns/")) return "date-vendor";
  if (id.includes("/zod/") || id.includes("/react-hook-form/") || id.includes("/@hookform/")) return "forms-vendor";
  return undefined;
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const devProxyTarget = env.VITE_DEV_PROXY_TARGET || "";

  return {
    server: {
      host: "::",
      port: 8080,
      hmr: {
        overlay: false,
      },
      proxy: devProxyTarget
        ? {
            "/api": { target: devProxyTarget, changeOrigin: true, secure: false },
            "/data": { target: devProxyTarget, changeOrigin: true, secure: false },
            "/user": { target: devProxyTarget, changeOrigin: true, secure: false },
            "/default-theme": { target: devProxyTarget, changeOrigin: true, secure: false },
            "/emulatorjs": { target: devProxyTarget, changeOrigin: true, secure: false },
          }
        : undefined,
    },
    plugins: [react()],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            return getVendorChunkName(id);
          },
          entryFileNames: "assets/[name]-[hash].js",
          chunkFileNames: "assets/[name]-[hash].js",
          assetFileNames(assetInfo) {
            const originalName = assetInfo.names?.[0] || assetInfo.name || "asset";
            const ext = path.extname(originalName);
            const base = path.basename(originalName, ext);
            if (ext === ".css") return "assets/[name]-[hash].css";
            return `assets/${base}-[hash][extname]`;
          },
        },
      },
    },
  };
});
