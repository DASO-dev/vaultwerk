import './zustand/start'
import './zustand/theme'
// Zuerst die gemeinsamen Regeln. Reiter und Plugins bringen eigene mit, die danach gelten.
import './design.css'
import './app.css'
import './notizen.css'
import './extras.css'
import './graph.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { AppSchnittstelle } from '../../shared/schnittstelle'
import { App } from './App'
// Zuletzt, damit ein Design auch die Regeln der einzelnen Seiten ändern kann.
import './gestalt.css'
import { Leiste } from './panel/Leiste'
import { Schnellnotiz } from './panel/Schnellnotiz'

declare global {
  interface Window {
    dashboard: AppSchnittstelle
  }
}

const teil = location.hash.slice(1)
document.documentElement.dataset['teil'] = teil || 'app'

createRoot(document.getElementById('wurzel')!).render(
  <StrictMode>
    {teil === 'schnell' ? <Schnellnotiz /> : teil === 'leiste' ? <Leiste /> : <App />}
  </StrictMode>
)
