import { useEffect, useState } from 'react'
import { UserPlus, Trash2, Mail } from 'lucide-react'
import { supabase, getAccessToken } from '../lib/supabase'
import { useEmpresa } from '../lib/EmpresaContext'
import { textoAlcance } from '../lib/permisos'
import Modal from '../components/Modal'

async function api(metodo, cuerpo, query = '') {
  const token = await getAccessToken()
  const res = await fetch(`/api/miembros${query}`, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(data.error || 'Error inesperado'), { codigo: data.codigo })
  return data
}

function generarClave() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  const v = Array.from({ length: 10 }, () => chars[Math.floor(Math.random() * chars.length)]).join('')
  return `${v}7` // garantiza al menos un numero
}

/** Equipo de la empresa actual: quien entra, con que rol y en que local. Crea la cuenta o asocia una que ya existe. */
export default function Miembros() {
  const { empresaActual } = useEmpresa()
  const [miembros, setMiembros] = useState(null)
  const [roles, setRoles] = useState([])
  const [locales, setLocales] = useState([])
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [abierto, setAbierto] = useState(false)
  const [email, setEmail] = useState('')
  const [rolId, setRolId] = useState('')
  const [localId, setLocalId] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [errorForm, setErrorForm] = useState('')
  const [pideDatos, setPideDatos] = useState(false) // la persona no tiene cuenta: se piden nombre y contrasena
  const [nombre, setNombre] = useState('')
  const [clave, setClave] = useState(generarClave())
  const [creado, setCreado] = useState(null)

  async function cargar() {
    if (!empresaActual) return
    try {
      const [m, r, l] = await Promise.all([
        api('GET', null, `?empresa_id=${empresaActual.id}`),
        supabase.from('roles').select('id, nombre').eq('empresa_id', empresaActual.id).order('nombre'),
        supabase.from('locales').select('id, nombre').eq('empresa_id', empresaActual.id).eq('activo', true).order('nombre'),
      ])
      if (r.error || l.error) throw new Error((r.error || l.error).message)
      setError(''); setMiembros(m.miembros); setRoles(r.data); setLocales(l.data)
    } catch (e) { setError(e.message) }
  }
  useEffect(() => { cargar() }, [empresaActual?.id])

  function cerrarForm() { setAbierto(false); setEmail(''); setRolId(''); setLocalId(''); setPideDatos(false); setNombre(''); setClave(generarClave()); setErrorForm('') }

  async function agregar(ev) {
    ev.preventDefault()
    setGuardando(true); setErrorForm('')
    try {
      const r = await api('POST', {
        empresa_id: empresaActual.id, email, rol_id: rolId, local_id: localId || undefined,
        nuevo: pideDatos ? { nombre, password: clave } : undefined,
      })
      if (pideDatos) setCreado({ nombre, email: email.trim().toLowerCase(), password: clave })
      else if (r.asociado) setAviso('Esa persona ya tenía cuenta: quedó asociada a esta empresa.')
      cerrarForm(); cargar()
    } catch (e) {
      if (e.codigo === 'SIN_CUENTA') setPideDatos(true)
      else setErrorForm(e.message)
    }
    setGuardando(false)
  }

  async function quitar(m) {
    if (!confirm(`¿Quitar el acceso de ${m.email || 'esta persona'} (${m.rol})?`)) return
    try { await api('DELETE', { empresa_id: empresaActual.id, id: m.id }); cargar() } catch (e) { setError(e.message) }
  }

  return (
    <div>
      <div className="pagina-cabecera">
        <h2>Equipo</h2>
        <button className="btn" onClick={() => setAbierto(true)}><UserPlus size={16} strokeWidth={2.4} /> Nuevo acceso</button>
      </div>
      <p className="pagina-sub">Quién entra a {empresaActual?.nombre || 'tu tienda'}, con qué rol y en qué local. Si la persona aún no tiene cuenta, se crea aquí mismo.</p>
      {error && <div className="aviso-error">{error}</div>}
      {aviso && <div className="aviso-ok" style={{ marginBottom: 16 }}>{aviso} <button className="chip" onClick={() => setAviso('')}>Cerrar</button></div>}
      {creado && (
        <div className="kpi-card" style={{ marginBottom: 20, borderColor: 'var(--green)' }}>
          <div className="label" style={{ color: 'var(--green)' }}>Acceso creado</div>
          <p style={{ margin: '10px 0 4px', fontSize: 14 }}>Compártele estos datos a <b>{creado.nombre}</b> (entra con correo y contraseña, y la puede cambiar en Mi perfil):</p>
          <p style={{ margin: '4px 0', fontSize: 14 }}><b>Correo:</b> {creado.email}</p>
          <p style={{ margin: '4px 0', fontSize: 14 }}><b>Contraseña:</b> {creado.password}</p>
          <button className="chip" style={{ marginTop: 8 }} onClick={() => setCreado(null)}>Cerrar</button>
        </div>
      )}

      <table className="table-cards">
        <thead><tr><th>Persona</th><th>Rol</th><th>Alcance</th><th></th></tr></thead>
        <tbody>
          {miembros === null && !error && <tr><td data-label="" colSpan={4} style={{ textAlign: 'center', color: 'var(--muted)' }}>Cargando…</td></tr>}
          {miembros?.map((m) => (
            <tr key={m.id}>
              <td data-label="Persona">
                <div>{m.nombre || '—'}</div>
                <div style={{ color: 'var(--muted)', fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}><Mail size={12} /> {m.email || 'sin correo'}</div>
              </td>
              <td data-label="Rol">{m.rol}</td>
              <td data-label="Alcance">{textoAlcance(m, locales)}</td>
              <td data-label="">
                {m.legado
                  ? <span style={{ color: 'var(--muted)', fontSize: 12 }}>Se gestiona en la base</span>
                  : <button className="chip" style={{ color: 'var(--red)' }} onClick={() => quitar(m)}><Trash2 size={13} /> Quitar</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {abierto && (
        <Modal title="Nuevo acceso" subtitle={pideDatos ? 'Esa persona aún no tiene cuenta: completa sus datos.' : 'Si ya tiene cuenta (aunque sea de otra tienda), se asocia.'} onClose={cerrarForm} width={440}>
          <form onSubmit={agregar} className="cuenta-form">
            <label>Correo
              <input className="input" type="email" required autoFocus value={email} onChange={(e) => { setEmail(e.target.value); setPideDatos(false) }} />
            </label>
            {pideDatos && (
              <>
                <label>Nombre completo
                  <input className="input" required maxLength={80} value={nombre} onChange={(e) => setNombre(e.target.value)} />
                </label>
                <label>Contraseña temporal
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input className="input" required minLength={8} value={clave} onChange={(e) => setClave(e.target.value)} />
                    <button type="button" className="chip" onClick={() => setClave(generarClave())}>Generar</button>
                  </div>
                </label>
              </>
            )}
            <label>Rol
              <select className="input" required value={rolId} onChange={(e) => setRolId(e.target.value)}>
                <option value="">Elige un rol…</option>
                {roles.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}
              </select>
            </label>
            <label>Alcance
              <select className="input" value={localId} onChange={(e) => setLocalId(e.target.value)}>
                <option value="">Toda la empresa</option>
                {locales.map((l) => <option key={l.id} value={l.id}>Solo {l.nombre}</option>)}
              </select>
            </label>
            {errorForm && <div className="aviso-error">{errorForm}</div>}
            <button className="btn" type="submit" disabled={guardando || !rolId}>{guardando ? 'Guardando…' : pideDatos ? 'Crear cuenta y dar acceso' : 'Dar acceso'}</button>
          </form>
        </Modal>
      )}
    </div>
  )
}
