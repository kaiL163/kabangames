import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
// API_PROXY lets the dev server talk to a backend on another port, e.g. a second Compose stack.
// changeOrigin stays false: the backend compares Origin with Host, so login and registration need the original Host.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': { target: process.env.API_PROXY || 'http://localhost:8000', changeOrigin: false } } },
})
