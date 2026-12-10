// Deudores que podrían ser la misma persona: en el afán se escribe "Yova" y luego "Yoba", "Jeanca" y luego
// "Jeanca Manosalva", "Toñito" y "To,ñito". Se comparan sin tildes ni signos, con tolerancia a una o dos
// letras distintas (como en el POS, src/utils/nombres.js) y palabra por palabra.

export function normalizar(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9 ]+/g, '').replace(/\s+/g, ' ').trim()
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
const casi = (a, b) => a === b || distancia(a, b) <= tolerancia(Math.min(a.length, b.length))

// Palabras que no dicen quién es ("la vecina", "don", "mesa")
const RELLENO = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'y', 'don', 'dona', 'sr', 'sra', 'senor', 'senora', 'mesa',
  'vecina', 'vecino', 'profe', 'amigo', 'amiga', 'hijo', 'hija', 'mama', 'papa', 'tia', 'tio', 'novia', 'novio'])
const palabras = s => normalizar(s).split(' ').filter(p => p.length >= 3 && !RELLENO.has(p))
const digitos = t => String(t || '').replace(/\D/g, '').slice(-10)

// ¿Por qué podrían ser la misma persona? Devuelve el motivo o null.
export function motivo(a, b) {
  const ta = digitos(a.telefono), tb = digitos(b.telefono)
  if (ta.length >= 7 && ta === tb) return 'mismo teléfono'
  const x = normalizar(a.nombre), y = normalizar(b.nombre)
  if (!x || !y) return null
  if (x === y) return 'mismo nombre'
  if (x.replace(/ /g, '') === y.replace(/ /g, '')) return 'mismo nombre'
  if (Math.min(x.length, y.length) > 3 && casi(x, y)) return 'nombre casi igual'
  // Una palabra en común (o casi): "Jeanca" y "Jeanca Manosalva", "Migue" y "Miguel"
  const pa = palabras(a.nombre), pb = palabras(b.nombre)
  for (const p of pa) for (const q of pb) {
    if (p === q) return 'comparten un nombre'
    if (Math.min(p.length, q.length) > 3 && casi(p, q)) return 'nombre parecido'
  }
  return null
}

// Grupos de deudores parecidos (si A≈B y B≈C, van juntos), sin los pares ya marcados como distintos.
// distintos: Set con "idA|idB" (idA < idB).
export function gruposParecidos(lista, distintos = new Set()) {
  const ids = lista.map(d => d.id)
  const padre = Object.fromEntries(ids.map(id => [id, id]))
  const raiz = id => (padre[id] === id ? id : (padre[id] = raiz(padre[id])))
  const motivos = {}
  for (let i = 0; i < lista.length; i++) {
    for (let j = i + 1; j < lista.length; j++) {
      const a = lista[i], b = lista[j]
      const clave = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`
      if (distintos.has(clave)) continue
      const m = motivo(a, b)
      if (!m) continue
      padre[raiz(a.id)] = raiz(b.id)
      ;(motivos[a.id] ||= new Set()).add(m); (motivos[b.id] ||= new Set()).add(m)
    }
  }
  const grupos = {}
  for (const d of lista) if (motivos[d.id]) (grupos[raiz(d.id)] ||= []).push(d)
  return Object.values(grupos)
    .filter(g => g.length > 1)
    .map(g => ({
      deudores: [...g].sort((a, b) => Number(b.movimientos || 0) - Number(a.movimientos || 0) || Number(b.saldo || 0) - Number(a.saldo || 0)),
      motivos: [...new Set(g.flatMap(d => [...motivos[d.id]]))],
    }))
    // Primero los que más deben (los que más importa cobrar bien)
    .sort((a, b) => b.deudores.reduce((s, d) => s + Number(d.saldo || 0), 0) - a.deudores.reduce((s, d) => s + Number(d.saldo || 0), 0))
}
