// Sucursales: tarjetas con estado (abierta/cerrada según el turno), panel con Detalles y Horarios,
// y edición con datos generales, zonas de trabajo y horarios de atención (todo funcional).
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Search, Pencil, Trash2, X, LayoutGrid, Rocket } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import Modal from '../../components/Modal'
import { Encabezado, Pestanas, Interruptor, PanelLateral, Vacio } from './comun'
import { mensajeError } from '../../lib/estructuraLocal'
import { normalizarCodigo } from '../../lib/permisos'
import { validarHorarioAtencion } from '../../lib/configuracion'
import { DIAS } from '../../lib/reservas'
import { PasarAProduccion } from '../Locales'

const COLS = 'id, nombre, codigo, activo, modo, direccion_fiscal, ubigeo, distrito, telefono, correo, creado_en'

export default function Sucursales({ empresa, onLocales }) {
  const [locales, setLocales] = useState(null)
  const [zonas, setZonas] = useState([])
  const [abiertos, setAbiertos] = useState({})
  const [texto, setTexto] = useState('')
  const [sel, setSel] = useState(null)
  const [editar, setEditar] = useState(null)
  const [error, setError] = useState('')

  const cargar = useCallback(async () => {
    const [l, z, t] = await Promise.all([
      supabase.from('locales').select(COLS).eq('empresa_id', empresa.id).order('nombre'),
      supabase.from('zonas_trabajo').select('id, local_id, nombre, activo, orden').eq('empresa_id', empresa.id).order('orden').order('nombre'),
      supabase.from('local_turnos').select('local_id, inicio, fin, cerrado_en').eq('empresa_id', empresa.id).is('cerrado_en', null).gt('fin', new Date().toISOString()),
    ])
    if (l.error) { setError(mensajeError(l.error, 'ver las sucursales')); setLocales([]); return }
    const ahora = new Date()
    setAbiertos(Object.fromEntries((t.data || []).filter((x) => new Date(x.inicio) <= ahora).map((x) => [x.local_id, true])))
    setLocales(l.data); setZonas(z.data || [])
    setSel((s) => (s ? l.data.find((x) => x.id === s.id) || null : s))
    onLocales?.()
  }, [empresa.id, onLocales])
  useEffect(() => { cargar() }, [cargar])

  const q = texto.trim().toLowerCase()
  const zonasDe = (id) => zonas.filter((z) => z.local_id === id && z.activo)
  const lista = (locales || []).filter((l) => !q || l.nombre.toLowerCase().includes(q) || zonasDe(l.id).some((z) => z.nombre.toLowerCase().includes(q)))

  async function alternarActivo(l, v) {
    const { error: e } = await supabase.from('locales').update({ activo: v }).eq('id', l.id)
    if (e) setError(mensajeError(e, 'cambiar la sucursal')); else cargar()
  }

  return (
    <section>
      <Encabezado titulo="Sucursales" detalle="Crea y configura las sucursales de tu empresa.">
        <button className="btn" onClick={() => setEditar({})}><Plus size={16} /> Agregar</button>
      </Encabezado>
      <div className="search-box cfg-buscar"><Search size={16} aria-hidden="true" />
        <input className="input" placeholder="Busca sucursales por nombre o zona de trabajo" value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Buscar sucursal" />
      </div>
      {error && <div className="aviso-error">{error}</div>}
      {locales === null ? <Vacio>Cargando…</Vacio> : !lista.length ? <Vacio>{q ? 'Ninguna sucursal coincide.' : 'Aún no hay sucursales.'}</Vacio> : (
        <div className="cfg-sucursales">
          {lista.map((l) => {
            const zs = zonasDe(l.id)
            return (
              <button key={l.id} className={`cfg-sucursal ${l.activo ? '' : 'inactiva'}`} onClick={() => setSel(l)}>
                <span className="cfg-sucursal-cab">
                  <strong>{l.nombre}</strong>
                  <span className={`badge ${!l.activo ? 'atrasado' : abiertos[l.id] ? 'pagado' : 'pendiente'}`}>{!l.activo ? 'Inactiva' : abiertos[l.id] ? 'Abierta' : 'Cerrada'}</span>
                  <small>{l.direccion_fiscal || 'Sin dirección'}</small>
                </span>
                <span className="cfg-sucursal-pie"><small>Zonas de trabajo</small>{zs.length ? `${zs[0].nombre.toUpperCase()}${zs.length > 1 ? ` +${zs.length - 1}` : ''}` : '—'}</span>
              </button>
            )
          })}
        </div>
      )}
      {sel && (
        <DetalleSucursal local={sel} zonas={zonasDe(sel.id)} abierta={!!abiertos[sel.id]} onClose={() => setSel(null)}
          onEditar={() => setEditar(sel)} onActivo={(v) => alternarActivo(sel, v)} onCambio={cargar} />
      )}
      {editar && <EditarSucursal empresa={empresa} local={editar.id ? editar : null} zonas={editar.id ? zonas.filter((z) => z.local_id === editar.id) : []}
        onClose={() => setEditar(null)} onListo={() => { setEditar(null); cargar() }} />}
    </section>
  )
}

