// Hook React untuk cuaca dan banjir. Pengambilan data dan cache ada di @lacakin/core/conditions (weather.js).
import { useEffect, useState } from 'react'
import { getWeather, subscribeWeather } from '@lacakin/core/conditions'

export function useWeather() {
  const [v, setV] = useState(getWeather)
  useEffect(() => subscribeWeather(setV), [])
  return v
}
