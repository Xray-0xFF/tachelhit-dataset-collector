import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'
import { wav } from './tests/e2e/helpers'

// Needs a running local Supabase (npm run db:start) and .env.local pointing to it.
// Set PLAYWRIGHT_CHANNEL=chrome to use an installed Chrome.
// The simulated microphone plays this one-second tone in a loop.
const tone = join(tmpdir(), 'tachelhit-test-tone.wav')
writeFileSync(tone, wav(1))

const channel = process.env.PLAYWRIGHT_CHANNEL
const audio = { permissions: ['microphone'], channel, launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${tone}`] } }

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 4,
  fullyParallel: true,
  timeout: 45000,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:4173', trace: 'retain-on-failure' },
  webServer: { command: 'npm run build && npm run preview -- --host 127.0.0.1', url: 'http://127.0.0.1:4173', reuseExistingServer: false },
  projects: [
    { name: 'phone', testMatch: /(contribute|public)\.spec/, use: { ...devices['Pixel 7'], ...audio } },
    { name: 'desktop', testMatch: /(admin|public)\.spec/, use: { ...devices['Desktop Chrome'], ...audio } },
  ],
})