function DetalleSucursal({ local, zonas, abierta, onClose, onEditar, onActivo, onCambio }) {
  const [tab, setTab] = useState('detalles')
  const [produccion, setProduccion] = useState(null)
  async function abrirProduccion() {
    const [c, se] = await Promise.all([
      supabase.from('cajas').select('id', { count: 'exact', head: true }).eq('local_id', local.id).eq('activo', true),
      supabase.from('series_comprobante').select('id', { count: 'exact', head: true }).eq('local_id', local.id).eq('activo', true),
    ])
    setProduccion({ cajasActivas: c.count || 0, seriesActivas: se.count || 0 })
  }
  const creado = new Date(local.creado_en).toLocaleString('es-PE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Lima' })
  return (
    <PanelLateral titulo={local.nombre} onClose={onClose} acciones={<>
      <button className="icono-boton" aria-label="Editar sucursal" title="Editar" onClick={onEditar}><Pencil size={17} /></button>
      <button className="icono-boton" aria-label="Desactivar sucursal" title="Desactivar" onClick={() => onActivo(false)} disabled={!local.activo}><Trash2 size={17} /></button>
    </>}>
      <div className="cfg-drawer-cab">
        <span className={`badge ${!local.activo ? 'atrasado' : abierta ? 'pagado' : 'pendiente'}`}>• {!local.activo ? 'Inactiva' : abierta ? 'Abierta' : 'Cerrada'}</span>
        <Interruptor valor={local.activo} onCambio={onActivo} etiqueta="Sucursal activa" />
      </div>
      <h3 className="cfg-drawer-titulo">{local.nombre}</h3>
      <p className="cfg-drawer-sub">Creado {creado} · Código {local.codigo}{local.modo ? ` · ${local.modo === 'produccion' ? 'Producción' : 'Demo'}` : ''}</p>
      <Pestanas opciones={[['detalles', 'Detalles'], ['horarios', 'Horarios']]} valor={tab} onCambio={setTab} />
      {tab === 'detalles' && <>
        <div className="cfg-bloque"><h4>Datos</h4>
          <dl className="cfg-dl">
            <dt>Dirección:</dt><dd>{local.direccion_fiscal || '—'}</dd>
            <dt>Distrito:</dt><dd>{local.distrito || '—'}</dd>
            <dt>Teléfono:</dt><dd>{local.telefono || '—'}</dd>
            <dt>Correo:</dt><dd>{local.correo || '—'}</dd>
          </dl>
        </div>
        <div className="cfg-bloque"><h4>Zonas de trabajo</h4>
          {zonas.length ? <ul className="cfg-lista-simple">{zonas.map((z) => <li key={z.id}>{z.nombre.toUpperCase()}</li>)}</ul> : <Vacio>Sin zonas de trabajo.</Vacio>}
          <Link className="cfg-enlace" to={`/locales/${local.id}`}><LayoutGrid size={15} /> Configurar layout (pisos, zonas, cajas, componentes)</Link>
        </div>
        {local.modo === 'demo' && <button className="chip" onClick={abrirProduccion}><Rocket size={14} /> Pasar a producción</button>}
      </>}
      {tab === 'horarios' && <HorariosAtencion local={local} />}
      {produccion && <PasarAProduccion local={local} conteo={produccion} onClose={() => setProduccion(null)} onListo={() => { setProduccion(null); onCambio() }} />}
    </PanelLateral>
  )
}

