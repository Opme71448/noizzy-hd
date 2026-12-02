import { defineConfig } from 'vite';

export default defineConfig({
  base: '/noizzy-hd/',
  optimizeDeps: { exclude: ['webgpu-video-upscaler'] },
  build: { outDir: 'dist', emptyOutDir: true }
});
