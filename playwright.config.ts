import { defineConfig, devices } from '@playwright/test';

const isVisualRun =
  process.env.PW_VISUAL === '1' ||
  process.argv.some((arg) => arg.replace(/\\/g, '/').endsWith('visual.spec.ts'));

export default defineConfig({
  testDir: './e2e',
  testIgnore: isVisualRun ? [] : ['**/visual.spec.ts'],
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 180_000,
  expect: {
    timeout: 15_000,
  },
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4173/stillwater/',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    viewport: { width: 1280, height: 720 },
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          args: [
            '--no-sandbox',
            '--use-gl=angle',
            '--use-angle=swiftshader',
            '--enable-unsafe-swiftshader',
            '--ignore-gpu-blocklist',
            '--autoplay-policy=no-user-gesture-required',
          ],
        },
      },
    },
  ],
  webServer: [
    {
      command: 'pnpm serve:dist',
      url: 'http://127.0.0.1:4173/stillwater/',
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      // Dev-only specs (developer control panel) run against the Vite dev server,
      // which activates the dynamically imported dev bundle via import.meta.env.DEV.
      command: 'pnpm exec vite --port 5173 --strictPort',
      url: 'http://127.0.0.1:5173/',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
