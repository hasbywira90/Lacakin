// Hook React untuk hasil CCTV AI. Penyimpanan bersama, pindai, mode demo, dan turunan data ada di src/core/vision.js.
import { useEffect, useState } from 'react'
import { getVision, subscribeVision, visionView } from '@lacakin/core/conditions'

export function useVision() {
  const [s, setS] = useState(getVision)
  useEffect(() => subscribeVision(setS), [])
  return visionView(s)
}
