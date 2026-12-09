import { configDefaults, defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './'),
    },
  },
  test: {
    environment: 'node',
    // email-backend has its own node:test suite (run with `npm test` inside it).
    exclude: [...configDefaults.exclude, 'email-backend/**'],
  },
});
