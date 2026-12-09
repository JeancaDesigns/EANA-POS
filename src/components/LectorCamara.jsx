import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'

// Lector de códigos de barras con la cámara (celular o tablet). Usa el lector del navegador si existe
// (Chrome en Android) y si no, la librería barcode-detector (ZXing en WebAssembly; p. ej. Safari en iPhone).
// continuo: sigue leyendo (ventas, recibir mercancía); si no, se cierra con el primer código.
// onCodigo(codigo) puede devolver un texto corto que se muestra abajo como respuesta; mensaje (prop)
// lo reemplaza cuando la respuesta llega después (p. ej. tras buscar en la base de datos).
// Un lector USB/Bluetooth no necesita esto: escribe el código y Enter en el campo, como un teclado.
const FORMATOS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'code_93', 'itf', 'qr_code']

async function crearDetector() {
  if ('BarcodeDetector' in window) {
    try {
      const soportados = await window.BarcodeDetector.getSupportedFormats()
      const formatos = FORMATOS.filter(f => soportados.includes(f))
      if (formatos.length) return new window.BarcodeDetector({ formats: formatos })
    } catch { /* se usa la librería */ }
  }
  // El motor (WebAssembly) va dentro del POS: no depende de un CDN y sirve aunque falle internet a ratos
  const [{ BarcodeDetector, prepareZXingModule }, { default: wasmUrl }] = await Promise.all([
    import('barcode-detector/ponyfill'),
    import('zxing-wasm/reader/zxing_reader.wasm?url'),
  ])
  prepareZXingModule({ overrides: { locateFile: (ruta, prefijo) => (ruta.endsWith('.wasm') ? wasmUrl : prefijo + ruta) } })
  return new BarcodeDetector({ formats: FORMATOS })
}

export default function LectorCamara({ onCodigo, onCerrar, continuo = false, titulo = 'Escanear código', mensaje }) {
  const video = useRef(null)
  const [error, setError] = useState('')
  const [ultimo, setUltimo] = useState('')
  // Refs: el padre pasa funciones nuevas en cada render y la cámara no debe reiniciarse por eso
  const onCodigoRef = useRef(onCodigo), onCerrarRef = useRef(onCerrar)
  useEffect(() => { onCodigoRef.current = onCodigo; onCerrarRef.current = onCerrar })

  useEffect(() => {
    let vivo = true, stream = null, timer = null
    // código → última vez que estaba en el cuadro. Un código se cuenta otra vez solo cuando salió del cuadro
    // (más de 0,6 s sin verlo) y volvió: así se pasan 15 productos iguales seguidos, y uno quieto no se cuenta doble.
    const vistos = new Map()
    async function empezar() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
        if (!vivo) return
        video.current.srcObject = stream
        await video.current.play()
        const detector = await crearDetector()
        const leer = async () => {
          if (!vivo) return
          try {
            if (video.current.readyState >= 2) {
              const encontrados = await detector.detect(video.current)
              const codigo = encontrados[0]?.rawValue?.trim()
              const antes = codigo ? vistos.get(codigo) || 0 : 0
              if (codigo) vistos.set(codigo, Date.now())
              if (codigo && Date.now() - antes > 600) {
                try { navigator.vibrate?.(60) } catch { /* sin vibración */ }
                // onCodigo puede devolver un texto para mostrar abajo (p. ej. «＋1 Vidrio 9D»)
                const r = onCodigoRef.current(codigo)
                setUltimo(typeof r === 'string' ? r : `Leído: ${codigo}`)
                if (!continuo) { onCerrarRef.current(); return }
              }
            }
          } catch { /* cuadro sin código */ }
          timer = setTimeout(leer, 120)
        }
        leer()
      } catch (e) {
        if (vivo) setError(e?.name === 'NotAllowedError' ? 'Sin permiso para usar la cámara. Actívalo en los ajustes del navegador.' : 'No se pudo abrir la cámara.')
      }
    }
    empezar()
    return () => { vivo = false; clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()) }
  }, [continuo])

  return (
    <div className="fixed inset-0 z-[130] bg-black flex flex-col" role="dialog" aria-label={titulo}>
      {/* Margen de la zona segura: en el iPhone (app instalada) la barra de arriba quedaba bajo la hora y la X no se podía tocar */}
      <div className="flex items-center justify-between px-4 pb-3 pt-[max(12px,env(safe-area-inset-top))] text-white">
        <strong>{titulo}</strong>
        <button onClick={onCerrar} aria-label="Cerrar cámara" className="size-11 rounded-xl bg-white/15 flex items-center justify-center"><X size={20} /></button>
      </div>
      <div className="relative flex-1 overflow-hidden">
        <video ref={video} playsInline muted className="absolute inset-0 size-full object-cover" />
        <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 h-40 rounded-2xl border-4 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" aria-hidden="true" />
      </div>
      <div className="px-4 pt-4 pb-[max(16px,env(safe-area-inset-bottom))] flex flex-col gap-3 text-center text-sm text-white/90">
        <div className="min-h-[24px]">
          {error || ((mensaje || ultimo) ? <><span className="font-bold">{mensaje || ultimo}</span>{continuo ? ' · sigue escaneando' : ''}</> : 'Apunta al código de barras')}
        </div>
        {/* Escaneo seguido: botón grande abajo, a mano del pulgar, para terminar */}
        {continuo && (
          <button onClick={onCerrar} className="h-12 rounded-xl bg-white text-zinc-900 font-bold text-[15px]">Listo, cerrar cámara</button>
        )}
      </div>
    </div>
  )
}
