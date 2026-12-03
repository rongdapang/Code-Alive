import { existsSync } from 'node:fs'
import { defineConfig, devices } from '@playwright/test'
const localBrowsers = [
  process.env.CODEALIVE_BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
]
const executablePath = localBrowsers.find(path => path && existsSync(path))
export default defineConfig({
  testDir:'tests',
  testMatch:'**/*.spec.ts',
  timeout:60000, expect:{timeout:12000},
  workers:1, retries:0, reporter:'list',
  use:{...devices['Desktop Chrome'], baseURL:process.env.CODEALIVE_TEST_URL || 'http://127.0.0.1:5173', viewport:{width:1440,height:900},
    launchOptions:{executablePath}, screenshot:'only-on-failure', trace:'retain-on-failure'},
})

