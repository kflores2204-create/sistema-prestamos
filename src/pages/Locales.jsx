import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Store, Rocket, Check, Circle } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useEmpresa } from '../lib/EmpresaContext'
import { normalizarCodigo } from '../lib/permisos'
import { ETIQUETA_MODO, requisitosProduccion, mensajeError } from '../lib/estructuraLocal'
import Modal from '../components/Modal'

const COLUMNAS_BASE = 'id, nombre, codigo, activo'
const COLUMNAS_MODO = `${COLUMNAS_BASE}, modo, direccion_fiscal, ubigeo`

export default function Locales() {
  const { empresaActual } = useEmpresa()
  const [locales, setLocales] = useState(null)
  const [conteos, setConteos] = useState({})
  const [conModo, setConModo] = useState(true)
  const [error, setError] = useState('')
  const [abierto, setAbierto] = useState(false)
  const [nombre, setNombre] = useState('')
  const [codigo, setCodigo] = useState('')
  const [codigoManual, setCodigoManual] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [produccion, setProduccion] = useState(null)

  async function cargar() {
    if (!empresaActual) return
    // Si la base aun no tiene la migracion 0008 (modo demo/produccion), se cargan solo las columnas basicas.
    let r = await supabase.from('locales').select(COLUMNAS_MODO).eq('empresa_id', empresaActual.id).order('nombre')
    let modo = true
    if (r.error?.code === '42703') {
      modo = false
      r = await supabase.from('locales').select(COLUMNAS_BASE).eq('empresa_id', empresaActual.id).order('nombre')
    }
    if (r.error) { setError(`No se pudieron cargar los locales: ${r.error.message}`); return }
    setError(''); setConModo(modo); setLocales(r.data)
    if (modo) {
      const [cj, sr] = await Promise.all([
        supabase.from('cajas').select('local_id').eq('empresa_id', empresaActual.id).eq('activo', true),
        supabase.from('series_comprobante').select('local_id').eq('empresa_id', empresaActual.id).eq('activo', true),
      ])
      const contar = (filas) => (filas || []).reduce((m, f) => ({ ...m, [f.local_id]: (m[f.local_id] || 0) + 1 }), {})
      const c = contar(cj.data), s = contar(sr.data)
      setConteos(Object.fromEntries(r.data.map((l) => [l.id, { cajasActivas: c[l.id] || 0, seriesActivas: s[l.id] || 0 }])))
    }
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
      <p className="pagina-sub">
        Puntos de operación de {empresaActual?.nombre || 'la empresa'}: sede, discoteca, hotel… Cada local nuevo empieza en <strong>demo</strong>:
        configúralo y pruébalo, y cuando esté listo pásalo a producción.
      </p>
      {error && <div className="aviso-error">{error}</div>}

      <table className="table-cards">
        <thead><tr><th>Local</th><th>Código</th>{conModo && <th>Modo</th>}<th>Estado</th><th></th></tr></thead>
        <tbody>
          {locales === null && !error && <tr><td data-label="" colSpan={5} style={{ textAlign: 'center', color: 'var(--muted)' }}>Cargando…</td></tr>}
          {locales?.length === 0 && <tr><td data-label="" colSpan={5} style={{ textAlign: 'center', color: 'var(--muted)' }}>Aún no hay locales.</td></tr>}
          {locales?.map((l) => (
            <tr key={l.id}>
              <td data-label="Local"><span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Store size={15} /> <Link to={`/locales/${l.id}`}>{l.nombre}</Link></span></td>
              <td data-label="Código">{l.codigo}</td>
              {conModo && <td data-label="Modo"><span className={`badge ${l.modo === 'produccion' ? 'pagado' : 'en-proceso'}`}>{ETIQUETA_MODO[l.modo]}</span></td>}
              <td data-label="Estado"><span className={`badge ${l.activo ? 'pagado' : 'pendiente'}`}>{l.activo ? 'Activo' : 'Inactivo'}</span></td>
              <td data-label="">
                <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
                  <Link className="chip" to={`/locales/${l.id}`}>Estructura</Link>
                  {conModo && l.modo === 'demo' && <button className="chip" onClick={() => setProduccion(l)}><Rocket size={13} /> Pasar a producción</button>}
                  <button className="chip" onClick={() => alternarActivo(l)}>{l.activo ? 'Desactivar' : 'Activar'}</button>
                </span>
              </td>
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

      {produccion && (
        <PasarAProduccion
          local={produccion}
          conteo={conteos[produccion.id]}
          onClose={() => setProduccion(null)}
          onListo={() => { setProduccion(null); cargar() }}
        />
      )}
    </div>
  )
}

export function PasarAProduccion({ local, conteo, onClose, onListo }) {
  const [direccion, setDireccion] = useState(local.direccion_fiscal || '')
  const [ubigeo, setUbigeo] = useState(local.ubigeo || '')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const req = requisitosProduccion({ direccion_fiscal: direccion, ubigeo }, conteo)

  async function confirmar(ev) {
    ev.preventDefault()
    setGuardando(true); setError('')
    const guardar = await supabase.from('locales').update({ direccion_fiscal: direccion.trim(), ubigeo: ubigeo || null }).eq('id', local.id)
    if (guardar.error) { setGuardando(false); setError(mensajeError(guardar.error, 'editar este local')); return }
    const { error: e } = await supabase.rpc('pasar_a_produccion', { p_local: local.id })
    setGuardando(false)
    if (e) { setError(mensajeError(e, 'pasar este local a producción')); return }
    onListo()
  }

  return (
    <Modal title={`Pasar a producción: ${local.nombre}`} subtitle="Desde aquí el local podrá emitir comprobantes reales." onClose={onClose} width={480}>
      <form className="cuenta-form" onSubmit={confirmar}>
        <label>Dirección fiscal
          <input className="input" maxLength={200} value={direccion} onChange={(e) => setDireccion(e.target.value)} />
        </label>
        <label>Ubigeo (6 dígitos)
          <input className="input" inputMode="numeric" maxLength={6} value={ubigeo} onChange={(e) => setUbigeo(e.target.value.replace(/\D/g, ''))} />
        </label>
        <ul className="config-lista" aria-label="Requisitos">
          {req.lista.map((r) => (
            <li key={r.id} style={{ display: 'flex', gap: 8, alignItems: 'center', color: r.ok ? 'var(--green)' : 'var(--muted)' }}>
              {r.ok ? <Check size={15} /> : <Circle size={15} />} {r.texto}
            </li>
          ))}
        </ul>
        <p className="config-nota">Las cajas y series se crean en la pantalla de Estructura del local. Este paso no se puede deshacer desde la app.</p>
        {error && <div className="aviso-error">{error}</div>}
        <button className="btn" type="submit" disabled={guardando || !req.listo}>{guardando ? 'Pasando…' : 'Pasar a producción'}</button>
      </form>
    </Modal>
  )
}
