// Data perusahaan (hub, zona, klien, armada, vendor), pemilihan perusahaan aktif, dan geometri.
// Titik masuk domain untuk aplikasi: import { ... } from '@lacakin/core/data'.
// Di dalam core, impor langsung berkasnya (mis. '../data/data.js'), bukan index ini, agar tidak ada impor melingkar.
export * from './data.js'
export * from './geo.js'
export * from './regions.js'
