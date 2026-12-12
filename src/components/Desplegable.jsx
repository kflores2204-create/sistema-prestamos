// Menú desplegable simple: se cierra al hacer clic fuera, con Escape o al elegir una opción.
import { useEffect, useRef } from 'react'

export default function Desplegable({ onCerrar, children }) {
  const ref = useRef(null)
  const cerrar = useRef(onCerrar)
  cerrar.current = onCerrar
  useEffect(() => {
    const fuera = (e) => { if (ref.current && !ref.current.contains(e.target)) cerrar.current() }
    const esc = (e) => { if (e.key === 'Escape') cerrar.current() }
    const t = setTimeout(() => document.addEventListener('click', fuera))
    document.addEventListener('keydown', esc)
    return () => { clearTimeout(t); document.removeEventListener('click', fuera); document.removeEventListener('keydown', esc) }
  }, [])
  return <div ref={ref} className="prod-menu" role="menu" onClick={() => cerrar.current()}>{children}</div>
}
