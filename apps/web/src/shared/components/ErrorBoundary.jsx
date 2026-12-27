import { Component } from 'react'
import { TriangleAlert } from 'lucide-react'

// Menahan error saat menggambar atau di dalam efek, supaya tidak mengosongkan seluruh layar. React sudah mencatat errornya di konsol.
//   - di dalam konsol (key = tab): hanya isi halaman yang diganti pesan; menu tetap bisa dipakai, pindah tab mengulang dari awal
//   - full: di akar aplikasi, untuk error di luar halaman (bingkai konsol, tampilan driver dan CS, login)
export default class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) { return { error: error ?? new Error('tidak diketahui') } }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const box = (
      <div className="card page-err" role="alert">
        <TriangleAlert size={22} />
        <h2>{this.props.full ? 'Aplikasi bermasalah' : 'Halaman ini bermasalah'}</h2>
        <p>{this.props.full ? 'Muat ulang untuk melanjutkan.' : 'Menu lain tetap bisa dipakai. Coba buka lagi halaman ini, atau muat ulang aplikasi.'} Bila terus terjadi, kirim pesan di bawah ke admin.</p>
        <code>{String(error.message ?? error).slice(0, 300)}</code>
        <div className="actions">
          {!this.props.full && <button className="btn primary" onClick={() => this.setState({ error: null })}>Coba lagi</button>}
          <button className={`btn ${this.props.full ? 'primary' : ''}`} onClick={() => location.reload()}>Muat ulang</button>
        </div>
      </div>
    )
    return this.props.full ? <div className="boot">{box}</div> : box
  }
}
