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
  if (!res.ok) throw new Error(data.error || 'Error inesperado')
  return data
}

export default function Miembros() {
  const { empresaActual } = useEmpresa()
  const [miembros, setMiembros] = useState(null)
  const [roles, setRoles] = useState([])
  const [locales, setLocales] = useState([])
  const [error, setError] = useState('')
  const [abierto, setAbierto] = useState(false)
  const [email, setEmail] = useState('')
  const [rolId, setRolId] = useState('')
  const [localId, setLocalId] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [errorForm, setErrorForm] = useState('')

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

  async function agregar(ev) {
    ev.preventDefault()
    setGuardando(true); setErrorForm('')
    try {
      await api('POST', { empresa_id: empresaActual.id, email, rol_id: rolId, local_id: localId || undefined })
      setAbierto(false); setEmail(''); setRolId(''); setLocalId('')
      cargar()
    } catch (e) { setErrorForm(e.message) }
    setGuardando(false)
  }

  async function quitar(m) {
    if (!confirm(`¿Quitar el acceso de ${m.email || 'esta persona'} (${m.rol})?`)) return
    try { await api('DELETE', { empresa_id: empresaActual.id, id: m.id }); cargar() } catch (e) { setError(e.message) }
  }

  return (
    <div>
      <div className="pagina-cabecera">
        <h2>Miembros</h2>
        <button className="btn" onClick={() => setAbierto(true)}><UserPlus size={16} strokeWidth={2.4} /> Dar acceso</button>
      </div>
      <p className="pagina-sub">Quién entra a {empresaActual?.nombre || 'la empresa'}, con qué rol y en qué local. Para crear una cuenta nueva usa Equipo.</p>
      {error && <div className="aviso-error">{error}</div>}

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
        <Modal title="Dar acceso" subtitle="La persona ya debe tener cuenta." onClose={() => setAbierto(false)} width={440}>
          <form onSubmit={agregar} className="cuenta-form">
            <label>Correo
              <input className="input" type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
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
            <button className="btn" type="submit" disabled={guardando || !rolId}>{guardando ? 'Guardando…' : 'Dar acceso'}</button>
          </form>
        </Modal>
      )}
    </div>
  )
}
