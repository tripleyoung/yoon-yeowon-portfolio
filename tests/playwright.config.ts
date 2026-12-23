import { defineConfig } from '@playwright/test';

// PORTFOLIO_GPU=1 gives the test browser the real graphics chip. Without it the desk stays the still picture, and only that is tested.
const chip = process.env.PORTFOLIO_GPU ? ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'] : [];

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  outputDir: '/tmp/portfolio-site-playwright-results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 3,
  reporter: 'list',
  use: {
    baseURL: process.env.PORTFOLIO_BASE_URL ?? 'http://127.0.0.1:18780',
    browserName: 'chromium',
    launchOptions: { args: chip, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined },
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 1000 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
    { name: 'small-mobile', use: { viewport: { width: 320, height: 740 }, isMobile: true, hasTouch: true } },
  ],
});
