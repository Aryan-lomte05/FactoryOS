import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const here = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [react()],
  // The demo runs offline from a laptop in a cabin, so everything is bundled.
  base: './',
  resolve: {
    alias: {
      '@factoryos/engine': here('../../packages/engine/src/index.ts'),
      '@factoryos/proof': here('../../packages/proof/src/index.ts'),
      '@factoryos/rag': here('../../packages/rag/src/index.ts'),
      '@factoryos/foreman': here('../../packages/foreman/src/index.ts'),
      '@': here('./src'),
    },
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          motion: ['gsap', 'lenis'],
          // The syllabus corpus is static and large relative to the app code.
          // Splitting it keeps it cached across deploys that only touch code.
          corpus: ['@factoryos/rag'],
        },
      },
    },
  },
});
