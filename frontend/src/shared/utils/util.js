export function downloadText(name, text, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 500)
}

export const pct = (a, b) => (b ? ((a - b) / b) * 100 : 0)
export const fmtPct = (x) => `${x > 0 ? '+' : ''}${x.toFixed(1).replace('.', ',')}%`
