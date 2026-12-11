// Color de marca por restaurante (restaurants.theme = "#rrggbb"; "purple" o vacío = el morado de EANA).
// De un solo color salen todos los tonos del POS (--brand, --brand-hover, --brand-text, …) y un fondo
// oscuro apenas teñido con la marca. El color se ajusta solo para que siempre se lea:
//  · los botones llevan texto blanco (text-white en todo el código): el relleno debe dar contraste ≥ 4,5 con el blanco
//  · y debe verse sobre el fondo oscuro (contraste ≥ 3 con --canvas)
// Así un dorado claro (Amasa) se oscurece un poco y un café muy oscuro (Mia Nonna) se aclara, sin perder su tono.

const VARS = ['--brand', '--brand-hover', '--brand-light', '--brand-border', '--brand-text', '--brand-soft', '--canvas', '--surface', '--surface-2']
const CANVAS = [11, 13, 18], SURFACE = [19, 22, 29], SURFACE2 = [23, 27, 35]

export const esColor = v => /^#[0-9a-f]{6}$/i.test(String(v || '').trim())
// Los temas con nombre de antes ('purple', 'coffee'…) nunca cambiaron el color: siguen en el morado de EANA.

const hexARgb = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }
const rgbAHex = c => '#' + c.map(x => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('').toUpperCase()

function luminancia([r, g, b]) {
  const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
export const contraste = (a, b) => { const x = luminancia(a), y = luminancia(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }

function aHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h / 6, s, l]
}
function deHsl([h, s, l]) {
  if (!s) return [l * 255, l * 255, l * 255]
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q
  const t = x => { x = (x + 1) % 1; return x < 1 / 6 ? p + (q - p) * 6 * x : x < 1 / 2 ? q : x < 2 / 3 ? p + (q - p) * (2 / 3 - x) * 6 : p }
  return [t(h + 1 / 3) * 255, t(h) * 255, t(h - 1 / 3) * 255]
}
const conLuz = (c, l) => { const [h, s] = aHsl(c); return deHsl([h, s, l]) }
const mezcla = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t)

// Busca la luz más cercana a la original que cumpla la condición
function ajustar(c, cumple) {
  if (cumple(c)) return c
  const l0 = aHsl(c)[2]
  for (let d = 0.01; d <= 1; d += 0.01) {
    for (const l of [l0 - d, l0 + d]) {
      if (l < 0 || l > 1) continue
      const x = conLuz(c, l)
      if (cumple(x)) return x
    }
  }
  return c
}

// Todos los tonos a partir del color de la marca (null si no es un color)
export function tonosMarca(hex) {
  if (!esColor(hex)) return null
  const base = hexARgb(hex.trim())
  const blanco = [255, 255, 255]
  const brand = ajustar(base, c => contraste(c, blanco) >= 4.5 && contraste(c, CANVAS) >= 3)
  const hover = ajustar(conLuz(brand, Math.min(1, aHsl(brand)[2] + 0.06)), c => contraste(c, blanco) >= 4)
  const texto = ajustar(conLuz(base, Math.max(0.72, aHsl(base)[2])), c => contraste(c, SURFACE) >= 7)
  const [r, g, b] = texto.map(Math.round)
  const tinte = (fondo, t) => rgbAHex(mezcla(fondo, conLuz(base, 0.5), t))
  return {
    '--brand': rgbAHex(brand), '--brand-hover': rgbAHex(hover),
    '--brand-light': `rgb(${r} ${g} ${b} / 0.12)`, '--brand-border': `rgb(${r} ${g} ${b} / 0.35)`,
    '--brand-soft': `rgb(${r} ${g} ${b} / 0.20)`, '--brand-text': rgbAHex(texto),
    '--canvas': tinte(CANVAS, 0.05), '--surface': tinte(SURFACE, 0.06), '--surface-2': tinte(SURFACE2, 0.07),
  }
}

// Color de relleno de un negocio (su marca o el morado de EANA), para tarjetas y la animación de entrada
export const colorMarca = theme => tonosMarca(theme)?.['--brand'] || '#6D5DF0'
export const iniciales = t => String(t || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()

// Pone (o quita) el color de marca en toda la app
export function aplicarMarca(theme) {
  const raiz = document.documentElement.style
  const tonos = tonosMarca(theme)
  for (const v of VARS) raiz.removeProperty(v)
  if (tonos) for (const [k, v] of Object.entries(tonos)) raiz.setProperty(k, v)
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', tonos ? tonos['--canvas'] : '#0B0D12')
}
