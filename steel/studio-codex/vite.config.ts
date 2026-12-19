import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

export default defineConfig({
  root: __dirname,
  plugins: [react()],
  cacheDir: resolve(__dirname, '.vite'),
  server: { fs: { allow: [resolve(__dirname, '..')] } }
})
