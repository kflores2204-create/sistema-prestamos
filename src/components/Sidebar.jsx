import { useEffect, useMemo, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { LogOut, ChevronDown, Search } from 'lucide-react'
import { signOut } from '../lib/supabase'
import { useEmpresa } from '../lib/EmpresaContext'
import { menuPara, filtrarMenu, paquetesActivos, hojaActiva } from '../modulos/registro'

function ConfirmModal({ titulo, mensaje, onCancelar, onConfirmar }) {
  return (
    <div className="modal-backdrop" onClick={onCancelar}>
      <div className="confirm-modal" onClick={(e) => e.stopPropagation()}>
        <h3>{titulo}</h3>
        <p>{mensaje}</p>
        <div className="confirm-modal-actions">
          <button className="btn secondary" onClick={onCancelar}>Cancelar</button>
          <button className="btn" style={{ background: 'var(--red-bg)', color: 'var(--red)' }} onClick={onConfirmar}>
            Cerrar sesion
          </button>
        </div>
      </div>
    </div>
  )
}

function UserProfile({ user }) {
  const meta = user?.user_metadata || {}
  const nombre = meta.full_name || meta.name || 'Usuario'
  const email = user?.email || ''
  const iniciales = nombre.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()

  return (
    <div className="user-profile">
      {meta.avatar_url
        ? <img className="user-profile-avatar" src={meta.avatar_url} alt={nombre} referrerPolicy="no-referrer" />
        : <div className="user-profile-avatar user-profile-avatar-fallback">{iniciales}</div>
      }
      <div className="user-profile-info">
        <div className="user-profile-name">{nombre}</div>
        <div className="user-profile-email">{email}</div>
      </div>
    </div>
  )
}

function SelectorEmpresa() {
  const { empresas, empresaActual, cambiarEmpresa } = useEmpresa()
  const [abierto, setAbierto] = useState(false)
  if (!empresaActual) return null
  if (empresas.length <= 1) {
    return <div className="empresa-actual">{empresaActual.nombre}</div>
  }
  // Lista desplegable DENTRO del panel del menu (empuja el contenido), no una ventana flotante del navegador
  return (
    <div className="empresa-selector">
      <button
        type="button" className="empresa-selector-boton"
        aria-haspopup="listbox" aria-expanded={abierto} onClick={() => setAbierto((a) => !a)}
      >
        <span className="empresa-selector-nombre">{empresaActual.nombre}</span>
        <ChevronDown size={16} className={`nav-chevron ${abierto ? 'open' : ''}`} />
      </button>
      {abierto && (
        <ul className="empresa-selector-lista" role="listbox" aria-label="Empresa">
          {empresas.map((e) => (
            <li key={e.id} role="option" aria-selected={e.id === empresaActual.id}>
              <button
                type="button" className={e.id === empresaActual.id ? 'activo' : ''}
                onClick={() => { cambiarEmpresa(e.id); setAbierto(false) }}
              >
                {e.nombre}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Enlace({ hoja, pathname, sub = false }) {
  const Icon = hoja.icono
  const activo = hojaActiva(hoja, pathname)
  return (
    <NavLink
      to={hoja.ruta}
      className={`nav-item ${sub ? 'nav-sub' : ''} ${activo ? 'active' : ''}`}
      aria-current={activo ? 'page' : undefined}
    >
      <span className="nav-item-icon"><Icon size={sub ? 16 : 18} strokeWidth={2} /></span>
      <span>{hoja.nombre}</span>
    </NavLink>
  )
}

function GrupoModulo({ modulo, pathname, abierto, onToggle }) {
  const Icon = modulo.icono
  const hijoActivo = modulo.submodulos.some((s) => hojaActiva(s, pathname))

  return (
    <div className="nav-group">
      <button
        type="button"
        className={`nav-item nav-group-head ${hijoActivo ? 'has-active' : ''}`}
        aria-expanded={abierto}
        onClick={onToggle}
      >
        <span className="nav-tile"><Icon size={18} strokeWidth={2} /></span>
        <span className="nav-group-title">{modulo.nombre}</span>
        <ChevronDown size={15} className={`nav-chevron ${abierto ? 'open' : ''}`} />
      </button>
      {abierto && (
        <div className="nav-sublist">
          {modulo.submodulos.map((s) => <Enlace key={s.id} hoja={s} pathname={pathname} sub />)}
        </div>
      )}
    </div>
  )
}

export default function Sidebar({ user, sidebarOpen, setSidebarOpen }) {
  const location = useLocation()
  const { empresaActual } = useEmpresa()
  const [confirmando, setConfirmando] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const [abierto, setAbierto] = useState(null) // un modulo desplegado a la vez

  // cierra el menu automaticamente al navegar (comportamiento esperado en celular)
  useEffect(() => { setSidebarOpen(false) }, [location.pathname])

  const menu = useMemo(
    () => menuPara({ rol: empresaActual?.rol ?? null, paquetes: paquetesActivos(empresaActual) }),
    [empresaActual],
  )

  const visible = useMemo(() => filtrarMenu(menu, busqueda), [menu, busqueda])
  const buscando = busqueda.trim() !== ''

  // al navegar a una pantalla, se despliega su modulo
  useEffect(() => {
    const m = menu.flatMap((a) => a.modulos).find((x) => x.submodulos?.some((sm) => hojaActiva(sm, location.pathname)))
    if (m) setAbierto(m.id)
  }, [location.pathname, menu])

  return (
    <>
      {sidebarOpen && <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar no-print ${sidebarOpen ? 'sidebar-open' : ''}`}>
        <h1 className="sidebar-brand">
          <img src="/icon-mark.png" alt="" className="sidebar-brand-icon" />
          Sistema de Prestamos
        </h1>
        <SelectorEmpresa />
        <div className="nav-search">
          <Search size={16} />
          <input
            type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar módulo" aria-label="Buscar módulo"
          />
        </div>
        <nav aria-label="Principal">
          {buscando && visible.length === 0 && <div className="nav-vacio">Sin resultados</div>}
          {visible.map(({ area, modulos }) => (
            <div key={area.id} className="nav-area">
              <div className="nav-area-title">{area.nombre}</div>
              {modulos.map((m) => (
                m.submodulos
                  ? <GrupoModulo
                      key={m.id} modulo={m} pathname={location.pathname}
                      abierto={buscando || abierto === m.id}
                      onToggle={() => setAbierto((a) => (a === m.id ? null : m.id))}
                    />
                  : <Enlace key={m.id} hoja={m} pathname={location.pathname} />
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-footer">
          <UserProfile user={user} />
          <button className="btn secondary" style={{ width: '100%' }} onClick={() => setConfirmando(true)}>
            <LogOut size={16} strokeWidth={2.4} />
            Cerrar sesion
          </button>
        </div>
      </aside>
      {confirmando && (
        <ConfirmModal
          titulo="Cerrar sesion"
          mensaje="¿Estas seguro que deseas cerrar sesion?"
          onCancelar={() => setConfirmando(false)}
          onConfirmar={signOut}
        />
      )}
    </>
  )
}
