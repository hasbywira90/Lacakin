import React from 'react'
import { createRoot } from 'react-dom/client'
import 'maplibre-gl/dist/maplibre-gl.css'
// urutan penting: token -> komponen -> bingkai -> fitur -> penyesuaian layar kecil
import './styles/tokens.css'
import './styles/components.css'
import './styles/shell.css'
import './styles/track.css'
import './styles/account.css'
import './styles/features.css'
import './styles/responsive.css'
import App from './app/App.jsx'

createRoot(document.getElementById('root')).render(<App />)
