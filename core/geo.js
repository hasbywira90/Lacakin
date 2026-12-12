// Geometri dasar tanpa ketergantungan lain.
const rad = (x) => (x * Math.PI) / 180

// jarak garis lurus (km) antara dua titik [lat, lng], tanpa faktor jalan
export function straightKm(a, b) {
  const dLat = rad(b[0] - a[0]), dLon = rad(b[1] - a[1])
  return 2 * 6371 * Math.asin(Math.sqrt(Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2))
}
