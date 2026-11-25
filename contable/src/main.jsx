import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource/instrument-serif/400.css'
import './estilos.css'
import App from './App.jsx'
import { entradaEana } from './marca/eana-entrada.js'
import './marca/eana-entrada.css'

// Animación de entrada de EANA Cuentas (copia de eana-cloud/marca/entrada): suben las barras, se escribe EANA
// y aparece CUENTAS; la app carga por debajo y tocarla la salta.
entradaEana('cuentas', { fuentes: '/fuentes' })()

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>)
