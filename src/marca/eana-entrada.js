// Animación de entrada de las apps EANA (fuente: eana-cloud/marca/entrada; se copia igual a cada app junto con
// eana-entrada.css). Uso:
//   const listo = entradaEana("pos", { fuentes: "/fuentes" });   // al empezar a cargar
//   listo();                                                      // cuando la app ya tiene sus datos
// Se cierra cuando terminó la animación y se leyó el nombre (~2,3 s) y la app está lista; tocar la salta; a los 6 s se cierra sí o sí.

const B = "#ffffff", N = "#ff7a59";
const SIMBOLOS = {
  cloud: `<g stroke="${B}" stroke-width="9" stroke-linecap="round"><path class="linea" d="M86 102 L48 70"/><path class="linea" d="M86 102 L124 70"/><path class="linea" d="M86 102 L48 136"/><path class="linea" d="M86 102 L124 136"/></g><circle class="nodo n1" cx="48" cy="70" r="11" fill="${B}"/><circle class="nodo n2" cx="124" cy="70" r="11" fill="${B}"/><circle class="nodo n3" cx="124" cy="136" r="11" fill="${B}"/><circle class="nodo n4" cx="48" cy="136" r="11" fill="${B}"/><circle class="centro" cx="86" cy="102" r="17" fill="${N}"/>`,
  pos: `<path class="papel" d="M54 56 H118 V146 l-8 -8 l-8 8 l-8 -8 l-8 8 l-8 -8 l-8 8 l-8 -8 l-8 8 Z" fill="${B}"/><g stroke="${N}" stroke-width="7" stroke-linecap="round"><path class="linea l1" d="M68 78 H104"/><path class="linea l2" d="M68 98 H104"/><path class="linea l3" d="M68 118 H90"/></g>`,
  cuentas: `<rect class="barra b1" x="42" y="108" width="24" height="36" rx="5" fill="${B}"/><rect class="barra b2" x="74" y="86" width="24" height="58" rx="5" fill="${B}"/><rect class="barra b3" x="106" y="60" width="24" height="84" rx="5" fill="${N}"/>`,
  personal: `<text class="j" x="88" y="102" text-anchor="end" dominant-baseline="central" font-family="EanaBungee" font-size="72" fill="${B}">J</text><text class="cc" x="86" y="102" text-anchor="start" dominant-baseline="central" font-family="EanaBungee" font-size="72" fill="${N}">C</text>`,
  barra: `<g class="grupo"><path class="cuerpo" d="M60 88 H112 L106 142 Q105 150 97 150 H75 Q67 150 66 142 Z" fill="${B}"/><path class="tapa" d="M70 64 H102 L108 84 H64 Z" fill="${B}"/><rect class="tapon" x="78" y="48" width="16" height="12" rx="4" fill="${N}"/></g>`,
};
const NOMBRES = { cloud: "CLOUD", pos: "POS", cuentas: "CUENTAS", personal: "PERSONAL", barra: "BARRA" };
// El nombre del producto termina de aparecer a los ~1,6 s; luego se deja quieto un momento para que se alcance a leer.
const DURACION = 1650, PAUSA = 650;

async function cargarFuentes(carpeta) {
  if (!carpeta || typeof FontFace === "undefined") return;
  const pedir = (nombre, archivo, peso) => {
    const f = new FontFace(nombre, `url(${carpeta}/${archivo})`, { weight: peso, display: "block" });
    document.fonts.add(f);
    return f.load();
  };
  await Promise.race([
    Promise.all([pedir("EanaBungee", "Bungee.woff2", "400"), pedir("EanaMono", "JetBrainsMono.woff2", "800")]),
    new Promise((r) => setTimeout(r, 700)), // sin fuentes a tiempo, igual arranca
  ]).catch(() => {});
}

/** Muestra la entrada de `producto` y devuelve la función que avisa que la app ya está lista. */
export function entradaEana(producto, { fuentes = "fuentes" } = {}) {
  if (!SIMBOLOS[producto] || typeof document === "undefined") return () => {};
  const capa = document.createElement("div");
  capa.className = "ea-capa";
  capa.setAttribute("aria-hidden", "true");
  capa.style.visibility = "hidden"; // se ve cuando cargan las fuentes, para que no salte la letra
  document.body.appendChild(capa);

  let termino = false, lista = false, cerrada = false;
  const cerrar = () => {
    if (cerrada) return;
    cerrada = true;
    capa.classList.add("sale");
    setTimeout(() => capa.remove(), 450);
  };
  const intentar = () => { if (termino && lista) cerrar(); };
  capa.addEventListener("click", cerrar);
  setTimeout(cerrar, 6000);

  cargarFuentes(fuentes).then(() => {
    if (cerrada) return;
    capa.innerHTML = `<div class="ea ea-${producto}"><svg viewBox="26 42 120 120" aria-hidden="true">${SIMBOLOS[producto]}</svg>` +
      `<div class="txt"><div class="nombre"><span>E</span><span>A</span><span>N</span><span>A</span></div>` +
      `<span class="prod">${NOMBRES[producto]}</span></div></div>`;
    capa.style.visibility = "";
    const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => { termino = true; intentar(); }, quieto ? 1200 : DURACION + PAUSA);
  });

  return () => { lista = true; intentar(); };
}
