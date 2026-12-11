// Configuracion del modulo de reservas por local: agenda publica, horario, profesionales, servicios y bloqueos.
import { useCallback, useEffect, useState } from 'react'
import { Plus, Copy, ExternalLink, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import Modal from '../components/Modal'
import { useLocalesReservas, SelectorLocal } from './Agenda'
import { slugDeNombre } from '../lib/paquetes'
import {
  DIAS, horarioPorDia, validarRangos, textoDuracion, formatearSoles, slugValido, mensajeErrorReservas,
  instanteLima, fechaISOEnZona, horaEnZona, fechaLarga, limitesRango,
} from '../lib/reservas'

const PESTANAS = [
  { id: 'publica', nombre: 'Agenda pública' },
  { id: 'horario', nombre: 'Horario' },
  { id: 'profesionales', nombre: 'Profesionales' },
  { id: 'servicios', nombre: 'Servicios' },
  { id: 'bloqueos', nombre: 'Bloqueos' },
]
const COLORES = ['#C9A27E', '#B5838D', '#6D9DC5', '#7FB685', '#E0A458', '#9B8AC4', '#D97A6C', '#5FA8A0']

export default function ReservasConfig() {
  const { empresaActual, locales, localId, setLocalId, local } = useLocalesReservas()
  const [pestana, setPestana] = useState('publica')
  const [d, setD] = useState(null)
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')

  const cargar = useCallback(async () => {
    if (!localId) return
    const [cfg, h, p, ps, s, b] = await Promise.all([
      supabase.from('reservas_config').select('*').eq('local_id', localId).maybeSingle(),
      supabase.from('horarios_atencion').select('*').eq('local_id', localId),
      supabase.from('profesionales').select('*').eq('local_id', localId).order('orden').order('nombre'),
      supabase.from('profesional_servicios').select('*'),
      supabase.from('productos').select('id, sku, nombre, precio, duracion_min, reservable, descripcion, imagen_url, activo')
        .eq('empresa_id', empresaActual.id).not('duracion_min', 'is', null).order('nombre'),
      supabase.from('bloqueos_agenda').select('*').eq('local_id', localId),
    ])
    const fallo = [cfg, h, p, ps, s, b].find((r) => r.error)
    if (fallo) { setError(mensajeErrorReservas(fallo.error, 'cargar la configuración')); return }
    setError('')
    const futuros = (b.data || []).filter((x) => new Date(limitesRango(x.rango)[1]) > new Date())
      .sort((x, y) => new Date(limitesRango(x.rango)[0]) - new Date(limitesRango(y.rango)[0]))
    setD({ cfg: cfg.data, horarios: h.data, profesionales: p.data, profServ: ps.data, servicios: s.data, bloqueos: futuros })
  }, [localId, empresaActual])
  useEffect(() => { setD(null); cargar() }, [cargar])

  function hecho(msg) { setOk(msg); setError(''); setTimeout(() => setOk(''), 2500); cargar() }
  const comun = { d, local, localId, empresaId: empresaActual?.id, setError, hecho }

  return (
    <div>
      <div className="pagina-cabecera">
        <h2>Configuración de reservas</h2>
        <SelectorLocal locales={locales} localId={localId} setLocalId={setLocalId} />
      </div>
      <p className="pagina-sub">Define cuándo se atiende, quién atiende, qué se puede reservar y el enlace para tus clientas{local ? ` · ${local.nombre}` : ''}.</p>
      {error && <div className="aviso-error" role="alert">{error}</div>}
      {ok && <div className="aviso-ok" role="status">{ok}</div>}
      <div className="tabs-simple" role="tablist">
        {PESTANAS.map((p) => (
          <button key={p.id} role="tab" aria-selected={pestana === p.id} className={pestana === p.id ? 'activo' : ''} onClick={() => setPestana(p.id)}>{p.nombre}</button>
        ))}
      </div>
      {!d ? <p className="pagina-sub" role="status">Cargando…</p> : (
        <>
          {pestana === 'publica' && <AgendaPublica {...comun} />}
          {pestana === 'horario' && <Horario {...comun} />}
          {pestana === 'profesionales' && <Profesionales {...comun} />}
          {pestana === 'servicios' && <Servicios {...comun} />}
          {pestana === 'bloqueos' && <Bloqueos {...comun} />}
        </>
      )}
    </div>
  )
}

function AgendaPublica({ d, local, localId, empresaId, setError, hecho }) {
  const c = d.cfg
  const [f, setF] = useState({
    slug: c?.slug || slugDeNombre(local?.nombre || ''), publico: c?.publico ?? false,
    whatsapp: c?.whatsapp ? c.whatsapp.replace(/^51/, '') : '', intervalo_min: c?.intervalo_min ?? 30,
    anticipacion_horas: Math.round((c?.anticipacion_min_min ?? 60) / 60), anticipacion_max_dias: c?.anticipacion_max_dias ?? 60,
    max_vigentes_por_telefono: c?.max_vigentes_por_telefono ?? 2, mensaje_confirmacion: c?.mensaje_confirmacion || '',
  })
  const [guardando, setGuardando] = useState(false)
  const url = `${window.location.origin}/reservar/${f.slug}`
  const faltan = [
    !d.horarios.length && 'horario de atención',
    !d.profesionales.some((p) => p.activo) && 'al menos un profesional activo',
    !d.servicios.some((s) => s.reservable && s.activo) && 'al menos un servicio reservable',
  ].filter(Boolean)

  async function guardar(e) {
    e.preventDefault()
    if (!slugValido(f.slug)) return setError('El enlace solo puede tener minúsculas, números y guiones (3 a 40).')
    const wa = f.whatsapp.replace(/\D/g, '')
    if (wa && wa.length !== 9) return setError('El WhatsApp debe tener 9 dígitos.')
    if (f.publico && faltan.length) return setError(`Para publicar la agenda falta: ${faltan.join(', ')}.`)
    const fila = {
      slug: f.slug, publico: f.publico, whatsapp: wa ? `51${wa}` : null, intervalo_min: Number(f.intervalo_min),
      anticipacion_min_min: Number(f.anticipacion_horas) * 60, anticipacion_max_dias: Number(f.anticipacion_max_dias),
      max_vigentes_por_telefono: Number(f.max_vigentes_por_telefono), mensaje_confirmacion: f.mensaje_confirmacion.trim() || null,
      actualizado_en: new Date().toISOString(),
    }
    setGuardando(true)
    const { error } = c
      ? await supabase.from('reservas_config').update(fila).eq('local_id', localId)
      : await supabase.from('reservas_config').insert({ ...fila, local_id: localId, empresa_id: empresaId })
    setGuardando(false)
    if (error) setError(mensajeErrorReservas(error, 'guardar la agenda pública'))
    else hecho('Agenda pública guardada.')
  }

  return (
    <form className="cuenta-form config-panel" onSubmit={guardar} style={{ maxWidth: 560 }}>
      <label className="reservas-switch">
        <input type="checkbox" checked={f.publico} onChange={(e) => setF({ ...f, publico: e.target.checked })} />
        <span><strong>Recibir reservas por internet</strong><br /><small>Tus clientas reservan solas desde el enlace.</small></span>
      </label>
      {faltan.length > 0 && <p className="config-nota" style={{ margin: 0 }}>Antes de publicar, configura: {faltan.join(', ')}.</p>}
      <label>Enlace
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span className="pagina-sub" style={{ margin: 0, whiteSpace: 'nowrap' }}>/reservar/</span>
          <input className="input" value={f.slug} maxLength={40} onChange={(e) => setF({ ...f, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} />
        </div>
      </label>
      {c?.publico && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="chip" onClick={() => navigator.clipboard?.writeText(url).then(() => hecho('Enlace copiado.'))}><Copy size={14} /> Copiar enlace</button>
          <a className="chip" href={url} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Ver como clienta</a>
        </div>
      )}
      <label>WhatsApp del negocio<input className="input" type="tel" inputMode="numeric" placeholder="987 654 321" value={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.value })} /></label>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <label>Turnos cada
          <select className="input" value={f.intervalo_min} onChange={(e) => setF({ ...f, intervalo_min: e.target.value })}>
            {[10, 15, 20, 30, 45, 60].map((n) => <option key={n} value={n}>{n} min</option>)}
          </select>
        </label>
        <label>Máx. citas vigentes por número<input className="input" type="number" min={1} max={20} value={f.max_vigentes_por_telefono} onChange={(e) => setF({ ...f, max_vigentes_por_telefono: e.target.value })} /></label>
        <label>Reservar con al menos (horas)<input className="input" type="number" min={0} max={168} value={f.anticipacion_horas} onChange={(e) => setF({ ...f, anticipacion_horas: e.target.value })} /></label>
        <label>Hasta cuántos días adelante<input className="input" type="number" min={1} max={365} value={f.anticipacion_max_dias} onChange={(e) => setF({ ...f, anticipacion_max_dias: e.target.value })} /></label>
      </div>
      <label>Mensaje al confirmar (opcional)<textarea className="input" rows={2} maxLength={400} placeholder="Ej. Llega 5 minutos antes y sin maquillaje en los ojos." value={f.mensaje_confirmacion} onChange={(e) => setF({ ...f, mensaje_confirmacion: e.target.value })} /></label>
      <button className="btn" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
    </form>
  )
}

