import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // `server-only` lança fora do ambiente react-server (é o mecanismo que
      // barra import server→client no build). Nos testes (jsdom, sem essa
      // condição) aliasamos para um no-op; a proteção real segue no build.
      'server-only': fileURLToPath(new URL('./vitest.server-only.stub.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    exclude: ['node_modules', '.next', 'e2e'],
    css: false,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.{test,spec}.{ts,tsx}',
        'src/**/*.d.ts',
        // Phase 1 scaffold UI / boundaries — substituídos em Phase 3 quando
        // tiver código real. Testar UI estática sem lógica não agrega valor;
        // re-incluir conforme cada arquivo ganhar comportamento testável.
        'src/app/layout.tsx',
        'src/app/loading.tsx',
        'src/app/not-found.tsx',
        'src/app/error.tsx',
        'src/app/global-error.tsx',
        'src/app/robots.ts',
        // proxy.ts agora coberto (Wave 11.1 review fix — proxy.test.ts).
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 75,
        statements: 80,
      },
    },
  },
})
