import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    include: ['tests/**/*.test.ts'],
    // URL falsa solo para los tests (no se hace ninguna llamada real).
    env: { VITE_API_URL: 'https://api.test' },
  },
});
