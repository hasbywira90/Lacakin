import { createContext, useContext } from 'react'

export const Ctx = createContext(null)
export const useApp = () => useContext(Ctx)

export const Logo = ({ size = 32 }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-label="Lacakin">
    <rect width="64" height="64" rx="16" fill="#0B2942" />
    <path d="M12 50c6-1 8-9 14-9s8 6 14 4" stroke="#4FA8DC" strokeWidth="3" strokeLinecap="round" strokeDasharray="1 6" fill="none" />
    <path d="M40 12a12 12 0 0 1 12 12c0 9-12 22-12 22S28 33 28 24a12 12 0 0 1 12-12z" fill="#4ADE80" />
    <circle cx="40" cy="24" r="4.5" fill="#0B2942" />
  </svg>
)

export const ResTag = ({ own, children }) => <span className={`tag ${own ? 'own' : 'vendor'}`}>{children ?? (own ? 'Armada sendiri' : 'Vendor')}</span>

const ST = { layak: ['good', 'Layak'], berisiko: ['warn', 'Berisiko'], 'tidak-layak': ['crit', 'Tidak layak'] }
export const StatusPill = ({ s }) => <span className={`pill ${ST[s][0]}`}>{ST[s][1]}</span>

export function Gauge({ value, color, size = 100 }) {
  const r = size / 2 - 7, c = 2 * Math.PI * r
  return (
    <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e2e8f0" strokeWidth="7" />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="7" strokeLinecap="round"
        strokeDasharray={`${(c * value) / 100} ${c}`} />
    </svg>
  )
}

// Dua bar pembanding: manual vs solver. lowerIsBetter menentukan warna selisih.
export function Compare({ label, manual, solver, fmt, unit = '', lowerIsBetter = true }) {
  const max = Math.max(manual, solver, 1)
  const diff = manual ? ((solver - manual) / manual) * 100 : 0
  const better = lowerIsBetter ? solver <= manual : solver >= manual
  return (
    <div className="card cmpcard">
      <div className="eyebrow">{label}</div>
      <div className="cmprow"><span>Manual</span><div className="bar"><i style={{ width: `${(manual / max) * 100}%`, background: '#94A3B8' }} /></div><b className="mono">{fmt(manual)}{unit}</b></div>
      <div className="cmprow"><span>Solver</span><div className="bar"><i style={{ width: `${(solver / max) * 100}%`, background: better ? '#15803D' : '#DC2626' }} /></div><b className="mono">{fmt(solver)}{unit}</b></div>
      <div className={`cmpdiff ${better ? 'good' : 'crit'}`}>{diff > 0 ? '+' : ''}{diff.toFixed(1).replace('.', ',')}% vs manual</div>
    </div>
  )
}
