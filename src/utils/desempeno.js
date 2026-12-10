// Desempeño del menú: clasifica cada producto en En fuego, Constante, Tibio o Frío.
//
// No se compara con una cifra fija (5 helados a la semana puede ser poco o mucho): cada producto se compara
// con el que más se vende de SU categoría. Si el mejor helado vende 8 a la semana, uno que vende 5 va bien.
// Para que una categoría con uno o dos productos no salga "en fuego" por defecto, ahí el referente nunca es
// menor que la mediana del restaurante. Y "En fuego" además pide vender al menos lo típico del restaurante:
// lo mejor de una categoría floja puede ser Constante, pero no En fuego.
//
// Datos: menu_desempeno() → unidades por producto en cada semana (bloques de 7 días hacia atrás; 0 = la última).

export const CLASES = {
  fuego: { nombre: 'En fuego', corto: 'Fuego', consejo: 'Lo que más jala. Que nunca falte y que salga rápido.' },
  constante: { nombre: 'Constante', corto: 'Constante', consejo: 'La base de la carta: se vende todas las semanas.' },
  tibio: { nombre: 'Tibio', corto: 'Tibio', consejo: 'Se vende, pero puede dar más: recomiéndalo, foto, combo o mejor lugar en la carta.' },
  frio: { nombre: 'Frío', corto: 'Frío', consejo: 'Casi no sale: revisa precio, receta o si vale la pena tenerlo.' },
}
export const ORDEN = ['fuego', 'constante', 'tibio', 'frio']

// Umbrales (índice = ventas por semana ÷ referente de su categoría; regularidad = semanas con venta ÷ semanas)
export const REGLAS = {
  fuego: { indice: 0.7, regularidad: 1 },
  constante: { indice: 0.35, regularidad: 0.75 },
  frio: { indice: 0.15, regularidad: 0.5 },
  tendencia: 0.3, // ±30 % entre la mitad reciente y la anterior
}

const mediana = xs => {
  const v = [...xs].sort((a, b) => a - b)
  if (!v.length) return 0
  const m = Math.floor(v.length / 2)
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2
}

export function clasificar(datos, ahora = new Date()) {
  const n = datos?.semanas || 4
  const fin = datos?.hasta ? new Date(datos.hasta) : ahora
  // Semanas en que el local abrió (con al menos un cobro): las cerradas no cuentan contra nadie
  const abiertas = new Set((datos?.dias_abiertos || []).filter(d => Number(d.dias) > 0).map(d => Number(d.semana)))
  const ventas = new Map(), plata = new Map()
  for (const v of datos?.ventas || []) {
    if (!ventas.has(v.id)) { ventas.set(v.id, Array(n).fill(0)); plata.set(v.id, Array(n).fill(0)) }
    if (v.semana >= 0 && v.semana < n) {
      ventas.get(v.id)[v.semana] += Number(v.unidades)
      plata.get(v.id)[v.semana] += Number(v.total)
    }
  }

  const filas = (datos?.productos || []).map(p => {
    const u = ventas.get(p.id) || Array(n).fill(0)
    // Semanas en que el producto existía y el local abrió
    const edad = Math.max(1, Math.ceil((fin - new Date(p.creado)) / (7 * 86400000)))
    const cuentan = [...Array(n).keys()].filter(s => s < edad && (abiertas.size === 0 || abiertas.has(s)))
    const semanas = Math.max(1, cuentan.length)
    const unidades = cuentan.reduce((t, s) => t + u[s], 0)
    const ingresos = cuentan.reduce((t, s) => t + (plata.get(p.id)?.[s] || 0), 0)
    const conVenta = cuentan.filter(s => u[s] > 0).length
    return {
      ...p, porSemana: u, cuentan, unidades, ingresos,
      tasa: unidades / semanas,
      regularidad: cuentan.length ? conVenta / cuentan.length : 0,
      nuevo: cuentan.length < 2,
    }
  })

  const base = mediana(filas.filter(f => f.tasa > 0).map(f => f.tasa))
  const mejorCat = new Map(), enCat = new Map()
  for (const f of filas) {
    mejorCat.set(f.categoria, Math.max(mejorCat.get(f.categoria) || 0, f.tasa))
    enCat.set(f.categoria, (enCat.get(f.categoria) || 0) + 1)
  }

  for (const f of filas) {
    const mejor = mejorCat.get(f.categoria) || 0
    f.referente = enCat.get(f.categoria) >= 3 ? mejor : Math.max(mejor, base)
    f.tipico = base
    f.indice = f.referente > 0 ? f.tasa / f.referente : 0
    f.clase = claseDe(f)
    f.cambio = cambioDe(f)
    f.tendencia = f.cambio == null ? null : f.cambio >= REGLAS.tendencia ? 'sube' : f.cambio <= -REGLAS.tendencia ? 'baja' : null
  }
  return filas
}

function claseDe(f) {
  const { fuego, constante, frio } = REGLAS
  if (f.unidades === 0 || f.indice < frio.indice || (f.cuentan.length >= 3 && f.regularidad < frio.regularidad)) return 'frio'
  if (f.indice >= fuego.indice && f.regularidad >= fuego.regularidad && f.tasa >= f.tipico) return 'fuego'
  if (f.indice >= constante.indice && f.regularidad >= constante.regularidad) return 'constante'
  return 'tibio'
}

// Cambio (fracción) de la mitad reciente frente a la anterior; null sin semanas o ventas suficientes
function cambioDe(f) {
  const s = f.cuentan
  if (s.length < 2 || f.unidades < 4) return null
  const mitad = Math.floor(s.length / 2)
  const recientes = s.slice(0, mitad), anteriores = s.slice(mitad, mitad * 2)
  const a = recientes.reduce((t, i) => t + f.porSemana[i], 0) / recientes.length
  const b = anteriores.reduce((t, i) => t + f.porSemana[i], 0) / anteriores.length
  if (b === 0) return a > 0 ? 1 : null
  return (a - b) / b
}
