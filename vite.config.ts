import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const host = process.env.TAURI_ENV_HOST || process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: './',
  clearScreen: false,
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  resolve: {
    alias: {
      '@studio': path.resolve(ROOT_DIR, './src'),
      '@': path.resolve(ROOT_DIR, './src/workspaces/novel')
    }
  },
  server: {
    port: 5173,
    strictPort: true,
    host: host || false,
    watch: {
      ignored: ['**/src-tauri/**', '**/crates/**', '**/target/**']
    }
  },
  build: {
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (
            id.includes('/node_modules/react/') ||
            id.includes('/node_modules/react-dom/') ||
            id.includes('/node_modules/scheduler/') ||
            id.includes('/node_modules/zustand/')
          ) {
            return 'vendor-react';
          }
          if (
            id.includes('/node_modules/@xyflow/') ||
            id.includes('/node_modules/@dagrejs/') ||
            id.includes('/node_modules/d3-')
          ) {
            return 'vendor-graph';
          }
          if (
            id.includes('/node_modules/prosemirror-') ||
            id.includes('/node_modules/@tiptap/')
          ) {
            return 'vendor-editor';
          }
          if (id.includes('/node_modules/lucide-react/')) {
            return 'vendor-icons';
          }
        }
      }
    }
  }
});
