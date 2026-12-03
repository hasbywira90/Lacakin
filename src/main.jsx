import React from 'react'
import { createRoot } from 'react-dom/client'
import 'maplibre-gl/dist/maplibre-gl.css'
import './styles/base.css'
import './styles/polish.css'
import './styles/lacakin.css'
import './styles/calm.css'
import './styles/track.css'
import './styles/type.css'
import './styles/account.css'
import './styles/responsive.css'
import App from './app/App.jsx'

createRoot(document.getElementById('root')).render(<App />)
