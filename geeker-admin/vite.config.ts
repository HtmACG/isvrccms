import dayjs from "dayjs";
import { resolve } from "node:path";
import { defineConfig, loadEnv, type ProxyOptions } from "vite";
import vue from "@vitejs/plugin-vue";
import jsx from "@vitejs/plugin-vue-jsx";
import setupExtend from "unplugin-vue-setup-extend-plus/vite";
import { createSvgIconsPlugin } from "vite-plugin-svg-icons";
import pkg from "./package.json";

export default defineConfig(({ mode }) => {
  const root = process.cwd();
  const env = loadEnv(mode, root);
  const base = env.VITE_PUBLIC_PATH || (mode === "production" ? "/admin/" : "/");
  const title = env.VITE_GLOB_APP_TITLE || "IsvrcCMS 管理后台";
  const proxy: Record<string, ProxyOptions> = {};
  for (const [prefix, target] of JSON.parse(env.VITE_PROXY || '[["/api","http://127.0.0.1:4300/api"]]')) {
    const url = new URL(target);
    if (prefix !== "/api" || !["http:", "https:"].includes(url.protocol)) throw new Error("Invalid API proxy");
    proxy[prefix] = { target: url.origin, changeOrigin: false };
  }
  const { dependencies, devDependencies, name, version } = pkg;
  return {
    base,
    resolve: { alias: { "@": resolve(root, "src"), "vue-i18n": "vue-i18n/dist/vue-i18n.cjs.js" } },
    define: {
      __APP_INFO__: JSON.stringify({ pkg: { dependencies, devDependencies, name, version }, lastBuildTime: dayjs().format("YYYY-MM-DD HH:mm:ss") }),
      "import.meta.env.VITE_GLOB_APP_TITLE": JSON.stringify(title),
      "import.meta.env.VITE_PUBLIC_PATH": JSON.stringify(base),
      "import.meta.env.VITE_ROUTER_MODE": JSON.stringify(env.VITE_ROUTER_MODE || "hash"),
      "import.meta.env.VITE_API_URL": JSON.stringify(env.VITE_API_URL || "/api")
    },
    css: { preprocessorOptions: { scss: { additionalData: '@use "@/styles/var";' } } },
    server: { host: "127.0.0.1", port: Number(env.VITE_PORT || 4301), proxy, open: env.VITE_OPEN === "true" },
    plugins: [
      vue(), jsx(), setupExtend({}),
      createSvgIconsPlugin({ iconDirs: [resolve(root, "src/assets/icons")], symbolId: "icon-[name]" }),
      { name: "cms-title", transformIndexHtml: html => html.replace("<%- title %>", () => title.replace(/[<>&]/g, "")) }
    ],
    build: {
      reportCompressedSize: false, chunkSizeWarningLimit: 2000,
      rollupOptions: { output: {
        chunkFileNames: "assets/js/[name]-[hash].js", entryFileNames: "assets/js/[name]-[hash].js",
        assetFileNames: "assets/[ext]/[name]-[hash].[ext]"
      } }
    }
  };
});
