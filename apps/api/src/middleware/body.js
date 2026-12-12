// Pembaca badan JSON dengan batas ukuran per jenis permintaan (lebih besar = 413).
import express from 'express'

export const small = express.json({ limit: '20kb' }) // login, perintah, jejak keputusan
export const json = express.json({ limit: '2mb' })   // order harian, dokumen pengaturan, decision_record
export const big = express.json({ limit: '3mb' })    // unggah dokumen perusahaan untuk LAKA
