// Marca de quien hizo el sistema (archivos en marca/ y public/marca/)

// Pie "Desarrollado por [JC]": texto e ícono en la misma línea, centrados entre sí
export function FirmaJeanca({ className = '' }) {
  return (
    <footer className={`pb-6 flex items-center justify-center gap-2 text-xs text-zinc-400 ${className}`}>
      Desarrollado por
      <img src="/marca/jeanca-icono-blanco-192.png" alt="Jeanca" width="26" height="26" className="w-[26px] h-[26px]" />
    </footer>
  )
}

// Logo del producto: ícono del ticket + EANA + POS (eana-cloud/marca). La tinta toma el color del texto.
export function LogoEanaPos({ className = '' }) {
  return (
    <span className={`inline-flex items-center gap-3 ${className}`} role="img" aria-label="EANA POS">
      <svg viewBox="26 42 120 120" className="h-[1.9em] w-[1.9em] shrink-0" aria-hidden="true">
        <path d="M54 56 H118 V146 l-8 -8 l-8 8 l-8 -8 l-8 8 l-8 -8 l-8 8 l-8 -8 l-8 8 Z" fill="currentColor" />
        <path d="M68 78 H104 M68 98 H104 M68 118 H90" stroke="#ff7a59" strokeWidth="7" strokeLinecap="round" />
      </svg>
      <span className="flex flex-col gap-[0.15em] text-left">
        <span style={{ fontFamily: 'JeancaBungee', lineHeight: 1 }} className="text-[1.35em]">EANA</span>
        <span style={{ fontFamily: 'JeancaMono', fontWeight: 800, letterSpacing: '0.14em' }} className="text-[0.62em] opacity-70">POS</span>
      </span>
    </span>
  )
}
