import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import '@fontsource-variable/albert-sans/wght.css'

import './estilos/variables.css'
import './estilos/base.css'
import { App } from './pages/App.tsx'

// Cada página decide dónde empieza; el navegador no la mueve al volver atrás.
window.history.scrollRestoration = 'manual'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
