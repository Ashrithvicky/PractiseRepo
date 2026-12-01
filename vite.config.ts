import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('./index.html', import.meta.url));

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  build: {
    outDir: mode === 'mobile' ? 'dist-mobile' : 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: mode === 'mobile' ? app : {
        app,
        owner: fileURLToPath(new URL('./owner.html', import.meta.url)),
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:5000',
        changeOrigin: true,
      },
    },
  },
}));
