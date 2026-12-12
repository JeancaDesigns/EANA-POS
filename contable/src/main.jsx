import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './estilos.css'
import App from './App.jsx'
import { entradaEana, esperarMovimiento } from './marca/eana-entrada.js'
import { escucharErrores } from './soporte.js'

// Los últimos errores van como contexto si alguien escribe a soporte (botón Ayuda)
escucharErrores()

// Animación de entrada de EANA Cuentas (copia de eana-cloud/marca/entrada): la capa ya viene en index.html y se pinta
// antes que todo; suben las barras, se escribe EANA y aparece CUENTAS. Tocarla la salta.
entradaEana('cuentas')()

// La app se dibuja cuando las barras y las letras ya dejaron de moverse, para que la animación no se trabe.
esperarMovimiento().then(() => createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>))
