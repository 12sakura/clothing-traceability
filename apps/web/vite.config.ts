import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import * as path from 'path';

// Docker 开发时转发到 api 容器；本机直接启动时仍访问本机 3000 端口
const apiProxyTarget = process.env.API_PROXY_TARGET || 'http://localhost:3000';
const usePolling = process.env.CHOKIDAR_USEPOLLING === 'true';

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@trace/shared': path.resolve(__dirname, '../../packages/shared/src/index.ts'),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    watch: usePolling
      ? {
          usePolling: true,
          interval: Number(process.env.CHOKIDAR_INTERVAL) || 500,
          ignored: ['**/node_modules/**', '**/.git/**'],
        }
      : undefined,
    hmr: {
      host: process.env.VITE_HMR_HOST || 'localhost',
      clientPort: Number(process.env.VITE_HMR_CLIENT_PORT) || 5173,
    },
    proxy: {
      '/api': {
        target: apiProxyTarget,
        changeOrigin: true,
      },
      '/uploads': {
        target: apiProxyTarget,
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          vue: ['vue', 'vue-router', 'pinia'],
          qr: ['qrcode', 'jsqr'],
        },
      },
    },
  },
});
