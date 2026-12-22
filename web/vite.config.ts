import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwind from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const root = path.dirname(fileURLToPath(import.meta.url));
export default defineConfig({
  root,
  plugins: [react(), tailwind()],
  resolve: { alias: { '@': path.join(root, 'src'), '@core': path.join(root, '../core') } },
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1200 },
  // Her geliştirici kendi portunu WEB_PORT ile seçer.
  server: { host: '127.0.0.1', port: Number(process.env.WEB_PORT ?? 5173), strictPort: true, proxy: { '/api': { target: `http://127.0.0.1:${process.env.STUDIO_PORT ?? 4317}` } } },
});
