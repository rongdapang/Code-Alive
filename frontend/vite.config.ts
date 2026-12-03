import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'node:path'

const proxy = { '/api': { target: process.env.CODEALIVE_BACKEND || 'http://127.0.0.1:8765' } }
const headers = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self' ws://127.0.0.1:* ws://localhost:*; base-uri 'self'; object-src 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
}
export default defineConfig({
  plugins: [vue()],
  server: { port: 5173, strictPort: true, proxy, headers },
  preview: { port: 5173, strictPort: true, proxy, headers },
  build: process.env.VITE_CODE_ALIVE_PUBLIC === '1' ? {
    rollupOptions: { input: { main: resolve('index.html'), runner: resolve('runner.html') } },
  } : {},
  worker: { format: 'es' },
})

