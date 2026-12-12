// Bantuan HTTP bersama untuk semua modul.

// galat dengan status HTTP; penangan galat (middleware/errors.js) mengubahnya menjadi { error } JSON
export const httpError = (status, message) => Object.assign(new Error(message), { status })

// handler async yang hasilnya dikirim sebagai JSON. Express 5 meneruskan galat async ke penangan galat.
export const handle = (fn) => async (req, res) => res.json(await fn(req, res))

// perusahaan SELALU dari sesi login (middleware requireSession), tidak pernah dari isi permintaan atau query
export const companyOf = (req) => req.user.companyId
