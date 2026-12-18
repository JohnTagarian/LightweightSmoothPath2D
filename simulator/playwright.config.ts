import {defineConfig} from '@playwright/test'

const baseURL = 'http://127.0.0.1:4173/LightweightSmoothPath2D/'
export default defineConfig({
  testDir: './tests',
  workers: 1,
  timeout: 120000,
  use: {baseURL},
  projects: ['chromium', 'firefox'].map(browserName => ({
    name: browserName, use: {browserName: browserName as 'chromium' | 'firefox'},
  })),
  webServer: {command: 'npx vite preview --host 127.0.0.1 --strictPort', url:baseURL},
})
