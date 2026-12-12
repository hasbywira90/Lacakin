// Hook React untuk lalu lintas langsung. Pengambilan, cache, dan pembaruan berkala ada di src/core/traffic.js.
import { useEffect, useState } from 'react'
import { getTraffic, subscribeTraffic } from '@lacakin/core/traffic.js'

export function useTraffic() {
  const [v, setV] = useState(getTraffic)
  useEffect(() => subscribeTraffic(setV), [])
  return v
}
