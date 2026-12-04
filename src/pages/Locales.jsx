import { useEffect, useState } from 'react'
import { Plus, Store } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useEmpresa } from '../lib/EmpresaContext'
import { normalizarCodigo } from '../lib/permisos'
import Modal from '../components/Modal'

export default function Locales() {
  const { empresaActual } = useEmpresa()
  const [locales, setLocales] = useState(null)
  const [error, setError] = useState('')
  const [abierto, setAbierto] = useState(false)
  const [nombre, setNombre] = useState('')
  const [codigo, setCodigo] = useState('')
  const [codigoManual, setCodigoManual] = useState(false)
  const [guardando, setGuardando] = useState(false)

  async function cargar() {
    if (!empresaActual) return
    const { data, error: e } = await supabase.from('locales').select('id, nombre, codigo, activo').eq('empresa_id', empresaActual.id).order('nombre')
    if (e) setError(`No se pudieron cargar los locales: ${e.message}`)
    else { setError(''); setLocales(data) }
  }
  useEffect(() => { cargar() }, [empresaActual?.id])

  function cerrar() { setAbierto(false); setNombre(''); setCodigo(''); setCodigoManual(false) }

  async function crear(ev) {
    ev.preventDefault()
    setGuardando(true); setError('')
    const { error: e } = await supabase.from('locales').insert({ empresa_id: empresaActual.id, nombre: nombre.trim(), codigo })
    setGuardando(false)
    if (e) {
      setError(e.code === '23505' ? 'Ya existe un local con ese código.' : e.code === '42501' ? 'No tienes permiso para crear locales.' : e.message)
      return
    }
    cerrar(); cargar()
  }

  async function alternarActivo(l) {
    const { error: e } = await supabase.from('locales').update({ activo: !l.activo }).eq('id', l.id)
    if (e) setError(e.code === '42501' ? 'No tienes permiso para cambiar locales.' : e.message)
    else cargar()
  }

  return (
    <div>
      <div className="pagina-cabecera">
        <h2>Locales</h2>
        <button className="btn" onClick={() => setAbierto(true)}><Plus size={16} strokeWidth={2.4} /> Nuevo local</button>
      </div>
      <p className="pagina-sub">Puntos de operación de {empresaActual?.nombre || 'la empresa'}: sede, discoteca, hotel… Cada local tendrá sus cajas, almacenes e impresoras.</p>
      {error && <div className="aviso-error">{error}</div>}

      <table className="table-cards">
        <thead><tr><th>Local</th><th>Código</th><th>Estado</th><th></th></tr></thead>
        <tbody>
          {locales === null && !error && <tr><td data-label="" colSpan={4} style={{ textAlign: 'center', color: 'var(--muted)' }}>Cargando…</td></tr>}
          {locales?.length === 0 && <tr><td data-label="" colSpan={4} style={{ textAlign: 'center', color: 'var(--muted)' }}>Aún no hay locales.</td></tr>}
          {locales?.map((l) => (
            <tr key={l.id}>
              <td data-label="Local"><span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Store size={15} /> {l.nombre}</span></td>
              <td data-label="Código">{l.codigo}</td>
              <td data-label="Estado"><span className={`badge ${l.activo ? 'pagado' : 'pendiente'}`}>{l.activo ? 'Activo' : 'Inactivo'}</span></td>
              <td data-label=""><button className="chip" onClick={() => alternarActivo(l)}>{l.activo ? 'Desactivar' : 'Activar'}</button></td>
            </tr>
          ))}
        </tbody>
      </table>

      {abierto && (
        <Modal title="Nuevo local" onClose={cerrar} width={420}>
          <form onSubmit={crear} className="cuenta-form">
            <label>Nombre
              <input className="input" required autoFocus value={nombre} maxLength={60}
                onChange={(e) => { setNombre(e.target.value); if (!codigoManual) setCodigo(normalizarCodigo(e.target.value)) }} />
            </label>
            <label>Código
              <input className="input" required value={codigo} maxLength={20}
                onChange={(e) => { setCodigoManual(true); setCodigo(normalizarCodigo(e.target.value)) }} />
            </label>
            <button className="btn" type="submit" disabled={guardando || !nombre.trim() || !codigo}>{guardando ? 'Guardando…' : 'Crear local'}</button>
          </form>
        </Modal>
      )}
    </div>
  )
}
