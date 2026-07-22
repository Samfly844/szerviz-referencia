import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.{ts,tsx}', 'tests/security/**/*.test.{ts,tsx}'],
    passWithNoTests: true,
    env: {
      DATABASE_URL: 'file:./test.db',
      STRIPE_WEBHOOK_SECRET: 'whsec_test',
      JWT_SECRET: 'test-secret-min-32-chars-padpadpad',
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
});
