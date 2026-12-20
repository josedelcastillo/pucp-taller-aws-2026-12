import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // Variables de entorno solo para los tests: no se conecta a AWS.
    env: {
      TABLE_NAME: 'questions-test',
      ADMIN_KEY: 'clave-de-prueba',
      AWS_REGION: 'us-east-1',
      POWERTOOLS_TRACE_ENABLED: 'false', // sin X-Ray fuera de Lambda
      POWERTOOLS_LOG_LEVEL: 'SILENT', // tests sin ruido en la consola
    },
  },
});
