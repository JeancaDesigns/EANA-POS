// Comparar nombres de personas como los escribe un mesero: sin tildes, sin mayúsculas y con
// tolerancia a letras cambiadas ("Jenaca" ≈ "Jeanca"). Sirve para no crear un deudor nuevo por un error de tecleo.

export function normalizarNombre(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim()
}

// Distancia de edición con trasposición (dos letras cambiadas de lugar cuentan como 1)
function distancia(a, b) {
  const m = a.length, n = b.length
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)])
  for (let j = 1; j <= n; j++) d[0][j] = j
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return d[m][n]
}

const tolerancia = len => (len <= 3 ? 0 : len <= 6 ? 1 : 2)

// ¿Dos nombres son casi el mismo? Compara el nombre completo y cada palabra con la primera palabra del otro.
export function nombresParecidos(a, b) {
  const x = normalizarNombre(a), y = normalizarNombre(b)
  if (!x || !y) return false
  if (x === y) return true
  if (distancia(x, y) <= tolerancia(Math.min(x.length, y.length))) return true
  const px = x.split(' ')[0], py = y.split(' ')[0]
  return px.length > 3 && py.length > 3 && distancia(px, py) <= tolerancia(Math.min(px.length, py.length))
}

// Deudores que coinciden con lo escrito: los que lo contienen y los que se parecen (errores de tecleo)
export function buscarDeudores(texto, lista) {
  const t = normalizarNombre(texto)
  if (t.length < 2) return []
  return lista.filter(d => normalizarNombre(d.name).includes(t) || (t.length > 3 && nombresParecidos(t, d.name)))
}

// Mismo nombre escrito distinto ("jeanca " vs "Jeanca", "Andres" vs "Andrés")
export function mismoNombre(a, b) {
  return normalizarNombre(a) === normalizarNombre(b)
}
