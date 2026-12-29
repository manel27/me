import { defineConfig } from '@playwright/test'

// Tests the built sample site: run "npm run build:sample" first.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 4,
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: 'http://localhost:4392/me/' },
  webServer: {
    command: 'npx astro preview --outDir dist-sample --port 4392',
    env: { ME_DATA: 'sample-data' },
    url: 'http://localhost:4392/me/',
    reuseExistingServer: false,
  },
})
