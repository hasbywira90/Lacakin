// npm run dev: menjalankan API (Express) dan web (Vite) bersamaan. Ctrl+C menghentikan keduanya.
import { spawn } from 'node:child_process'

const procs = [
  ['api', 'npm run dev -w @lacakin/api'],
  ['web', 'npm run dev -w @lacakin/web'],
].map(([name, cmd]) => {
  // perintah tetap (bukan masukan pengguna); shell diperlukan untuk menjalankan npm.cmd di Windows
  const p = spawn(cmd, { stdio: 'inherit', shell: true })
  p.on('exit', (code) => { console.log(`[${name}] berhenti (kode ${code ?? 0})`); stopAll(code ?? 0) })
  return p
})

let stopping = false
function stopAll(code) {
  if (stopping) return
  stopping = true
  for (const p of procs) {
    if (p.exitCode !== null) continue
    // di Windows kill() hanya menghentikan cmd.exe; anak-anaknya (Vite, node --watch) harus dihentikan sebagai satu pohon
    if (process.platform === 'win32') spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' })
    else p.kill()
  }
  process.exitCode = code
}
process.on('SIGINT', () => stopAll(0))
process.on('SIGTERM', () => stopAll(0))
