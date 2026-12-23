import { defineConfig } from 'vite';
export default defineConfig({ base: './', server: { port: 5199, strictPort: true, watch: { ignored: ['**/*.mp4'] } }, preview: { port: 5199 }, build: { target: 'esnext', chunkSizeWarningLimit: 2000 } });
