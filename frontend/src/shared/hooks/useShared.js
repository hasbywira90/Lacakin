// Hook React untuk data bersama antar-tab (rencana, driver, tiket, pindaian, pesan).
// Logika baca dan langganannya ada di src/core/store.js; hook ini hanya menyambungkannya ke state React.
import { useEffect, useState } from 'react'
import { readShared, subscribeShared } from '@lacakin/core/store.js'

export function useShared(name) {
  const [v, setV] = useState(() => readShared(name))
  useEffect(() => {
    setV(readShared(name)) // nama bisa berganti; ambil nilai terbaru sebelum berlangganan
    return subscribeShared(name, setV)
  }, [name])
  return v
}
