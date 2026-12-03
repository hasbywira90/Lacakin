import { createContext, useContext } from 'react'

export const Ctx = createContext(null)
export const useApp = () => useContext(Ctx)

// Logo Lacakin: pin hijau dengan jalur, di atas ubin putih agar terbaca di latar navy (sumber: /logo/lacakin-ikon.svg).
export const Logo = ({ size = 32 }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-label="Lacakin">
    <rect width="64" height="64" rx="16" fill="#FFFFFF" />
    <g transform="translate(6.4 6.4) scale(.8)">
      <path d="M32 4C19 4 10 13.5 10 25c0 15 22 35 22 35s22-20 22-35C54 13.5 45 4 32 4Z" fill="#0F6B4F" />
      <path d="M21 34c6 0 5-9 11-9s5-7 11-7" fill="none" stroke="#FFFFFF" strokeWidth="3.6" strokeLinecap="round" />
      <circle cx="21" cy="34" r="3.2" fill="#FFFFFF" />
      <circle cx="43" cy="18" r="3.8" fill="#FFFFFF" />
    </g>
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
