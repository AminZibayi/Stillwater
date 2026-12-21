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
        lines: 41.67,
        functions: 69.36,
        branches: 78.75,
        statements: 41.67,
        'src/core/**': { lines: 59.69, functions: 90.59, branches: 88.2, statements: 59.69 },
        'src/content/**': { lines: 94.76, functions: 90.55, branches: 94.21, statements: 94.76 },
        'src/sim/**': { lines: 87.36, functions: 78, branches: 81.63, statements: 87.36 },
        'src/platform/**': { lines: 93.83, functions: 95.1, branches: 89.06, statements: 93.83 },
        'src/app/**': { lines: 7.02, functions: 61.64, branches: 69.59, statements: 7.02 },
        'src/render/**': { lines: 37.68, functions: 54.38, branches: 66.97, statements: 37.68 },
        'src/ui/**': { lines: 20.34, functions: 71.17, branches: 78.57, statements: 20.34 },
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
