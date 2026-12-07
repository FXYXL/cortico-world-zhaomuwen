import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/** 使用操作系统真实规范盘符路径，彻底杜绝 Windows d:/D: 大小写差异导致 React 被重复打包两份。 */
const rootDir = realpathSync.native(fileURLToPath(new URL('.', import.meta.url)));

/**
 * Coopanion WebUI 面板构建配置。
 * 生产构建输出单文件 dist/webui.js（ESM）与 dist/webui.css，运行时零外部依赖；
 * 本地开发模式通过 /api 代理直连猫猫实例（127.0.0.1:17789）。
 */
export default defineConfig(({ command }) => ({
  plugins: [react()],
  root: command === 'serve' ? resolve(rootDir, 'src/webui/dev') : rootDir,
  resolve: {
    dedupe: ['react', 'react-dom', 'react/jsx-runtime'],
    alias: [
      { find: /^react\/jsx-runtime$/, replacement: resolve(rootDir, 'node_modules/react/jsx-runtime.js') },
      { find: /^react\/jsx-dev-runtime$/, replacement: resolve(rootDir, 'node_modules/react/jsx-dev-runtime.js') },
      { find: /^react-dom\/client$/, replacement: resolve(rootDir, 'node_modules/react-dom/client.js') },
      { find: /^react-dom$/, replacement: resolve(rootDir, 'node_modules/react-dom/index.js') },
      { find: /^react$/, replacement: resolve(rootDir, 'node_modules/react/index.js') },
    ],
  },
  define: command === 'build'
    ? {
        'process.env.NODE_ENV': JSON.stringify('production'),
      }
    : undefined,
  server: {
    port: 5179,
    strictPort: false,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:17789',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: resolve(rootDir, 'dist'),
    emptyOutDir: true,
    target: 'es2022',
    cssCodeSplit: false,
    sourcemap: false,
    minify: 'esbuild',
    lib: {
      entry: resolve(rootDir, 'src/webui/entry.ts'),
      formats: ['es'],
      fileName: () => 'webui.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
        assetFileNames: (assetInfo) => {
          const name = assetInfo.names?.[0] ?? assetInfo.name ?? '';
          if (name.endsWith('.css')) return 'webui.css';
          return 'assets/[name]-[hash][extname]';
        },
      },
    },
  },
}));
