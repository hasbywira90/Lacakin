// Langkah pindai status pada satu tugas, dalam urutan nyata di lapangan.
export function stepList(scans, stopIdx, stopsCount) {
  const has = (label) => scans.some((s) => s.step === label)
  const n = Math.min(Math.max(stopIdx, 0), Math.max(stopsCount - 1, 0)) + 1
  return [
    { label: 'Ambil muatan', done: has('Ambil muatan') },
    { label: 'Berangkat', done: has('Berangkat') },
    { label: `Tiba di stop ${n}`, done: has(`Tiba di stop ${n}`) },
    { label: `Selesai bongkar stop ${n}`, done: has(`Selesai bongkar stop ${n}`) },
    { label: 'Tiba di hub', done: has('Tiba di hub') },
  ]
}
