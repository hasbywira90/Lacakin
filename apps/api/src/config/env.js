// Lokasi folder dan pemuatan .env API. Kunci API hanya ada di sini (server), tidak pernah dikirim ke browser.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const API_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..') // apps/api
export const REPO_ROOT = path.resolve(API_DIR, '..', '..')

// apps/api/.env lebih dulu; .env di akar repo dibaca juga bila ada (susunan lama). Variabel yang sudah ada di
// lingkungan proses tidak ditimpa, jadi hosting bisa mengisi variabel langsung tanpa berkas .env.
export function loadEnv() {
  for (const f of [path.join(API_DIR, '.env'), path.join(REPO_ROOT, '.env')]) if (fs.existsSync(f)) process.loadEnvFile(f)
  return process.env
}