function Horario({ d, localId, empresaId, setError, hecho }) {
  const inicial = horarioPorDia(d.horarios)
  const [dias, setDias] = useState(() => Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((i) => [i, inicial[i] || []])))
  const [guardando, setGuardando] = useState(false)
  const set = (dia, rangos) => setDias({ ...dias, [dia]: rangos })

  async function guardar() {
    for (const dia of Object.keys(dias)) {
      const m = validarRangos(dias[dia])
      if (m) return setError(`${DIAS[dia]}: ${m}`)
    }
    setGuardando(true)
    const filas = Object.entries(dias).flatMap(([dia, rs]) => rs.map((r) => ({ empresa_id: empresaId, local_id: localId, dia_semana: Number(dia), abre: r.abre, cierra: r.cierra })))
    const del = await supabase.from('horarios_atencion').delete().eq('local_id', localId)
    const ins = !del.error && filas.length ? await supabase.from('horarios_atencion').insert(filas) : { error: del.error }
    setGuardando(false)
    if (ins.error) setError(mensajeErrorReservas(ins.error, 'guardar el horario'))
    else hecho('Horario guardado.')
  }

  return (
    <div className="config-panel" style={{ maxWidth: 620 }}>
      <ul className="horario-lista">
        {[1, 2, 3, 4, 5, 6, 0].map((dia) => {
          const rs = dias[dia]
          return (
            <li key={dia}>
              <label className="horario-dia">
                <input type="checkbox" checked={rs.length > 0} onChange={(e) => set(dia, e.target.checked ? [{ abre: '09:00', cierra: '18:00' }] : [])} />
                <strong>{DIAS[dia]}</strong>
              </label>
              <div className="horario-rangos">
                {!rs.length && <span className="pagina-sub" style={{ margin: 0 }}>Cerrado</span>}
                {rs.map((r, i) => (
                  <div key={i} className="horario-rango">
                    <input className="input" type="time" step={900} value={r.abre} aria-label={`${DIAS[dia]} abre`} onChange={(e) => set(dia, rs.map((x, j) => j === i ? { ...x, abre: e.target.value } : x))} />
                    <span>a</span>
                    <input className="input" type="time" step={900} value={r.cierra} aria-label={`${DIAS[dia]} cierra`} onChange={(e) => set(dia, rs.map((x, j) => j === i ? { ...x, cierra: e.target.value } : x))} />
                    <button type="button" className="chip" aria-label="Quitar turno" onClick={() => set(dia, rs.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
                  </div>
                ))}
                {rs.length > 0 && rs.length < 3 && <button type="button" className="chip" onClick={() => set(dia, [...rs, { abre: rs[rs.length - 1].cierra, cierra: '22:00' }])}><Plus size={14} /> Turno</button>}
              </div>
            </li>
          )
        })}
      </ul>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
        <button className="btn" onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar horario'}</button>
        <button type="button" className="chip" onClick={() => { const l = dias[1]; if (l.length) setDias(Object.fromEntries(Object.keys(dias).map((k) => [k, Number(k) === 0 ? dias[0] : l.map((x) => ({ ...x }))]))) }}>Copiar lunes a lunes–sábado</button>
      </div>
    </div>
  )
}

function Profesionales({ d, localId, empresaId, setError, hecho }) {
  const [modal, setModal] = useState(null)
  const servicios = d.servicios.filter((s) => s.activo)
  const servDe = (id) => d.profServ.filter((x) => x.profesional_id === id).map((x) => x.producto_id)

  async function guardar(f) {
    const fila = { nombre: f.nombre.trim(), color: f.color, orden: Number(f.orden) || 0, activo: f.activo }
    let id = f.id
    if (id) {
      const { error } = await supabase.from('profesionales').update(fila).eq('id', id)
      if (error) return setError(mensajeErrorReservas(error, 'guardar el profesional'))
    } else {
      const { data, error } = await supabase.from('profesionales').insert({ ...fila, empresa_id: empresaId, local_id: localId }).select('id').single()
      if (error) return setError(mensajeErrorReservas(error, 'crear el profesional'))
      id = data.id
    }
    const del = await supabase.from('profesional_servicios').delete().eq('profesional_id', id)
    if (!del.error && !f.todos && f.servicios.length) {
      const { error } = await supabase.from('profesional_servicios').insert(f.servicios.map((s) => ({ profesional_id: id, producto_id: s })))
      if (error) return setError(mensajeErrorReservas(error, 'guardar los servicios'))
    }
    setModal(null)
    hecho('Profesional guardado.')
  }

  return (
    <div>
      <button className="btn" style={{ marginBottom: 12 }} onClick={() => setModal({ nombre: '', color: COLORES[d.profesionales.length % COLORES.length], orden: d.profesionales.length + 1, activo: true, todos: true, servicios: [] })}>
        <Plus size={16} strokeWidth={2.4} /> Nuevo profesional
      </button>
      <table className="table-cards">
        <thead><tr><th>Profesional</th><th>Servicios</th><th>Estado</th><th /></tr></thead>
        <tbody>
          {!d.profesionales.length && <tr><td colSpan={4} data-label="" style={{ textAlign: 'center', color: 'var(--muted)' }}>Agrega a quienes atienden. Si solo atiendes tú, crea tu propio perfil.</td></tr>}
          {d.profesionales.map((p) => {
            const sv = servDe(p.id)
            return (
              <tr key={p.id}>
                <td data-label="Profesional"><span className="agenda-punto" style={{ background: p.color }} />{p.nombre}</td>
                <td data-label="Servicios">{sv.length ? sv.map((id) => d.servicios.find((s) => s.id === id)?.nombre).filter(Boolean).join(', ') : 'Todos'}</td>
                <td data-label="Estado"><span className={`badge ${p.activo ? 'pagado' : 'pendiente'}`}>{p.activo ? 'Activo' : 'Inactivo'}</span></td>
                <td data-label=""><button className="chip" onClick={() => setModal({ ...p, todos: !sv.length, servicios: sv })}>Editar</button></td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {modal && (
        <Modal title={modal.id ? 'Editar profesional' : 'Nuevo profesional'} onClose={() => setModal(null)}>
          <form className="cuenta-form" onSubmit={(e) => { e.preventDefault(); if (modal.nombre.trim()) guardar(modal) }}>
            <label>Nombre<input className="input" autoFocus maxLength={80} value={modal.nombre} onChange={(e) => setModal({ ...modal, nombre: e.target.value })} /></label>
            <fieldset className="reservas-fieldset"><legend>Color en la agenda</legend>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {COLORES.map((c) => <button key={c} type="button" aria-label={c} aria-pressed={modal.color === c} className={`color-muestra ${modal.color === c ? 'sel' : ''}`} style={{ background: c }} onClick={() => setModal({ ...modal, color: c })} />)}
              </div>
            </fieldset>
            <fieldset className="reservas-fieldset"><legend>Servicios que atiende</legend>
              <label className="reservas-check"><input type="checkbox" checked={modal.todos} onChange={(e) => setModal({ ...modal, todos: e.target.checked })} /> Todos los servicios</label>
              {!modal.todos && servicios.map((s) => (
                <label key={s.id} className="reservas-check">
                  <input type="checkbox" checked={modal.servicios.includes(s.id)} onChange={(e) => setModal({ ...modal, servicios: e.target.checked ? [...modal.servicios, s.id] : modal.servicios.filter((x) => x !== s.id) })} /> {s.nombre}
                </label>
              ))}
            </fieldset>
            <label className="reservas-check"><input type="checkbox" checked={modal.activo} onChange={(e) => setModal({ ...modal, activo: e.target.checked })} /> Activo (recibe reservas)</label>
            <button className="btn" disabled={!modal.nombre.trim() || (!modal.todos && !modal.servicios.length)}>Guardar</button>
          </form>
        </Modal>
      )}
    </div>
  )
}

function Servicios({ d, empresaId, setError, hecho }) {
  const [modal, setModal] = useState(null)

  async function guardar(f) {
    const fila = {
      nombre: f.nombre.trim(), precio: Number(f.precio), duracion_min: Number(f.duracion_min), reservable: f.reservable, activo: f.activo,
      descripcion: f.descripcion.trim() || null, imagen_url: f.imagen_url.trim() || null,
    }
    if (fila.imagen_url && !/^https:\/\//.test(fila.imagen_url)) return setError('La imagen debe ser un enlace https://')
    const { error } = f.id
      ? await supabase.from('productos').update(fila).eq('id', f.id)
      : await supabase.from('productos').insert({ ...fila, empresa_id: empresaId, sku: `SRV-${slugDeNombre(f.nombre).slice(0, 20).toUpperCase()}-${Date.now().toString(36).slice(-4).toUpperCase()}` })
    if (error) return setError(mensajeErrorReservas(error, 'guardar el servicio'))
    setModal(null)
    hecho('Servicio guardado.')
  }

  return (
    <div>
      <button className="btn" style={{ marginBottom: 12 }} onClick={() => setModal({ nombre: '', precio: '', duracion_min: 60, reservable: true, activo: true, descripcion: '', imagen_url: '' })}>
        <Plus size={16} strokeWidth={2.4} /> Nuevo servicio
      </button>
      <p className="config-nota" style={{ marginTop: 0 }}>Los servicios son productos del catálogo con duración. El precio y la duración que ves aquí son los que se cobran y se reservan.</p>
      <table className="table-cards">
        <thead><tr><th>Servicio</th><th>Duración</th><th>Precio</th><th>Por internet</th><th /></tr></thead>
        <tbody>
          {!d.servicios.length && <tr><td colSpan={5} data-label="" style={{ textAlign: 'center', color: 'var(--muted)' }}>Aún no hay servicios.</td></tr>}
          {d.servicios.map((s) => (
            <tr key={s.id} style={{ opacity: s.activo ? 1 : 0.55 }}>
              <td data-label="Servicio">{s.nombre}</td>
              <td data-label="Duración">{textoDuracion(s.duracion_min)}</td>
              <td data-label="Precio">{formatearSoles(s.precio)}</td>
              <td data-label="Por internet"><span className={`badge ${s.reservable && s.activo ? 'pagado' : 'pendiente'}`}>{s.reservable && s.activo ? 'Sí' : 'No'}</span></td>
              <td data-label=""><button className="chip" onClick={() => setModal({ ...s, descripcion: s.descripcion || '', imagen_url: s.imagen_url || '' })}>Editar</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {modal && (
        <Modal title={modal.id ? 'Editar servicio' : 'Nuevo servicio'} onClose={() => setModal(null)}>
          <form className="cuenta-form" onSubmit={(e) => { e.preventDefault(); guardar(modal) }}>
            <label>Nombre<input className="input" autoFocus maxLength={120} value={modal.nombre} onChange={(e) => setModal({ ...modal, nombre: e.target.value })} /></label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label>Precio (S/)<input className="input" type="number" min={0} step="0.01" value={modal.precio} onChange={(e) => setModal({ ...modal, precio: e.target.value })} /></label>
              <label>Duración
                <select className="input" value={modal.duracion_min} onChange={(e) => setModal({ ...modal, duracion_min: e.target.value })}>
                  {[15, 20, 30, 45, 60, 75, 90, 105, 120, 150, 180, 240].map((n) => <option key={n} value={n}>{textoDuracion(n)}</option>)}
                </select>
              </label>
            </div>
            <label>Descripción (opcional)<textarea className="input" rows={2} maxLength={600} value={modal.descripcion} onChange={(e) => setModal({ ...modal, descripcion: e.target.value })} /></label>
            <label>Imagen (enlace https, opcional)<input className="input" type="url" value={modal.imagen_url} onChange={(e) => setModal({ ...modal, imagen_url: e.target.value })} /></label>
            <label className="reservas-check"><input type="checkbox" checked={modal.reservable} onChange={(e) => setModal({ ...modal, reservable: e.target.checked })} /> Se puede reservar por internet</label>
            <label className="reservas-check"><input type="checkbox" checked={modal.activo} onChange={(e) => setModal({ ...modal, activo: e.target.checked })} /> Activo</label>
            <button className="btn" disabled={!modal.nombre.trim() || modal.precio === '' || Number(modal.precio) < 0}>Guardar</button>
          </form>
        </Modal>
      )}
    </div>
  )
}

function Bloqueos({ d, localId, empresaId, setError, hecho }) {
  const hoy = fechaISOEnZona()
  const [f, setF] = useState({ profesional: '', fecha: hoy, fechaFin: hoy, todoDia: true, desde: '13:00', hasta: '14:00', motivo: '' })
  const [abierto, setAbierto] = useState(false)

  async function crear(e) {
    e.preventDefault()
    const ini = f.todoDia ? instanteLima(f.fecha, '00:00') : instanteLima(f.fecha, f.desde)
    const fin = f.todoDia ? instanteLima(f.fechaFin, '23:59') : instanteLima(f.fecha, f.hasta)
    if (new Date(fin) <= new Date(ini)) return setError('El fin del bloqueo debe ser después del inicio.')
    const { error } = await supabase.from('bloqueos_agenda').insert({
      empresa_id: empresaId, local_id: localId, profesional_id: f.profesional || null, rango: `[${ini},${fin})`, motivo: f.motivo.trim() || null,
    })
    if (error) return setError(mensajeErrorReservas(error, 'crear el bloqueo'))
    setAbierto(false)
    hecho('Bloqueo creado. Esas horas ya no se ofrecen para reservar.')
  }
  async function borrar(id) {
    const { error } = await supabase.from('bloqueos_agenda').delete().eq('id', id)
    if (error) setError(mensajeErrorReservas(error, 'quitar el bloqueo'))
    else hecho('Bloqueo eliminado.')
  }

  return (
    <div>
      <button className="btn" style={{ marginBottom: 12 }} onClick={() => setAbierto(true)}><Plus size={16} strokeWidth={2.4} /> Bloquear horario</button>
      <p className="config-nota" style={{ marginTop: 0 }}>Feriados, vacaciones, refrigerio o capacitaciones. Las citas ya agendadas no se cancelan solas.</p>
      <table className="table-cards">
        <thead><tr><th>Cuándo</th><th>Quién</th><th>Motivo</th><th /></tr></thead>
        <tbody>
          {!d.bloqueos.length && <tr><td colSpan={4} data-label="" style={{ textAlign: 'center', color: 'var(--muted)' }}>Sin bloqueos próximos.</td></tr>}
          {d.bloqueos.map((b) => {
            const [i, fn] = limitesRango(b.rango)
            return (
              <tr key={b.id}>
                <td data-label="Cuándo">{i && `${fechaLarga(fechaISOEnZona(new Date(i)))} ${horaEnZona(i)} – ${fechaISOEnZona(new Date(i)) === fechaISOEnZona(new Date(fn)) ? '' : `${fechaLarga(fechaISOEnZona(new Date(fn)))} `}${horaEnZona(fn)}`}</td>
                <td data-label="Quién">{b.profesional_id ? d.profesionales.find((p) => p.id === b.profesional_id)?.nombre : 'Todo el local'}</td>
                <td data-label="Motivo">{b.motivo || '—'}</td>
                <td data-label=""><button className="chip" onClick={() => borrar(b.id)}>Quitar</button></td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {abierto && (
        <Modal title="Bloquear horario" onClose={() => setAbierto(false)}>
          <form className="cuenta-form" onSubmit={crear}>
            <label>Quién
              <select className="input" value={f.profesional} onChange={(e) => setF({ ...f, profesional: e.target.value })}>
                <option value="">Todo el local</option>
                {d.profesionales.filter((p) => p.activo).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </select>
            </label>
            <label className="reservas-check"><input type="checkbox" checked={f.todoDia} onChange={(e) => setF({ ...f, todoDia: e.target.checked })} /> Días completos</label>
            {f.todoDia ? (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <label>Desde<input className="input" type="date" value={f.fecha} min={hoy} onChange={(e) => setF({ ...f, fecha: e.target.value, fechaFin: e.target.value > f.fechaFin ? e.target.value : f.fechaFin })} /></label>
                <label>Hasta<input className="input" type="date" value={f.fechaFin} min={f.fecha} onChange={(e) => setF({ ...f, fechaFin: e.target.value })} /></label>
              </div>
            ) : (
              <>
                <label>Fecha<input className="input" type="date" value={f.fecha} min={hoy} onChange={(e) => setF({ ...f, fecha: e.target.value })} /></label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <label>Desde<input className="input" type="time" step={900} value={f.desde} onChange={(e) => setF({ ...f, desde: e.target.value })} /></label>
                  <label>Hasta<input className="input" type="time" step={900} value={f.hasta} onChange={(e) => setF({ ...f, hasta: e.target.value })} /></label>
                </div>
              </>
            )}
            <label>Motivo (opcional)<input className="input" maxLength={120} placeholder="Ej. Feriado, vacaciones, refrigerio" value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} /></label>
            <button className="btn">Bloquear</button>
          </form>
        </Modal>
      )}
    </div>
  )
}
