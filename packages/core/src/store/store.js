// Bantuan murni untuk data lapangan. Penyimpanannya sendiri ada di server (apps/api/src/modules/live) dan
// diakses aplikasi web lewat apps/web/src/shared/server/live.js; dulu (sebelum Tahap 4) lewat localStorage antar-tab.

// posisi driver dianggap masih "di aplikasi" bila kabar terakhirnya belum lebih dari 15 detik
export const FRESH_MS = 15000
export const isFresh = (u, now = Date.now()) => !!u && now - u.ts < FRESH_MS
