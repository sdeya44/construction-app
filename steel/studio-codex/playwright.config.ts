import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: '.',
  testMatch: 'catalog.spec.ts',
  workers: 1, outputDir: './test-results',
  use: { baseURL: 'http://127.0.0.1:5198', locale: 'he-IL', launchOptions: { args: ['--enable-unsafe-swiftshader'] } },
  globalSetup: './testServer.ts'
})
