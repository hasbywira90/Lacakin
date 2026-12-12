// Data bersama antar-tab (rencana, posisi driver, pesan, tiket) lewat localStorage; diganti server di Tahap 4.
// Titik masuk domain untuk aplikasi: import { ... } from '@lacakin/core/store'.
// Di dalam core, impor langsung berkasnya (mis. '../store/store.js'), bukan index ini, agar tidak ada impor melingkar.
export * from './store.js'
