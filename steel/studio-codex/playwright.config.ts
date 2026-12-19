import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: '.',
  testMatch: 'catalog.spec.ts',
  workers: 1, outputDir: './test-results',
  use: { baseURL: 'http://127.0.0.1:5195', locale: 'he-IL' },
  webServer: {
    command: 'node ../node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5195 --strictPort',
    url: 'http://127.0.0.1:5195'
  }
})
