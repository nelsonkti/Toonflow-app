import { globSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { basename } from "node:path";
import { defineConfig, loadEnv } from "vite";
import vue from "@vitejs/plugin-vue";
import components from "unplugin-vue-components/vite";
import { ElementPlusResolver } from "unplugin-vue-components/resolvers";
import desktopConfig from "../../electrobun.config.ts";
import postcssConfig from "../../postcss.config.ts";
import { i18nPlugin } from "../../packages/i18n/src/vite.ts";

const workspaceRoot = fileURLToPath(new URL("../..", import.meta.url));

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, workspaceRoot, "");
  const serverOrigin = "http://127.0.0.1:" + (env.TOONFLOW_SERVER_PORT || "3000");
  const nexApiOrigin = env.NEX_API_SERVER_ORIGIN || "http://127.0.0.1:3008";

  return ({
  css: { postcss: postcssConfig },
  define: {
    "import.meta.env.appVersion": JSON.stringify(desktopConfig.app.version),
  },
  optimizeDeps: {
    entries: ["index.html", "src/pages/workspace/index.vue"],
    include: ["lodash-es", "element-plus/es", ...globSync("*/style/css.mjs", {
      cwd: fileURLToPath(new URL("./es/components/", import.meta.resolve("element-plus/package.json"))),
    }).map(file => `element-plus/es/components/${file.replaceAll("\\", "/").slice(0, -4)}`)],
  },
  server: {
    proxy: {
      "/mcp": { target: serverOrigin, changeOrigin: false },
      "/a2a": { target: serverOrigin, changeOrigin: false },
      "/api": {
        target: serverOrigin,
        changeOrigin: false,
        configure(proxy) {
          proxy.on("proxyReq", (request, incoming) => {
            request.setHeader("x-toonflow-local-client", ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(incoming.socket.remoteAddress ?? "") ? "1" : "0");
          });
        },
      },
      "/nex-api": {
        target: nexApiOrigin,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/nex-api/, ""),
      },
    },
  },
  resolve: {
    alias: [
      { find: "@", replacement: fileURLToPath(new URL("./src", import.meta.url)) },
      { find: "@toonflow/assets", replacement: fileURLToPath(new URL("../../packages/assets", import.meta.url)) },
      { find: /^shiki$/, replacement: fileURLToPath(new URL("./src/lib/shiki.ts", import.meta.url)) },
    ],
  },
  build: {
    outDir: "../../build/web",
    emptyOutDir: true,
  },
  plugins: [
    {
      name: "externalDependencySourcemaps",
      apply: "serve",
      enforce: "post",
      transform(code, id) {
        if (this.environment.mode !== "dev" || this.environment.config.consumer !== "client"
          || !this.environment.depsOptimizer?.isOptimizedDepFile(id)) return;
        // ACT: Vite 8 鐨勫ぇ鍨嬪唴鑱旀槧灏勪細鍗℃ Edge DevTools锛涘鐢ㄧ幇鏈?.map 璺敱锛屼笂娓镐慨澶嶅悗绉婚櫎銆?
        return { code: `${code}\n//# sourceMappingURL=${basename(id.split("?")[0])}.map`, map: { mappings: "" } };
      },
    },
    i18nPlugin(),
    vue(),
    components({
      globsExclude: ["src/components/settings/panels/**/*Dialog.vue"],
      // ACT: 澹版槑鐢卞紑鍙戞湇鍔＄敓鎴愶紝閬垮厤 dev 涓?build 骞惰鎶㈠啓鍚屼竴婧愮爜鏂囦欢銆?
      dts: command === "serve" ? "src/types/components.d.ts" : false,
      resolvers: [
        ElementPlusResolver(),
        (name) => {
          if (name.startsWith("Icon")) return { name, from: "@tabler/icons-vue" };
        },
      ],
    }),
  ],
  });
});
