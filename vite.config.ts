import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  clearScreen: false, // keep Tauri's Rust errors visible
  server: { port: 5173, strictPort: true },
  build: { chunkSizeWarningLimit: 1000 }, // desktop app: bundle size matters less
})
