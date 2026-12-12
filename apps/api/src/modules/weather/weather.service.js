// Peringatan dini cuaca BMKG (nowcast). Diteruskan lewat server karena BMKG tidak selalu mengirim header CORS.
// Penafsiran XML-nya ada di browser (@lacakin/core/conditions).
import { httpError } from '../../lib/http.js'

export const BMKG_ALERTS_URL = 'https://www.bmkg.go.id/alerts/nowcast/id'

export async function fetchAlerts(fetchFn = fetch) {
  const r = await fetchFn(BMKG_ALERTS_URL, { signal: AbortSignal.timeout(10000) })
  if (!r.ok) throw httpError(502, `BMKG ${r.status}`)
  return { xml: await r.text() }
}
