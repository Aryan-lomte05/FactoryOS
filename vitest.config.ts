import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const here = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  test: {
    include: ['packages/**/*.test.ts', 'packages/**/*.spec.ts', 'apps/web/src/**/*.test.ts'],
    environment: 'node',
  },
  resolve: {
    alias: {
      '@factoryos/engine': here('./packages/engine/src/index.ts'),
      '@factoryos/proof': here('./packages/proof/src/index.ts'),
      '@factoryos/rag': here('./packages/rag/src/index.ts'),
      '@factoryos/foreman': here('./packages/foreman/src/index.ts'),
    },
  },
});
