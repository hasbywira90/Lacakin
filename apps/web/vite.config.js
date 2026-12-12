import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Aplikasi web saja. Semua /api/* diteruskan ke API Express apps/api (bawaan http://127.0.0.1:8787; ubah lewat LACAKIN_API).
// changeOrigin: false agar header Host tetap sama dengan Origin browser; API menolak permintaan pengubah data dari asal lain
const api = { '/api': { target: process.env.LACAKIN_API || 'http://127.0.0.1:8787', changeOrigin: false } }

export default defineConfig({
  plugins: [react()],
  server: { proxy: api },
  preview: { proxy: api },
})
