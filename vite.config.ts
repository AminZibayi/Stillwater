import { fileURLToPath } from 'node:url';
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import { defineConfig } from 'vite';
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
