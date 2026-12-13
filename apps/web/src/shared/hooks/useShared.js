// Hook React untuk data lapangan dari server (rencana, driver, tiket, pindaian, pesan, akun tim).
// Logika baca dan langganannya ada di shared/server/live.js; hook ini hanya menyambungkannya ke state React.
import { useEffect, useState } from 'react'
import { readShared, subscribeShared } from '../server/live.js'

export function useShared(name) {
  const [v, setV] = useState(() => readShared(name))
  useEffect(() => {
    setV(readShared(name)) // nama bisa berganti; ambil nilai terbaru sebelum berlangganan
    return subscribeShared(name, setV)
  }, [name])
  return v
}
