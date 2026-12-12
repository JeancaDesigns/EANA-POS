import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App.jsx'
import { esperarMovimiento } from './marca/eana-entrada.js'
import { escucharErrores } from './utils/soporte'

// Los últimos errores van como contexto si alguien escribe a soporte (botón Asistente)
escucharErrores()

// Versión nueva descargada: no se aplica sola. AvisoVersion la muestra y window.actualizarPOS la aplica.
const actualizar = registerSW({
  immediate: true,
  onNeedRefresh() {
    window.posVersionNueva = true
    window.dispatchEvent(new Event('pos-version-nueva'))
  },
  onRegisteredSW(swUrl, registration) {
    // Chequea manualmente cada 60s por si acaso, además del chequeo nativo
    if (registration) {
      setInterval(() => {
        registration.update()
      }, 60 * 1000)
    }
  },
})
window.actualizarPOS = () => actualizar(true)

// La app se dibuja cuando el logo de la entrada ya dejó de moverse (~1,6 s), para que la animación no se trabe;
// en /pedir no hay entrada y se dibuja de una.
esperarMovimiento().then(() => createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
))