// Piezas comunes de las secciones de Configuraciones (estructura de IDPOS, estilo del sistema).
import { X } from 'lucide-react'

export function Encabezado({ titulo, detalle, insignia, children }) {
  return (
    <header className="cfg-cabecera">
      <div>
        <h3 className="config-titulo">{titulo}{insignia}</h3>
        {detalle && <p className="config-detalle">{detalle}</p>}
      </div>
      {children && <div className="cfg-acciones">{children}</div>}
    </header>
  )
}

export function Pestanas({ opciones, valor, onCambio }) {
  return (
    <div className="tabs-simple cfg-tabs" role="tablist">
      {opciones.map(([id, nombre]) => (
        <button key={id} type="button" role="tab" aria-selected={valor === id} className={valor === id ? 'activo' : ''} onClick={() => onCambio(id)}>{nombre}</button>
      ))}
    </div>
  )
}

export function Interruptor({ valor, onCambio, etiqueta, disabled }) {
  return (
    <label className={`cfg-switch ${disabled ? 'deshabilitado' : ''}`} title={etiqueta}>
      <input type="checkbox" role="switch" checked={!!valor} disabled={disabled} onChange={(e) => onCambio(e.target.checked)} aria-label={etiqueta} />
      <i aria-hidden="true" />
    </label>
  )
}

export function PanelLateral({ onClose, acciones, children, titulo = 'Detalle' }) {
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer cfg-drawer" role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <div className="cfg-drawer-iconos">
          <button className="drawer-close" aria-label="Cerrar" onClick={onClose}><X size={16} /></button>
          <span>{acciones}</span>
        </div>
        {children}
      </aside>
    </div>
  )
}

export function Vacio({ children }) {
  return <p className="cfg-vacio">{children}</p>
}
