import { useEffect, useState, useCallback } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Plus } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useEmpresa } from '../lib/EmpresaContext'
import Modal from '../components/Modal'
import {
  CANALES_VENTA, TIPOS_ORDEN, TIPOS_SERIE, ETIQUETA_MODO, nombreTipoSerie, nombreCanal, nombreTipoOrden,
  normalizarSerie, validarSerie, formatearComprobante, alternarEnLista, validarZona, mensajeError,
} from '../lib/estructuraLocal'

const PESTANAS = [
  { id: 'pisos', nombre: 'Pisos' },
  { id: 'zonas', nombre: 'Zonas de trabajo' },
  { id: 'cajas', nombre: 'Cajas' },
  { id: 'series', nombre: 'Series' },
  { id: 'componentes', nombre: 'Componentes' },
]

function Estado({ activo }) {
  return <span className={`badge ${activo ? 'pagado' : 'pendiente'}`}>{activo ? 'Activo' : 'Inactivo'}</span>
}

function Vacio({ cargando, columnas, texto }) {
  return <tr><td data-label="" colSpan={columnas} style={{ textAlign: 'center', color: 'var(--muted)' }}>{cargando ? 'Cargando…' : texto}</td></tr>
}

export default function LocalEstructura() {
  const { id: localId } = useParams()
  const { empresaActual } = useEmpresa()
  const [pestana, setPestana] = useState('pisos')
  const [local, setLocal] = useState(null)
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const [modal, setModal] = useState(null)

  const cargar = useCallback(async () => {
    if (!empresaActual) return
    const filtro = (t) => supabase.from(t).select('*').eq('local_id', localId)
    const [l, p, z, c, s, co] = await Promise.all([
      supabase.from('locales').select('id, nombre, codigo, modo').eq('id', localId).maybeSingle(),
      filtro('pisos').order('orden'),
      filtro('zonas_trabajo').order('orden'),
      filtro('cajas').order('nombre'),
      filtro('series_comprobante').order('tipo').order('serie'),
      filtro('componentes').order('orden').order('nombre'),
    ])
    const fallo = [l, p, z, c, s].find((r) => r.error)
    if (fallo) { setError(`No se pudo cargar: ${fallo.error.message}`); return }
    setError('')
    setLocal(l.data)
    setDatos({ pisos: p.data, zonas: z.data, cajas: c.data, series: s.data, componentes: co.data || [] })
  }, [empresaActual, localId])
  useEffect(() => { cargar() }, [cargar])

  async function guardar(tabla, fila, cerrarModal = true) {
    setError('')
    const { error: e } = await supabase.from(tabla).insert({ empresa_id: empresaActual.id, local_id: localId, ...fila })
    if (e) { setError(mensajeError(e, 'crear este registro')); return false }
    if (cerrarModal) setModal(null)
    cargar()
    return true
  }

  async function guardarVarios(filas) {
    setError('')
    const { error: e } = await supabase.from('componentes').insert(filas.map((f) => ({ empresa_id: empresaActual.id, local_id: localId, ...f })))
    if (e) { setError(e.code === '23505' ? 'Ya existe un componente con ese nombre en la zona.' : mensajeError(e, 'crear los componentes')); return false }
    cargar(); return true
  }

  async function alternar(tabla, fila) {
    const { error: e } = await supabase.from(tabla).update({ activo: !fila.activo }).eq('id', fila.id)
    if (e) setError(mensajeError(e, 'cambiar este registro'))
    else cargar()
  }

  const cargando = datos === null && !error
  const cajaNombre = (id) => datos?.cajas.find((c) => c.id === id)?.nombre || '—'
  const pisoNombre = (id) => datos?.pisos.find((p) => p.id === id)?.nombre || '—'

  return (
    <div>
      <Link to="/configuracion?seccion=sucursales" className="chip" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 12 }}>
        <ArrowLeft size={14} /> Sucursales
      </Link>
      <div className="pagina-cabecera">
        <h2>Configuración de local{local?.nombre ? ` · ${local.nombre}` : ''}</h2>
        {local?.modo && <span className={`badge ${local.modo === 'produccion' ? 'pagado' : 'en-proceso'}`}>{ETIQUETA_MODO[local.modo]}</span>}
      </div>
      <p className="pagina-sub">Define la estructura de pisos, zonas de trabajo, cajas, series y componentes (mesas, taburetes, habitaciones).</p>
      {error && <div className="aviso-error">{error}</div>}

      <div className="tabs-simple" role="tablist">
        {PESTANAS.map((p) => (
          <button key={p.id} role="tab" aria-selected={pestana === p.id} className={pestana === p.id ? 'activo' : ''} onClick={() => setPestana(p.id)}>{p.nombre}</button>
        ))}
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}>
        <button className="btn" onClick={() => setModal(pestana)}><Plus size={16} strokeWidth={2.4} /> Nuevo</button>
      </div>

      {pestana === 'pisos' && (
        <table className="table-cards">
          <thead><tr><th>Piso</th><th>Orden</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {(cargando || datos?.pisos.length === 0) && <Vacio cargando={cargando} columnas={4} texto="Aún no hay pisos." />}
            {datos?.pisos.map((p) => (
              <tr key={p.id}>
                <td data-label="Piso">{p.nombre}</td><td data-label="Orden">{p.orden}</td>
                <td data-label="Estado"><Estado activo={p.activo} /></td>
                <td data-label=""><button className="chip" onClick={() => alternar('pisos', p)}>{p.activo ? 'Desactivar' : 'Activar'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {pestana === 'zonas' && (
        <table className="table-cards">
          <thead><tr><th>Zona</th><th>Piso</th><th>Caja</th><th>Canales</th><th>Tipos de orden</th><th>Capacidad</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {(cargando || datos?.zonas.length === 0) && <Vacio cargando={cargando} columnas={8} texto="Aún no hay zonas de trabajo." />}
            {datos?.zonas.map((z) => (
              <tr key={z.id}>
                <td data-label="Zona">{z.nombre}</td>
                <td data-label="Piso">{pisoNombre(z.piso_id)}</td>
                <td data-label="Caja">{cajaNombre(z.caja_id)}</td>
                <td data-label="Canales">{z.canales_venta.map(nombreCanal).join(', ') || '—'}</td>
                <td data-label="Tipos de orden">{z.tipos_orden.map(nombreTipoOrden).join(', ') || '—'}</td>
                <td data-label="Capacidad">{z.capacidad}</td>
                <td data-label="Estado"><Estado activo={z.activo} /></td>
                <td data-label=""><button className="chip" onClick={() => alternar('zonas_trabajo', z)}>{z.activo ? 'Desactivar' : 'Activar'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {pestana === 'cajas' && (
        <table className="table-cards">
          <thead><tr><th>Caja</th><th>Caja ciega</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {(cargando || datos?.cajas.length === 0) && <Vacio cargando={cargando} columnas={4} texto="Aún no hay cajas." />}
            {datos?.cajas.map((c) => (
              <tr key={c.id}>
                <td data-label="Caja">{c.nombre}</td><td data-label="Caja ciega">{c.caja_ciega ? 'Sí' : 'No'}</td>
                <td data-label="Estado"><Estado activo={c.activo} /></td>
                <td data-label=""><button className="chip" onClick={() => alternar('cajas', c)}>{c.activo ? 'Desactivar' : 'Activar'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {pestana === 'series' && (
        <table className="table-cards">
          <thead><tr><th>Tipo</th><th>Serie</th><th>Caja</th><th>Último emitido</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {(cargando || datos?.series.length === 0) && <Vacio cargando={cargando} columnas={6} texto="Aún no hay series." />}
            {datos?.series.map((s) => (
              <tr key={s.id}>
                <td data-label="Tipo">{nombreTipoSerie(s.tipo)}</td><td data-label="Serie">{s.serie}</td>
                <td data-label="Caja">{s.caja_id ? cajaNombre(s.caja_id) : 'Todo el local'}</td>
                <td data-label="Último emitido">{s.ultimo_correlativo ? formatearComprobante(s.serie, s.ultimo_correlativo) : 'Sin emitir'}</td>
                <td data-label="Estado"><Estado activo={s.activo} /></td>
                <td data-label=""><button className="chip" onClick={() => alternar('series_comprobante', s)}>{s.activo ? 'Desactivar' : 'Activar'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {pestana === 'series' && local?.modo === 'demo' && (
        <p className="config-nota">Este local está en modo demo: puedes configurar las series, pero no se emiten comprobantes reales hasta pasarlo a producción.</p>
      )}

      {pestana === 'componentes' && (
        <table className="table-cards">
          <thead><tr><th>Componente</th><th>Zona de trabajo</th><th>Tipo</th><th>Capacidad</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {(cargando || datos?.componentes.length === 0) && <Vacio cargando={cargando} columnas={6} texto="Aún no hay componentes. Crea las mesas de cada zona." />}
            {datos?.componentes.map((m) => (
              <tr key={m.id}>
                <td data-label="Componente">{m.nombre}</td>
                <td data-label="Zona de trabajo">{datos.zonas.find((z) => z.id === m.zona_id)?.nombre || '—'}</td>
                <td data-label="Tipo">{TIPOS_COMPONENTE.find(([v]) => v === m.tipo)?.[1] || m.tipo}</td>
                <td data-label="Capacidad">{m.capacidad}</td>
                <td data-label="Estado"><Estado activo={m.activo} /></td>
                <td data-label=""><button className="chip" onClick={() => alternar('componentes', m)}>{m.activo ? 'Desactivar' : 'Activar'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {modal === 'componentes' && <FormComponentes zonas={(datos?.zonas || []).filter((z) => z.activo)} existentes={datos?.componentes || []}
        onGuardar={async (filas) => { const ok = await guardarVarios(filas); if (ok) setModal(null) }} onClose={() => setModal(null)} />}
      {modal === 'pisos' && <FormPiso onGuardar={(f) => guardar('pisos', f)} onClose={() => setModal(null)} />}
      {modal === 'cajas' && <FormCaja onGuardar={(f) => guardar('cajas', f)} onClose={() => setModal(null)} />}
      {modal === 'zonas' && <FormZona pisos={datos?.pisos || []} cajas={datos?.cajas || []} onGuardar={(f) => guardar('zonas_trabajo', f)} onClose={() => setModal(null)} />}
      {modal === 'series' && <FormSerie cajas={datos?.cajas || []} onGuardar={(f) => guardar('series_comprobante', f)} onClose={() => setModal(null)} />}
    </div>
  )
}

const TIPOS_COMPONENTE = [['mesa', 'Mesa'], ['taburete', 'Taburete'], ['habitacion', 'Habitación'], ['otro', 'Otro']]

// Crea uno o varios componentes: prefijo + desde/hasta (SP 01 … SP 16)
function FormComponentes({ zonas, existentes, onGuardar, onClose }) {
  const [f, setF] = useState({ zona_id: zonas[0]?.id || '', tipo: 'mesa', prefijo: 'M', desde: 1, hasta: 10, capacidad: 4 })
  const [aviso, setAviso] = useState('')
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  const desde = Number(f.desde); const hasta = Number(f.hasta)
  const nombres = Number.isInteger(desde) && Number.isInteger(hasta) && hasta >= desde && hasta - desde < 100
    ? Array.from({ length: hasta - desde + 1 }, (_, i) => `${f.prefijo.trim().toUpperCase()} ${String(desde + i).padStart(2, '0')}`.trim()) : []
  async function enviar(e) {
    e.preventDefault()
    if (!f.zona_id) return setAviso('Elige la zona de trabajo.')
    if (!nombres.length) return setAviso('Revisa el rango (máximo 100 por vez).')
    const ya = new Set(existentes.filter((x) => x.zona_id === f.zona_id).map((x) => x.nombre))
    const nuevos = nombres.filter((n) => !ya.has(n))
    if (!nuevos.length) return setAviso('Esos componentes ya existen en la zona.')
    const cap = Math.max(1, Math.min(99, Number(f.capacidad) || 1))
    await onGuardar(nuevos.map((nombre, i) => ({ zona_id: f.zona_id, nombre, tipo: f.tipo, capacidad: cap, orden: desde + i })))
  }
  return (
    <Modal title="Nuevos componentes" subtitle="Mesas, taburetes o habitaciones de una zona de trabajo." onClose={onClose} width={480}>
      {!zonas.length ? <p className="pagina-sub">Primero crea una zona de trabajo.</p> : (
        <form className="cuenta-form" onSubmit={enviar}>
          <label>Zona de trabajo<select className="input" value={f.zona_id} onChange={(e) => set('zona_id', e.target.value)}>{zonas.map((z) => <option key={z.id} value={z.id}>{z.nombre}</option>)}</select></label>
          <label>Tipo<select className="input" value={f.tipo} onChange={(e) => set('tipo', e.target.value)}>{TIPOS_COMPONENTE.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
          <div className="grid-2">
            <label>Prefijo<input className="input" maxLength={10} value={f.prefijo} onChange={(e) => set('prefijo', e.target.value)} /></label>
            <label>Capacidad (personas)<input className="input" type="number" min={1} max={99} value={f.capacidad} onChange={(e) => set('capacidad', e.target.value)} /></label>
            <label>Desde<input className="input" type="number" min={0} value={f.desde} onChange={(e) => set('desde', e.target.value)} /></label>
            <label>Hasta<input className="input" type="number" min={0} value={f.hasta} onChange={(e) => set('hasta', e.target.value)} /></label>
          </div>
          {nombres.length > 0 && <p className="config-nota" style={{ margin: 0 }}>Se crearán: {nombres.slice(0, 6).join(', ')}{nombres.length > 6 ? ` … ${nombres[nombres.length - 1]}` : ''} ({nombres.length})</p>}
          {aviso && <div className="aviso-error">{aviso}</div>}
          <button className="btn">Crear</button>
        </form>
      )}
    </Modal>
  )
}

function useEnvio(onGuardar) {
  const [guardando, setGuardando] = useState(false)
  const [aviso, setAviso] = useState('')
  async function enviar(ev, fila, validacion = '') {
    ev.preventDefault()
    if (validacion) { setAviso(validacion); return }
    setAviso(''); setGuardando(true)
    await onGuardar(fila)
    setGuardando(false)
  }
  return { guardando, aviso, enviar }
}

function FormPiso({ onGuardar, onClose }) {
  const [nombre, setNombre] = useState('')
  const [orden, setOrden] = useState(1)
  const { guardando, aviso, enviar } = useEnvio(onGuardar)
  return (
    <Modal title="Nuevo piso" onClose={onClose} width={420}>
      <form className="cuenta-form" onSubmit={(e) => enviar(e, { nombre: nombre.trim(), orden: Number(orden) }, nombre.trim() ? '' : 'Escribe el nombre del piso.')}>
        <label>Nombre<input className="input" autoFocus maxLength={60} value={nombre} onChange={(e) => setNombre(e.target.value)} /></label>
        <label>Orden<input className="input" type="number" min={0} value={orden} onChange={(e) => setOrden(e.target.value)} /></label>
        {aviso && <div className="aviso-error">{aviso}</div>}
        <button className="btn" type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Crear piso'}</button>
      </form>
    </Modal>
  )
}

function FormCaja({ onGuardar, onClose }) {
  const [nombre, setNombre] = useState('')
  const [ciega, setCiega] = useState(false)
  const { guardando, aviso, enviar } = useEnvio(onGuardar)
  return (
    <Modal title="Nueva caja" onClose={onClose} width={420}>
      <form className="cuenta-form" onSubmit={(e) => enviar(e, { nombre: nombre.trim(), caja_ciega: ciega }, nombre.trim() ? '' : 'Escribe el nombre de la caja.')}>
        <label>Nombre<input className="input" autoFocus maxLength={60} value={nombre} onChange={(e) => setNombre(e.target.value)} /></label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="checkbox" checked={ciega} onChange={(e) => setCiega(e.target.checked)} /> Caja ciega (el cajero no ve el monto esperado al cerrar)
        </label>
        {aviso && <div className="aviso-error">{aviso}</div>}
        <button className="btn" type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Crear caja'}</button>
      </form>
    </Modal>
  )
}

function FormZona({ pisos, cajas, onGuardar, onClose }) {
  const [f, setF] = useState({ nombre: '', piso_id: '', caja_id: '', orden: 1, capacidad: 0, canales_venta: [], tipos_orden: [] })
  const { guardando, aviso, enviar } = useEnvio(onGuardar)
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  const fila = { ...f, nombre: f.nombre.trim(), piso_id: f.piso_id || null, caja_id: f.caja_id || null, orden: Number(f.orden), capacidad: Number(f.capacidad) }
  return (
    <Modal title="Nueva zona de trabajo" onClose={onClose} width={520}>
      <form className="cuenta-form" onSubmit={(e) => enviar(e, fila, validarZona(f))}>
        <label>Nombre<input className="input" autoFocus maxLength={60} value={f.nombre} onChange={(e) => set('nombre', e.target.value)} /></label>
        <label>Piso
          <select className="input" value={f.piso_id} onChange={(e) => set('piso_id', e.target.value)}>
            <option value="">Sin piso</option>{pisos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        </label>
        <label>Caja
          <select className="input" value={f.caja_id} onChange={(e) => set('caja_id', e.target.value)}>
            <option value="">Sin caja asignada</option>{cajas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </label>
        <label>Orden<input className="input" type="number" min={0} value={f.orden} onChange={(e) => set('orden', e.target.value)} /></label>
        <label>Capacidad (personas)<input className="input" type="number" min={0} value={f.capacidad} onChange={(e) => set('capacidad', e.target.value)} /></label>
        <fieldset style={{ border: 0, padding: 0 }}>
          <legend>Canales de venta</legend>
          {CANALES_VENTA.map((c) => (
            <label key={c.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={f.canales_venta.includes(c.id)} onChange={() => set('canales_venta', alternarEnLista(f.canales_venta, c.id))} /> {c.nombre}
            </label>
          ))}
        </fieldset>
        <fieldset style={{ border: 0, padding: 0 }}>
          <legend>Tipos de orden</legend>
          {TIPOS_ORDEN.map((t) => (
            <label key={t.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={f.tipos_orden.includes(t.id)} onChange={() => set('tipos_orden', alternarEnLista(f.tipos_orden, t.id))} /> {t.nombre}
            </label>
          ))}
        </fieldset>
        {aviso && <div className="aviso-error">{aviso}</div>}
        <button className="btn" type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Crear zona'}</button>
      </form>
    </Modal>
  )
}

function FormSerie({ cajas, onGuardar, onClose }) {
  const [tipo, setTipo] = useState('boleta')
  const [serie, setSerie] = useState('')
  const [cajaId, setCajaId] = useState('')
  const { guardando, aviso, enviar } = useEnvio(onGuardar)
  return (
    <Modal title="Nueva serie de comprobantes" onClose={onClose} width={440}>
      <form className="cuenta-form" onSubmit={(e) => enviar(e, { tipo, serie, caja_id: cajaId || null }, validarSerie(tipo, serie))}>
        <label>Tipo
          <select className="input" value={tipo} onChange={(e) => setTipo(e.target.value)}>
            {TIPOS_SERIE.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
          </select>
        </label>
        <label>Serie
          <input className="input" autoFocus placeholder="F011" value={serie} onChange={(e) => setSerie(normalizarSerie(e.target.value))} />
        </label>
        <label>Caja
          <select className="input" value={cajaId} onChange={(e) => setCajaId(e.target.value)}>
            <option value="">Todo el local</option>{cajas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </label>
        {aviso && <div className="aviso-error">{aviso}</div>}
        <button className="btn" type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Crear serie'}</button>
      </form>
    </Modal>
  )
}
