import { fileURLToPath } from 'node:url';
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import { defineConfig } from 'vitest/config';
import { siteUrlPlugin } from './vite-plugins/siteUrl';

export default defineConfig({
  base: './',
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@generated': fileURLToPath(new URL('./generated', import.meta.url)),
    },
  },
  plugins: [
    paraglideVitePlugin({
      project: './project.inlang',
      outdir: './generated/paraglide',
      emitTsDeclarations: true,
      strategy: ['localStorage', 'baseLocale'],
    }),
    siteUrlPlugin(),
  ],
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  test: {
    include: [
      'src/**/*.{test,spec}.{ts,tsx}',
      'scripts/**/*.test.mjs',
      'vite-plugins/**/*.test.ts',
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['**/*.test.ts', '**/*.d.ts', 'src/main.ts'],
      reporter: ['text', 'html', 'json-summary'],
      thresholds: {
        lines: 41.66,
        functions: 69.15,
        branches: 78.75,
        statements: 41.66,
        'src/core/**': { lines: 57.81, functions: 87.66, branches: 89.07, statements: 57.81 },
        'src/content/**': { lines: 95.08, functions: 91.2, branches: 92.83, statements: 95.08 },
        'src/sim/**': { lines: 87.22, functions: 77.17, branches: 81.44, statements: 87.22 },
        'src/platform/**': { lines: 93.83, functions: 95.1, branches: 89.06, statements: 93.83 },
        'src/app/**': { lines: 7.02, functions: 61.64, branches: 69.59, statements: 7.02 },
        'src/render/**': { lines: 34.95, functions: 54.69, branches: 66.68, statements: 34.95 },
        'src/ui/**': { lines: 13.29, functions: 69.43, branches: 77.81, statements: 13.29 },
      },
    },
  },
  build: {
    target: 'es2022',
    sourcemap: process.env.SOURCEMAP === '1',
    rollupOptions: {
      output: {
        manualChunks: {
          pixi: ['pixi.js', 'pixi-filters'],
          physics: ['@dimforge/rapier2d-compat'],
          audio: ['tone'],
        },
      },
    },
  },
});