// Horario de atención semanal del local (abre/cierra por día)
function HorariosAtencion({ local }) {
  const [horarios, setHorarios] = useState(null)
  const [nuevo, setNuevo] = useState({ dias: [], abre: '09:00', cierra: '22:00' })
  const [aviso, setAviso] = useState('')
  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('horarios_atencion').select('id, dia_semana, abre, cierra').eq('local_id', local.id).order('dia_semana').order('abre')
    if (error) setAviso(mensajeError(error, 'ver los horarios')); setHorarios(data || [])
  }, [local.id])
  useEffect(() => { cargar() }, [cargar])
  async function agregar(e) {
    e.preventDefault()
    const err = !nuevo.dias.length ? 'Elige al menos un día.' : validarHorarioAtencion(nuevo.abre, nuevo.cierra)
    if (err) return setAviso(err)
    const { data: l } = await supabase.from('locales').select('empresa_id').eq('id', local.id).single()
    const { error } = await supabase.from('horarios_atencion').insert(nuevo.dias.map((d) => ({ empresa_id: l.empresa_id, local_id: local.id, dia_semana: d, abre: nuevo.abre, cierra: nuevo.cierra })))
    if (error) setAviso(mensajeError(error, 'guardar el horario')); else { setAviso(''); setNuevo({ ...nuevo, dias: [] }); cargar() }
  }
  async function borrar(id) {
    const { error } = await supabase.from('horarios_atencion').delete().eq('id', id)
    if (error) setAviso(mensajeError(error, 'quitar el horario')); else cargar()
  }
  if (!horarios) return <Vacio>Cargando…</Vacio>
  return <>
    <div className="cfg-bloque"><h4>Horario de atención</h4>
      {DIAS.map((d, i) => {
        const delDia = horarios.filter((h) => h.dia_semana === i)
        return (
          <div key={d} className="cfg-dia"><strong>{d}</strong>
            <span>{delDia.length ? delDia.map((h) => (
              <span key={h.id} className="chip">{h.abre.slice(0, 5)} – {h.cierra.slice(0, 5)}<button aria-label={`Quitar horario del ${d}`} onClick={() => borrar(h.id)}><X size={12} /></button></span>
            )) : <small>Cerrado</small>}</span>
          </div>
        )
      })}
    </div>
    <form className="cfg-bloque" onSubmit={agregar}><h4>Agregar horario</h4>
      <div className="cfg-chips">{DIAS.map((d, i) => (
        <button key={d} type="button" className={`chip ${nuevo.dias.includes(i) ? 'chip-active' : ''}`} aria-pressed={nuevo.dias.includes(i)}
          onClick={() => setNuevo({ ...nuevo, dias: nuevo.dias.includes(i) ? nuevo.dias.filter((x) => x !== i) : [...nuevo.dias, i] })}>{d.slice(0, 3)}</button>
      ))}</div>
      <div className="grid-2">
        <label>Abre<input className="input" type="time" value={nuevo.abre} onChange={(e) => setNuevo({ ...nuevo, abre: e.target.value })} /></label>
        <label>Cierra<input className="input" type="time" value={nuevo.cierra} onChange={(e) => setNuevo({ ...nuevo, cierra: e.target.value })} /></label>
      </div>
      {aviso && <div className="aviso-error">{aviso}</div>}
      <button className="btn">Agregar</button>
    </form>
  </>
}

