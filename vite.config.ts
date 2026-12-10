import fixture from "./mock/service.mjs";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig(({ mode }) => ({
  plugins: [
    ...(loadEnv(mode, process.cwd()).VITE_API_MODE === "real"
      ? []
      : [fixture()]),
    react(),
    tailwind(),
    VitePWA({
      manifest: {
        name: "نظام إدارة توزيع الغاز",
        short_name: "توزيع الغاز",
        lang: "ar",
        dir: "rtl",
        display: "standalone",
        start_url: "/",
        scope: "/",
        theme_color: "#0f766e",
        background_color: "#f8fafc",
        icons: [192, 512].map((n) => ({
          src: "/icon" + n + ".png",
          sizes: n + "x" + n,
          type: "image/png",
          purpose: "any maskable",
        })),
      },
      workbox: {
        importScripts: ["/sync-wake.js"],
        globIgnores: ["**/excel.worker-*.js"],
        globPatterns: ["**/*.{js,css,html,woff2,png}"],
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
}));
