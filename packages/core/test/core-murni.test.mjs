import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'

// stub peramban minimal: store.js membaca localStorage dan memancarkan event di window
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } }
globalThis.sessionStorage = mem(); globalThis.localStorage = mem(); globalThis.location = { search: '' }; globalThis.window = new EventTarget()
globalThis.CustomEvent ??= class extends Event { constructor(t, o) { super(t); this.detail = o?.detail } }

const coreDir = new URL('../src/', import.meta.url)
const coreFiles = readdirSync(coreDir, { recursive: true }).filter((f) => String(f).endsWith('.js'))

test('core tidak mengimpor React, Express, apps/web, maupun apps/api (logika murni, dipakai keduanya)', () => {
  const bad = coreFiles.filter((f) => /from\s+['"](react|react-dom|express)['"]|from\s+['"][^'"]*(features|apps|frontend|backend)\//.test(readFileSync(new URL(String(f), coreDir), 'utf8')))
  assert.deepEqual(bad, [])
})

test('readShared memberi nilai bawaan, subscribeShared menerima perubahan, dan bisa dihentikan', async () => {
  const { readShared, subscribeShared, createTicket } = await import('../src/store/store.js')
  assert.deepEqual(readShared('tickets'), [])
  assert.equal(readShared('plan'), null)
  const seen = []
  const stop = subscribeShared('tickets', (v) => seen.push(v.length))
  createTicket({ category: 'ban-bocor', driverId: 'd1' })
  stop()
  createTicket({ category: 'macet', driverId: 'd1' })
  assert.deepEqual(seen, [1]) // perubahan kedua tidak diterima setelah berhenti
  assert.equal(readShared('tickets').length, 2)
})
