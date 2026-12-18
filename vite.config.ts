import { defineConfig } from 'vite';

// Vite 配置：Tauri 开发时前端固定跑在 1420 端口，打包产物输出到 dist/
export default defineConfig({
  // 不清屏，保留 Tauri / Cargo 的终端日志
  clearScreen: false,
  // 把 packages/ 当静态目录：
  // 开发时可直接 fetch('/index.json')、fetch('/folk.cn.zaowang/manifest.json')
  // 打包时整个目录会被拷贝进 dist/，生产环境路径完全一致
  publicDir: 'packages',
  server: {
    // 与 src-tauri/tauri.conf.json 里的 devUrl 保持一致
    port: 1420,
    // 端口被占用时直接报错，避免 Tauri 连到别的服务
    strictPort: true,
    watch: {
      // 忽略 Rust 侧文件，避免 cargo 编译触发前端热更新
      ignored: ['**/src-tauri/**'],
    },
  },
  build: {
    // WebView2 基于 Chromium，直接用现代语法
    target: 'chrome110',
    // 打包输出目录（tauri.conf.json 的 frontendDist 指向这里）
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
  },
});
