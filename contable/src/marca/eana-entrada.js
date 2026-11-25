// Animación de entrada de las apps EANA (fuente: eana-cloud/marca/entrada; se copia igual a cada app con aplicar.mjs).
//
// v2 (2026-11-25): la capa ya viene en el HTML de la app (ver aplicar.mjs: estilo en <head> y marcado al inicio de
// <body>), así arranca en el primer cuadro, antes de que cargue cualquier código. Este módulo solo la cierra.
// Si una app no tiene la capa en su HTML, la crea igual (como antes).
//
// Uso:
//   const entrada = entradaEana("pos");     // al empezar
//   await entrada.movimiento;               // (opcional) dibujar la app cuando el logo ya dejó de moverse: así la
//                                           // animación no se traba compitiendo con la app. Los datos pueden ir
//                                           // cargando desde antes.
//   entrada();                              // cuando la app ya tiene sus datos
// Se cierra cuando terminó la animación y se leyó el nombre (~2,3 s desde que se pintó) y la app está lista;
// tocar la salta; a los 6 s se cierra sí o sí.

const B = "#ffffff", N = "#ff7a59";
export const SIMBOLOS = {
  cloud: `<g stroke="${B}" stroke-width="9" stroke-linecap="round"><path class="linea" d="M86 102 L48 70"/><path class="linea" d="M86 102 L124 70"/><path class="linea" d="M86 102 L48 136"/><path class="linea" d="M86 102 L124 136"/></g><circle class="nodo n1" cx="48" cy="70" r="11" fill="${B}"/><circle class="nodo n2" cx="124" cy="70" r="11" fill="${B}"/><circle class="nodo n3" cx="124" cy="136" r="11" fill="${B}"/><circle class="nodo n4" cx="48" cy="136" r="11" fill="${B}"/><circle class="centro" cx="86" cy="102" r="17" fill="${N}"/>`,
  pos: `<path class="papel" d="M54 56 H118 V146 l-8 -8 l-8 8 l-8 -8 l-8 8 l-8 -8 l-8 8 l-8 -8 l-8 8 Z" fill="${B}"/><g stroke="${N}" stroke-width="7" stroke-linecap="round"><path class="linea l1" d="M68 78 H104"/><path class="linea l2" d="M68 98 H104"/><path class="linea l3" d="M68 118 H90"/></g>`,
  cuentas: `<rect class="barra b1" x="42" y="108" width="24" height="36" rx="5" fill="${B}"/><rect class="barra b2" x="74" y="86" width="24" height="58" rx="5" fill="${B}"/><rect class="barra b3" x="106" y="60" width="24" height="84" rx="5" fill="${N}"/>`,
  personal: `<text class="j" x="88" y="102" text-anchor="end" dominant-baseline="central" font-family="EanaBungee" font-size="72" fill="${B}">J</text><text class="cc" x="86" y="102" text-anchor="start" dominant-baseline="central" font-family="EanaBungee" font-size="72" fill="${N}">C</text>`,
  barra: `<g class="grupo"><path class="cuerpo" d="M60 88 H112 L106 142 Q105 150 97 150 H75 Q67 150 66 142 Z" fill="${B}"/><path class="tapa" d="M70 64 H102 L108 84 H64 Z" fill="${B}"/><rect class="tapon" x="78" y="48" width="16" height="12" rx="4" fill="${N}"/></g>`,
};
export const NOMBRES = { cloud: "CLOUD", pos: "POS", cuentas: "CUENTAS", personal: "PERSONAL", barra: "BARRA" };
// Lo que se mueve termina a los ~1,6 s; luego el nombre se deja quieto un momento para que se alcance a leer.
const MOVIMIENTO = 1650, PAUSA = 650;

/**
 * Promesa que se cumple cuando el logo deja de moverse (~1,65 s desde que se pintó la capa del HTML), o ya mismo si
 * no hay capa o se pidió "reducir movimiento". Sirve para dibujar la app después, sin trabar la animación.
 */
export function esperarMovimiento() {
  if (typeof document === "undefined" || !document.getElementById("ea-capa")) return Promise.resolve();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return Promise.resolve();
  const pintado = performance.getEntriesByType?.("paint").find((p) => p.name === "first-paint")?.startTime ?? performance.now();
  return new Promise((r) => setTimeout(r, Math.max(0, pintado + MOVIMIENTO - performance.now())));
}

/** El marcado de la capa (lo usa aplicar.mjs para ponerlo en el HTML, y este módulo si la app no lo trae). */
export function marcado(producto) {
  const letras = (t) => [...t].map((c) => `<span>${c}</span>`).join("");
  return `<div class="ea-capa" id="ea-capa" aria-hidden="true"><div class="ea ea-${producto}">` +
    `<svg viewBox="26 42 120 120" aria-hidden="true">${SIMBOLOS[producto]}</svg>` +
    `<div class="txt"><div class="nombre">${letras("EANA")}</div><span class="prod">${letras(NOMBRES[producto])}</span></div></div></div>`;
}

/** Muestra (o toma la que ya está en el HTML) la entrada de `producto` y devuelve la función que avisa que la app está lista. */
export function entradaEana(producto) {
  const nada = Object.assign(() => {}, { movimiento: Promise.resolve() });
  if (!SIMBOLOS[producto] || typeof document === "undefined") return nada;
  let capa = document.getElementById("ea-capa"), recien = false;
  if (!capa) {
    recien = true;
    document.body.insertAdjacentHTML("afterbegin", marcado(producto));
    capa = document.getElementById("ea-capa");
    document.documentElement.classList.add("ea-activa");
  }
  if (!capa) return nada;

  // Desde cuándo se está viendo: el primer cuadro pintado (si la capa venía en el HTML) o ahora.
  const pintado = performance.getEntriesByType?.("paint").find((p) => p.name === "first-paint")?.startTime;
  const desde = recien ? performance.now() : (pintado ?? performance.now());
  const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const falta = (ms) => Math.max(0, desde + ms - performance.now());

  let termino = false, lista = false, cerrada = false, soltar;
  const movimiento = new Promise((r) => { soltar = r; });
  const cerrar = () => {
    if (cerrada) return;
    cerrada = true;
    soltar();
    capa.classList.add("sale");
    document.documentElement.classList.remove("ea-activa");
    setTimeout(() => capa.remove(), 450);
  };
  const intentar = () => { if (termino && lista) cerrar(); };
  capa.addEventListener("click", cerrar);
  setTimeout(soltar, quieto ? 0 : falta(MOVIMIENTO));
  setTimeout(() => { termino = true; intentar(); }, quieto ? falta(1200) : falta(MOVIMIENTO + PAUSA));
  setTimeout(cerrar, falta(6000));

  return Object.assign(() => { lista = true; intentar(); }, { movimiento });
}
