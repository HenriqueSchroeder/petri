import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  test: { testTimeout: 300_000, fileParallelism: false, include: ['tests/**/*.test.ts'] },
});
