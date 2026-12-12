// Hook React untuk cuaca dan banjir. Pengambilan data, cache, dan mode demo ada di src/core/weather.js.
import { useEffect, useMemo, useState } from 'react'
import { getWeather, subscribeWeather, isWxDemo, subscribeWxDemo, applyWxDemo } from '@lacakin/core/weather.js'

export function useWeather() {
  const [v, setV] = useState(getWeather)
  const [d, setD] = useState(isWxDemo)
  useEffect(() => {
    const offData = subscribeWeather(setV)
    const offDemo = subscribeWxDemo(setD)
    return () => { offData(); offDemo() }
  }, [])
  return useMemo(() => (d ? applyWxDemo(v) : v), [v, d])
}
