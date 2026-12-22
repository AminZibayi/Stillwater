/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Zero circular dependencies across the entire codebase.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'core-is-pure',
      severity: 'error',
      comment: 'src/core/ may not import upper layers or runtime engines.',
      from: { path: '^src/core/' },
      to: {
        path: [
          '^src/(content|sim|render|audio|ui|platform|app)/',
          '^node_modules/(pixi\\.js|pixi-filters|tone|gsap|@dimforge/rapier2d-compat)',
        ],
      },
    },
    {
      name: 'content-no-runtime-engines',
      severity: 'error',
      comment: 'src/content/ may not depend on sim, render, audio, ui, app, or runtime engines.',
      from: { path: '^src/content/' },
      to: {
        path: [
          '^src/(sim|render|audio|ui|app)/',
          '^node_modules/(pixi\\.js|pixi-filters|tone|gsap|@dimforge/rapier2d-compat)',
        ],
      },
    },
    {
      name: 'sim-is-headless',
      severity: 'error',
      comment: 'src/sim/ must remain 100% Pixi-free, Tone-free, GSAP-free, and UI-free.',
      from: { path: '^src/sim/', pathNot: '\\.test\\.ts$' },
      to: {
        path: [
          '^src/(render|audio|ui|platform|app)/',
          '^node_modules/(pixi\\.js|pixi-filters|tone|gsap)',
        ],
      },
    },
    {
      name: 'render-isolated-from-audio-ui-app',
      severity: 'error',
      from: { path: '^src/render/' },
      to: { path: '^src/(audio|ui|app)/' },
    },
    {
      name: 'render-no-physics-engine',
      severity: 'error',
      comment: 'src/render/ may not import the Rapier physics engine; sim owns static colliders.',
      from: { path: '^src/render/' },
      to: { path: '@dimforge/rapier2d-compat' },
    },
    {
      name: 'audio-isolated-from-render-ui-app',
      severity: 'error',
      from: { path: '^src/audio/' },
      to: { path: '^src/(render|ui|app)/' },
    },
    {
      name: 'platform-low-level',
      severity: 'error',
      comment: 'src/platform/ may not import render, audio, ui, app, or runtime engines.',
      from: { path: '^src/platform/' },
      to: {
        path: [
          '^src/(render|audio|ui|app)/',
          '^node_modules/(pixi\\.js|pixi-filters|tone|gsap|@dimforge/rapier2d-compat)',
        ],
      },
    },
    {
      name: 'ui-isolated-from-render-audio-sim',
      severity: 'error',
      from: { path: '^src/ui/' },
      to: { path: ['^src/(render|audio|sim|app)/', '^src/(world|main|vfx|audio)\\.ts$'] },
    },
    {
      name: 'no-root-modules',
      severity: 'error',
      comment: 'Keep src/ root empty apart from approved entrypoints.',
      from: { path: '^src/' },
      to: {
        path: '^src/[^/]+\\.(ts|tsx)$',
        pathNot: '^src/(main\\.ts|vite-env\\.d\\.ts|alea\\.d\\.ts)$',
      },
    },
  ],
  options: {
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    exclude: { path: '^(generated|dist)/' },
    doNotFollow: { path: 'node_modules' },
  },
};
