// Data rujukan wilayah (bukan data perusahaan): kotak batas kasar tiap provinsi, kode PetaBencana, dan nama yang dipakai
// BMKG di judul peringatan. Dipakai untuk memilih sumber cuaca/banjir yang relevan dari koordinat hub yang diunggah.
// Kotak batas sengaja longgar; hub di perbatasan bisa cocok dengan dua provinsi, dan itu tidak masalah (keduanya dipantau).
export const PROVINCES = [
  { name: 'DKI Jakarta', match: /Jakarta/i, peta: 'ID-JK', box: [106.68, -6.38, 106.98, -6.08] },
  { name: 'Banten', match: /Banten/i, peta: 'ID-BT', box: [105.1, -7.0, 106.8, -5.8] },
  { name: 'Jawa Barat', match: /Jawa Barat/i, peta: 'ID-JB', box: [106.35, -7.85, 108.85, -5.9] },
  { name: 'Jawa Tengah', match: /Jawa Tengah/i, peta: 'ID-JT', box: [108.55, -8.25, 111.7, -6.4] },
  { name: 'DI Yogyakarta', match: /Yogyakarta/i, peta: 'ID-YO', box: [110.0, -8.2, 110.85, -7.55] },
  { name: 'Jawa Timur', match: /Jawa Timur/i, peta: 'ID-JI', box: [110.9, -8.8, 114.65, -6.75] },
  { name: 'Bali', match: /Bali/i, peta: null, box: [114.4, -8.85, 115.75, -8.05] },
]

// provinsi yang memuat salah satu titik [lat, lng]
export function provincesOf(points) {
  const inBox = ([lat, lng], [x0, y0, x1, y1]) => lng >= x0 && lng <= x1 && lat >= y0 && lat <= y1
  return PROVINCES.filter((p) => points.some((pt) => inBox(pt, p.box)))
}
