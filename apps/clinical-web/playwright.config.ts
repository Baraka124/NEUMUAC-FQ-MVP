import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './e2e',
  testIgnore: ['therapy-browser-contract.spec.ts','one-genotype-answer-contract.spec.ts','audit-workspace-contract.spec.ts','conflict-review-contract.spec.ts','original-batch-session-contract.spec.ts','geographic-provenance-contract.spec.ts','research-engines-contract.spec.ts','access-request-contract.spec.ts','curation-workspace-contract.spec.ts','variant-curation-access.spec.ts','account-profile.spec.ts','search-activity-profile.spec.ts'],
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://127.0.0.1:4173', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'chromium-desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 900 } } },
    { name: 'chromium-tablet', use: { ...devices['Desktop Chrome'], viewport: { width: 768, height: 1024 } } },
    { name: 'chromium-mobile', use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } }
  ],
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000
  }
});
