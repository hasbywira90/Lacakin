// Klien API backend. Cookie sesi httpOnly dikirim otomatis (asal yang sama); 401 di tengah sesi memicu kembali ke login.
export const UNAUTH_EVENT = 'lacakin-unauth'

export async function api(path, { method = 'GET', body, signal } = {}) {
  const res = await fetch(path, {
    method, signal, credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const j = await res.json().catch(() => ({}))
  if (res.status === 401 && path !== '/api/auth/login' && path !== '/api/auth/me') window.dispatchEvent(new Event(UNAUTH_EVENT))
  if (!res.ok) throw Object.assign(new Error(j.error ?? `Server ${res.status}`), { status: res.status })
  return j
}

export const me = () => api('/api/auth/me').then((j) => j.user)
export const login = (username, password) => api('/api/auth/login', { method: 'POST', body: { username, password } }).then((j) => j.user)
export const logout = () => api('/api/auth/logout', { method: 'POST' }).catch(() => {})
