import { defineConfig } from 'vite';

export default defineConfig({
  // Relative Pfade: derselbe Build laeuft auf der Website und im Erweiterungspaket.
  base: './',
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
  },
});
