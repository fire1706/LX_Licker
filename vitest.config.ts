import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // Fixed timezone so day/season boundaries in fixtures are deterministic.
    setupFiles: ['./src/test/setup.ts'],
  },
});