function EditarSucursal({ empresa, local, zonas, onClose, onListo }) {
  const [tab, setTab] = useState('datos')
  const [f, setF] = useState({ nombre: local?.nombre || '', codigo: local?.codigo || '', direccion: local?.direccion_fiscal || '', distrito: local?.distrito || '', telefono: local?.telefono || '', correo: local?.correo || '' })
  const [zs, setZs] = useState(() => zonas.filter((z) => z.activo).map((z) => z.id))
  const [nuevaZona, setNuevaZona] = useState('')
  const [aviso, setAviso] = useState(''); const [ocupado, setOcupado] = useState(false)

  async function guardar(e) {
    e.preventDefault()
    if (!f.nombre.trim()) return setAviso('Escribe el nombre.')
    if (f.correo && !/^\S+@\S+\.\S+$/.test(f.correo)) return setAviso('El correo no es válido.')
    setOcupado(true); setAviso('')
    const datos = { nombre: f.nombre.trim(), direccion_fiscal: f.direccion.trim() || null, distrito: f.distrito.trim() || null, telefono: f.telefono.trim() || null, correo: f.correo.trim() || null }
    let id = local?.id
    if (local) {
      const { error } = await supabase.from('locales').update(datos).eq('id', local.id)
      if (error) { setOcupado(false); return setAviso(mensajeError(error, 'editar la sucursal')) }
      // Zonas: las quitadas se desactivan, las vueltas a poner se activan
      for (const z of zonas) {
        const debe = zs.includes(z.id)
        if (debe !== z.activo) await supabase.from('zonas_trabajo').update({ activo: debe }).eq('id', z.id)
      }
    } else {
      const codigo = normalizarCodigo(f.codigo || f.nombre)
      const { data, error } = await supabase.from('locales').insert({ ...datos, empresa_id: empresa.id, codigo }).select('id').single()
      if (error) { setOcupado(false); return setAviso(error.code === '23505' ? 'Ya existe una sucursal con ese código.' : mensajeError(error, 'crear la sucursal')) }
      id = data.id
    }
    if (nuevaZona.trim()) {
      const { error } = await supabase.from('zonas_trabajo').insert({ empresa_id: empresa.id, local_id: id, nombre: nuevaZona.trim(), canales_venta: ['punto_venta'], tipos_orden: ['recojo'] })
      if (error) { setOcupado(false); return setAviso(mensajeError(error, 'crear la zona de trabajo')) }
    }
    setOcupado(false); onListo()
  }

  return (
    <Modal title={local ? 'Editar sucursal' : 'Agregar sucursal'} onClose={onClose} width={560}>
      {local && <Pestanas opciones={[['datos', 'Datos generales'], ['horarios', 'Horarios']]} valor={tab} onCambio={setTab} />}
      {tab === 'horarios' && local ? <HorariosAtencion local={local} /> : (
        <form className="cuenta-form" onSubmit={guardar}>
          <label>Nombre<input className="input" autoFocus maxLength={80} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} /></label>
          {!local && <label>Código<input className="input" maxLength={30} placeholder={normalizarCodigo(f.nombre) || 'se arma con el nombre'} value={f.codigo} onChange={(e) => setF({ ...f, codigo: e.target.value })} /></label>}
          <label>Dirección<input className="input" maxLength={200} value={f.direccion} onChange={(e) => setF({ ...f, direccion: e.target.value })} /></label>
          <div className="grid-2">
            <label>Teléfono <small className="cfg-opcional">Opcional</small><input className="input" inputMode="tel" maxLength={20} placeholder="Ingresa el número de teléfono" value={f.telefono} onChange={(e) => setF({ ...f, telefono: e.target.value })} /></label>
            <label>Correo <small className="cfg-opcional">Opcional</small><input className="input" type="email" maxLength={120} placeholder="Ingresa la dirección de correo" value={f.correo} onChange={(e) => setF({ ...f, correo: e.target.value })} /></label>
          </div>
          <label>Distrito<input className="input" maxLength={80} value={f.distrito} onChange={(e) => setF({ ...f, distrito: e.target.value })} /></label>
          <fieldset className="reservas-fieldset"><legend>Zonas de trabajo</legend>
            <div className="cfg-chips">
              {zonas.map((z) => {
                const on = zs.includes(z.id)
                return <button key={z.id} type="button" className={`chip ${on ? 'chip-active' : ''}`} aria-pressed={on} onClick={() => setZs(on ? zs.filter((x) => x !== z.id) : [...zs, z.id])}>{z.nombre.toUpperCase()} {on && <X size={12} />}</button>
              })}
            </div>
            <input className="input" maxLength={60} placeholder="Nueva zona de trabajo (opcional)" value={nuevaZona} onChange={(e) => setNuevaZona(e.target.value)} />
            <small className="cfg-ayuda-texto">Los tipos de orden, canales, caja y componentes de cada zona se configuran en el layout.</small>
          </fieldset>
          {aviso && <div className="aviso-error">{aviso}</div>}
          <div className="cfg-pie-modal"><button type="button" className="enlace-boton" onClick={onClose}>Cancelar</button><button className="btn" disabled={ocupado}>{ocupado ? 'Guardando…' : local ? 'Guardar cambios' : 'Crear sucursal'}</button></div>
        </form>
      )}
    </Modal>
  )
}
