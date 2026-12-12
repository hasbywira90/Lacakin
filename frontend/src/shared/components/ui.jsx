import { createContext, useContext } from 'react'

export const Ctx = createContext(null)
export const useApp = () => useContext(Ctx)

// Logo Lacakin: burung hantu LAKA gelap, di atas ubin putih agar terbaca di latar navy (sumber: /lacakin-ikon.svg).
export const Logo = ({ size = 32 }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-label="Lacakin">
    <rect width="64" height="64" rx="16" fill="#FFFFFF" />
    <g transform="translate(6 6) scale(.2)">
      <g transform="translate(18 17)">
        <path fill="#101C24" d="M40 60L36 10l46 28q28-8 56 0l46-28-4 50c20 24 24 54 24 76 0 48-40 74-94 74s-94-26-94-74c0-22 4-52 24-76z" />
        <circle cx="78" cy="104" r="36" fill="#F3F2EC" />
        <circle cx="142" cy="104" r="36" fill="#F3F2EC" />
        <circle cx="82" cy="108" r="17" fill="#101C24" />
        <circle cx="138" cy="108" r="17" fill="#101C24" />
        <circle cx="89" cy="101" r="6" fill="#F3F2EC" />
        <circle cx="145" cy="101" r="6" fill="#F3F2EC" />
        <path d="M96 134h28l-14 24z" fill="#F2B705" />
      </g>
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
