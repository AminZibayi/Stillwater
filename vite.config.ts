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
      exclude: ['**/*.test.ts', '**/*.d.ts', '**/fixtures/**', 'src/main.ts'],
      reporter: ['text', 'html', 'json-summary'],
      thresholds: {
        lines: 41.66,
        functions: 69.15,
        branches: 78.75,
        statements: 41.66,
        'src/core/**': { lines: 55.55, functions: 92, branches: 92, statements: 55.55 },
        'src/content/**': { lines: 97.08, functions: 93.2, branches: 94.81, statements: 97.08 },
        'src/sim/**': { lines: 83.7, functions: 79.56, branches: 83.49, statements: 83.7 },
        'src/platform/**': { lines: 95.82, functions: 97.1, branches: 91.05, statements: 95.82 },
        'src/app/**': { lines: 14.37, functions: 72.47, branches: 80.41, statements: 14.37 },
        'src/render/**': { lines: 32.28, functions: 56.2, branches: 74.02, statements: 32.28 },
        'src/audio/**': { lines: 86.43, functions: 95.72, branches: 69.79, statements: 86.43 },
        'src/ui/**': { lines: 15.28, functions: 71.42, branches: 79.81, statements: 15.28 },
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
