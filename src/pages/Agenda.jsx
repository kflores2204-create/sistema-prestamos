// Agenda del dia por profesional (modulo Reservas). Las citas solo se cambian con funciones de la base
// (agendar_cita, reprogramar_cita, cambiar_estado_cita), que validan permisos y cruces de horario.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, MessageCircle, Clock, User, CalendarClock } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useEmpresa } from '../lib/EmpresaContext'
import Modal from '../components/Modal'
import {
  ESTADOS_CITA, accionesCita, ETIQUETA_ACCION, fechaISOEnZona, horaEnZona, sumarDias, fechaLarga, diaSemana,
  horarioPorDia, textoDuracion, formatearSoles, telefonoLegible, enlaceWhatsApp, mensajeRecordatorio, instanteLima,
  aMinutos, posicionEnGrilla, rangoAgenda, normalizarTelefono, mensajeErrorReservas,
} from '../lib/reservas'

export function useLocalesReservas() {
  const { empresaActual } = useEmpresa()
  const [locales, setLocales] = useState(null)
  const [localId, setLocalId] = useState(() => { try { return localStorage.getItem('reservas.local') || '' } catch { return '' } })
  useEffect(() => {
    if (!empresaActual) return
    supabase.from('locales').select('id, nombre, modo').eq('empresa_id', empresaActual.id).eq('activo', true).order('nombre')
      .then(({ data }) => {
        setLocales(data || [])
        if (data?.length && !data.some((l) => l.id === localId)) setLocalId(data[0].id)
      })
  }, [empresaActual]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { if (localId) localStorage.setItem('reservas.local', localId) } catch { /* sin almacenamiento */ } }, [localId])
  return { empresaActual, locales, localId, setLocalId, local: locales?.find((l) => l.id === localId) }
}

export function SelectorLocal({ locales, localId, setLocalId }) {
  if (!locales || locales.length < 2) return null
  return (
    <select className="input" style={{ width: 'auto' }} value={localId} onChange={(e) => setLocalId(e.target.value)} aria-label="Local">
      {locales.map((l) => <option key={l.id} value={l.id}>{l.nombre}</option>)}
    </select>
  )
}

const ZONA = 'America/Lima'

export default function Agenda() {
  const { empresaActual, locales, localId, setLocalId, local } = useLocalesReservas()
  const hoy = fechaISOEnZona(new Date(), ZONA)
  const [fecha, setFecha] = useState(hoy)
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const [abierta, setAbierta] = useState(null)
  const [nueva, setNueva] = useState(null)

  const cargar = useCallback(async () => {
    if (!localId) return
    const [c, p, h, s, cfg, cj, ov] = await Promise.all([
      supabase.from('citas').select('*').eq('local_id', localId)
        .gte('inicio', instanteLima(fecha, '00:00')).lt('inicio', instanteLima(sumarDias(fecha, 1), '00:00')).order('inicio'),
      supabase.from('profesionales').select('id, nombre, color, activo, orden').eq('local_id', localId).order('orden').order('nombre'),
      supabase.from('horarios_atencion').select('dia_semana, abre, cierra').eq('local_id', localId),
      supabase.from('productos').select('id, nombre, precio, duracion_min').eq('empresa_id', empresaActual.id).eq('activo', true).not('duracion_min', 'is', null).order('nombre'),
      supabase.from('reservas_config').select('slug, publico').eq('local_id', localId).maybeSingle(),
      supabase.from('cajas').select('id, nombre').eq('local_id', localId).eq('activo', true).order('nombre'),
      supabase.from('ordenes_venta').select('id, numero, total, estado').eq('local_id', localId)
        .gte('creado_en', instanteLima(sumarDias(fecha, -60), '00:00')),
    ])
    const fallo = [c, p, h, s, cfg].find((r) => r.error)
    if (fallo) { setError(mensajeErrorReservas(fallo.error, 'cargar la agenda')); setDatos({ citas: [], profesionales: [], horarios: [], servicios: [] }); return }
    setError('')
    setDatos({ citas: c.data, profesionales: p.data, horarios: h.data, servicios: s.data, config: cfg.data, cajas: cj.data || [], ordenes: ov.data || [] })
  }, [localId, fecha, empresaActual])
  useEffect(() => { setDatos(null); cargar() }, [cargar])

  const rangosDia = useMemo(() => horarioPorDia(datos?.horarios)[diaSemana(fecha)] || [], [datos, fecha])
  const vigentes = (datos?.citas || []).filter((c) => !['cancelada', 'no_asistio'].includes(c.estado))
  const kpis = {
    total: vigentes.length,
    porConfirmar: vigentes.filter((c) => c.estado === 'pendiente').length,
    ingreso: vigentes.reduce((a, c) => a + Number(c.precio), 0),
  }
  const profesionales = (datos?.profesionales || []).filter((p) => p.activo || datos.citas.some((c) => c.profesional_id === p.id))
  const minutos = (iso) => aMinutos(horaEnZona(iso, ZONA))
  const rango = rangoAgenda(rangosDia, (datos?.citas || []).map((c) => ({ inicio: minutos(c.inicio), fin: minutos(c.fin) })))
  const horasEje = []
  for (let m = rango.desde; m < rango.hasta; m += 60) horasEje.push(m)
  const alto = Math.max(480, ((rango.hasta - rango.desde) / 60) * 64)
  const nombreProf = (id) => datos?.profesionales.find((p) => p.id === id)?.nombre || '—'
  const colorProf = (id) => datos?.profesionales.find((p) => p.id === id)?.color || 'var(--accent)'
  const ahoraMin = fecha === hoy ? aMinutos(horaEnZona(new Date(), ZONA)) : null

  if (locales && !locales.length) return <div><h2>Agenda</h2><p className="pagina-sub">Primero crea un local en Configuración › Locales.</p></div>

  return (
    <div className="agenda">
      <div className="pagina-cabecera">
        <h2>Agenda</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <SelectorLocal locales={locales} localId={localId} setLocalId={setLocalId} />
          <button className="btn" onClick={() => setNueva({ fecha })} disabled={!datos?.servicios?.length || !profesionales.length}>
            <Plus size={16} strokeWidth={2.4} /> Nueva cita
          </button>
        </div>
      </div>
      {local?.modo === 'demo' && <p className="config-nota" style={{ marginTop: 0 }}>Local en modo demo: las citas son de prueba.</p>}
      {datos?.config?.publico && (
        <p className="pagina-sub">Enlace público para reservar: <a href={`/reservar/${datos.config.slug}`} target="_blank" rel="noreferrer">{window.location.host}/reservar/{datos.config.slug}</a></p>
      )}
      {error && <div className="aviso-error">{error}</div>}

      <div className="agenda-nav">
        <button className="chip" aria-label="Día anterior" onClick={() => setFecha(sumarDias(fecha, -1))}><ChevronLeft size={16} /></button>
        <button className={`chip ${fecha === hoy ? 'chip-active' : ''}`} onClick={() => setFecha(hoy)}>Hoy</button>
        <button className="chip" aria-label="Día siguiente" onClick={() => setFecha(sumarDias(fecha, 1))}><ChevronRight size={16} /></button>
        <strong className="agenda-fecha">{fechaLarga(fecha)}</strong>
        <input className="input agenda-fecha-input" type="date" value={fecha} onChange={(e) => e.target.value && setFecha(e.target.value)} aria-label="Ir a fecha" />
      </div>

      <div className="kpi-grid agenda-kpis">
        <div className="kpi-card"><div className="label">Citas</div><div className="value">{kpis.total}</div></div>
        <div className="kpi-card"><div className="label">Por confirmar</div><div className="value" style={{ color: kpis.porConfirmar ? 'var(--yellow)' : undefined }}>{kpis.porConfirmar}</div></div>
        <div className="kpi-card"><div className="label">Ingreso estimado</div><div className="value">{formatearSoles(kpis.ingreso)}</div></div>
      </div>

      {datos === null ? <p className="pagina-sub" role="status">Cargando…</p> : !profesionales.length ? (
        <div className="agenda-vacia">
          <CalendarClock size={28} />
          <p>Aún no hay profesionales en este local.</p>
          <p className="pagina-sub">Agrégalos en Reservas › Configuración, junto con el horario y los servicios.</p>
        </div>
      ) : (
        <>
          {!rangosDia.length && <p className="config-nota">El local está cerrado este día según su horario.</p>}
          {/* Vista de grilla (escritorio/tablet) */}
          <div className="agenda-grilla" style={{ '--cols': profesionales.length }}>
            <div className="agenda-cab agenda-eje-cab" />
            {profesionales.map((p) => (
              <div key={p.id} className="agenda-cab"><span className="agenda-punto" style={{ background: p.color }} />{p.nombre}</div>
            ))}
            <div className="agenda-eje" style={{ height: alto }}>
              {horasEje.map((m) => <span key={m} style={{ top: `${((m - rango.desde) / (rango.hasta - rango.desde)) * 100}%` }}>{String(m / 60).padStart(2, '0')}:00</span>)}
            </div>
            {profesionales.map((p) => (
              <div key={p.id} className="agenda-col" style={{ height: alto }}
                onDoubleClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect()
                  const m = rango.desde + Math.floor(((e.clientY - r.top) / r.height) * (rango.hasta - rango.desde) / 15) * 15
                  setNueva({ fecha, hora: `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, profesional: p.id })
                }}>
                {horasEje.map((m) => <div key={m} className="agenda-linea" style={{ top: `${((m - rango.desde) / (rango.hasta - rango.desde)) * 100}%` }} />)}
                {ahoraMin !== null && ahoraMin > rango.desde && ahoraMin < rango.hasta && (
                  <div className="agenda-ahora" style={{ top: `${((ahoraMin - rango.desde) / (rango.hasta - rango.desde)) * 100}%` }} />
                )}
                {datos.citas.filter((c) => c.profesional_id === p.id).map((c) => {
                  const pos = posicionEnGrilla(minutos(c.inicio), minutos(c.fin), rango.desde, rango.hasta)
                  if (!pos) return null
                  return (
                    <button key={c.id} className={`agenda-cita estado-${c.estado}`} style={{ top: `${pos.top}%`, height: `${pos.alto}%`, '--color': p.color }}
                      onClick={() => setAbierta(c)} title={`${c.cliente_nombre} · ${c.servicio}`}>
                      <strong>{horaEnZona(c.inicio, ZONA)} · {c.cliente_nombre}</strong>
                      <span>{c.servicio}</span>
                      {c.estado === 'pendiente' && <em>Por confirmar</em>}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
          <p className="pagina-sub agenda-ayuda">Doble clic en un espacio libre para agendar ahí.</p>

          {/* Vista de lista (movil) */}
          <ul className="agenda-lista">
            {!datos.citas.length && <li className="agenda-lista-vacia">Sin citas este día.</li>}
            {datos.citas.map((c) => (
              <li key={c.id}>
                <button onClick={() => setAbierta(c)} className={`estado-${c.estado}`} style={{ '--color': colorProf(c.profesional_id) }}>
                  <span className="agenda-lista-hora">{horaEnZona(c.inicio, ZONA)}<small>{horaEnZona(c.fin, ZONA)}</small></span>
                  <span className="agenda-lista-txt"><strong>{c.cliente_nombre}</strong><span>{c.servicio} · {nombreProf(c.profesional_id)}</span></span>
                  <span className={`badge ${ESTADOS_CITA[c.estado].clase}`}>{ESTADOS_CITA[c.estado].nombre}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {abierta && (
        <DetalleCita cita={abierta} local={local} profesionales={datos.profesionales} nombreProf={nombreProf}
          servicios={datos.servicios} cajas={datos.cajas} orden={datos.ordenes.find((o) => o.id === abierta.orden_id)}
          onClose={() => setAbierta(null)} onCambio={() => { setAbierta(null); cargar() }} />
      )}
      {nueva && (
        <NuevaCita inicial={nueva} localId={localId} servicios={datos.servicios} profesionales={profesionales.filter((p) => p.activo)}
          onClose={() => setNueva(null)} onCreada={(f) => { setNueva(null); if (f !== fecha) setFecha(f); else cargar() }} />
      )}
    </div>
  )
}

const MEDIOS = [['efectivo', 'Efectivo'], ['yape', 'Yape'], ['plin', 'Plin'], ['tarjeta', 'Tarjeta'], ['transferencia', 'Transferencia'], ['otro', 'Otro']]

function DetalleCita({ cita, local, profesionales, nombreProf, servicios, cajas, orden, onClose, onCambio }) {
  const [modo, setModo] = useState('ver') // ver | cancelar | reprogramar | editar | cobrar
  const [ed, setEd] = useState({ nombre: cita.cliente_nombre, telefono: telefonoLegible(cita.cliente_telefono).replace(/^\+/, ''), email: cita.cliente_email || '', servicio: cita.producto_id, notas: cita.notas || '' })
  const [cobro, setCobro] = useState({ medio: 'efectivo', monto: cita.orden_id ? '' : String(cita.precio), caja: cajas?.[0]?.id || '', referencia: '' })
  const [motivo, setMotivo] = useState('')
  const [rep, setRep] = useState({ fecha: fechaISOEnZona(new Date(cita.inicio), ZONA), hora: horaEnZona(cita.inicio, ZONA), profesional: cita.profesional_id })
  const [aviso, setAviso] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const estado = ESTADOS_CITA[cita.estado]
  const dur = Math.round((new Date(cita.fin) - new Date(cita.inicio)) / 60000)
  const recordatorio = mensajeRecordatorio({ local: local?.nombre || '', cliente: cita.cliente_nombre, servicio: cita.servicio, inicio: cita.inicio, profesional: nombreProf(cita.profesional_id) })

  async function ejecutar(fn, args) {
    setAviso(''); setOcupado(true)
    const { error } = await supabase.rpc(fn, args)
    setOcupado(false)
    if (error) setAviso(mensajeErrorReservas(error, 'actualizar la cita'))
    else onCambio()
  }

  return (
    <Modal title={cita.cliente_nombre} subtitle={`Cita N° ${cita.numero} · ${cita.origen === 'web' ? 'Reservó por la web' : 'Agendada en el panel'}`} onClose={onClose} width={460}>
      <div className="cita-detalle">
        <span className={`badge ${estado.clase}`}>{estado.nombre}</span>
        <dl>
          <div><dt><CalendarClock size={15} /> Cuándo</dt><dd>{fechaLarga(fechaISOEnZona(new Date(cita.inicio), ZONA))}<br />{horaEnZona(cita.inicio, ZONA)} – {horaEnZona(cita.fin, ZONA)} ({textoDuracion(dur)})</dd></div>
          <div><dt><Clock size={15} /> Servicio</dt><dd>{cita.servicio} · {formatearSoles(cita.precio)}</dd></div>
          <div><dt><User size={15} /> Profesional</dt><dd>{nombreProf(cita.profesional_id)}</dd></div>
          <div><dt><MessageCircle size={15} /> WhatsApp</dt><dd>{telefonoLegible(cita.cliente_telefono)}{cita.cliente_email && <><br />{cita.cliente_email}</>}</dd></div>
          {cita.notas && <div><dt>Notas</dt><dd>{cita.notas}</dd></div>}
          {cita.motivo_cancelacion && <div><dt>Motivo</dt><dd>{cita.motivo_cancelacion}</dd></div>}
          {cita.orden_id && <div><dt>Cobro</dt><dd>OV-{String(orden?.numero ?? '').padStart(6, '0')} · {orden ? (orden.estado === 'pagada' ? 'Pagada' : `Saldo pendiente de ${formatearSoles(orden.total)}`) : 'Registrado'}</dd></div>}
        </dl>
      </div>
      {aviso && <div className="aviso-error">{aviso}</div>}

      {modo === 'ver' && (
        <div className="cita-acciones">
          <a className="btn btn-wa" href={enlaceWhatsApp(cita.cliente_telefono, recordatorio)} target="_blank" rel="noreferrer"
             onClick={() => { if (['pendiente', 'confirmada'].includes(cita.estado)) supabase.rpc('marcar_recordatorio_cita', { p_cita: cita.id }) }}>
            <MessageCircle size={16} /> {cita.recordatorio_enviado_en ? 'Reenviar recordatorio' : 'Enviar recordatorio'}
          </a>
          {accionesCita(cita.estado).filter((a) => a !== 'cancelada').map((a) => (
            <button key={a} className={a === 'confirmada' || a === 'atendida' ? 'btn' : 'chip'} disabled={ocupado} onClick={() => ejecutar('cambiar_estado_cita', { p_cita: cita.id, p_estado: a })}>
              {ETIQUETA_ACCION[a]}
            </button>
          ))}
          {(!cita.orden_id || orden?.estado === 'abierta') && !['cancelada', 'no_asistio'].includes(cita.estado) && <button className="btn" onClick={() => setModo('cobrar')}>{cita.orden_id ? 'Cobrar saldo' : 'Cobrar'}</button>}
          {accionesCita(cita.estado).length > 0 && <>
            {!cita.orden_id && <button className="chip" onClick={() => setModo('editar')}>Editar datos</button>}
            <button className="chip" onClick={() => setModo('reprogramar')}>Reprogramar</button>
            <button className="chip cita-peligro" onClick={() => setModo('cancelar')}>Cancelar cita</button>
          </>}
        </div>
      )}

      {modo === 'cancelar' && (
        <form className="cuenta-form" onSubmit={(e) => { e.preventDefault(); ejecutar('cambiar_estado_cita', { p_cita: cita.id, p_estado: 'cancelada', p_motivo: motivo }) }}>
          <label>Motivo de la cancelación<input className="input" autoFocus maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. la clienta reprogramará" /></label>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="chip" onClick={() => setModo('ver')}>Volver</button>
            <button className="btn cita-btn-peligro" disabled={ocupado || motivo.trim().length < 3}>Cancelar cita</button>
          </div>
        </form>
      )}

      {modo === 'editar' && (
        <form className="cuenta-form" onSubmit={(e) => { e.preventDefault(); ejecutar('editar_cita', { p_cita: cita.id, p_cliente: { nombre: ed.nombre.trim(), telefono: ed.telefono, email: ed.email.trim() }, p_servicio: ed.servicio, p_notas: ed.notas }) }}>
          <label>Clienta<input className="input" autoFocus maxLength={120} value={ed.nombre} onChange={(e) => setEd({ ...ed, nombre: e.target.value })} /></label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label>WhatsApp<input className="input" type="tel" inputMode="numeric" value={ed.telefono} onChange={(e) => setEd({ ...ed, telefono: e.target.value })} /></label>
            <label>Correo<input className="input" type="email" value={ed.email} onChange={(e) => setEd({ ...ed, email: e.target.value })} /></label>
          </div>
          <label>Servicio
            <select className="input" value={ed.servicio} onChange={(e) => setEd({ ...ed, servicio: e.target.value })}>
              {servicios.map((x) => <option key={x.id} value={x.id}>{x.nombre} · {textoDuracion(x.duracion_min)} · {formatearSoles(x.precio)}</option>)}
            </select>
          </label>
          {ed.servicio !== cita.producto_id && <p className="config-nota" style={{ margin: 0 }}>Al cambiar el servicio se recalculan la hora de término y el precio.</p>}
          <label>Notas<textarea className="input" rows={2} maxLength={500} value={ed.notas} onChange={(e) => setEd({ ...ed, notas: e.target.value })} /></label>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="chip" onClick={() => setModo('ver')}>Volver</button>
            <button className="btn" disabled={ocupado || ed.nombre.trim().length < 2}>Guardar cambios</button>
          </div>
        </form>
      )}

      {modo === 'cobrar' && (
        <form className="cuenta-form" onSubmit={(e) => { e.preventDefault(); ejecutar('cobrar_cita', { p_cita: cita.id, p_caja: cobro.caja || null, p_medio: cobro.medio, p_monto: cobro.monto === '' ? null : Number(cobro.monto), p_referencia: cobro.referencia.trim() || null }) }}>
          <p className="config-nota" style={{ margin: 0 }}>Se crea una orden de venta con el servicio y la cita queda como atendida. El comprobante electrónico se emitirá desde Ventas cuando esté activo.</p>
          <fieldset className="reservas-fieldset"><legend>Medio de pago</legend>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {MEDIOS.map(([v, n]) => <button key={v} type="button" className={`chip ${cobro.medio === v ? 'chip-active' : ''}`} aria-pressed={cobro.medio === v} onClick={() => setCobro({ ...cobro, medio: v })}>{n}</button>)}
            </div>
          </fieldset>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label>Monto (S/){cita.orden_id && <small> — vacío = todo el saldo</small>}<input className="input" type="number" min={0.01} step="0.01" value={cobro.monto} onChange={(e) => setCobro({ ...cobro, monto: e.target.value })} /></label>
            {cajas?.length > 0 && (
              <label>Caja
                <select className="input" value={cobro.caja} onChange={(e) => setCobro({ ...cobro, caja: e.target.value })}>
                  {cajas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                </select>
              </label>
            )}
          </div>
          {cobro.medio !== 'efectivo' && <label>N° de operación (opcional)<input className="input" maxLength={60} value={cobro.referencia} onChange={(e) => setCobro({ ...cobro, referencia: e.target.value })} /></label>}
          {!cita.orden_id && Number(cobro.monto) < Number(cita.precio) && <p className="config-nota" style={{ margin: 0 }}>Pago parcial: quedará un saldo de {formatearSoles(Number(cita.precio) - Number(cobro.monto || 0))}.</p>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="chip" onClick={() => setModo('ver')}>Volver</button>
            <button className="btn" disabled={ocupado || (cobro.monto !== '' && !(Number(cobro.monto) > 0))}>{ocupado ? 'Cobrando…' : cobro.monto === '' ? 'Cobrar saldo' : `Cobrar ${formatearSoles(cobro.monto)}`}</button>
          </div>
        </form>
      )}

      {modo === 'reprogramar' && (
        <form className="cuenta-form" onSubmit={(e) => { e.preventDefault(); ejecutar('reprogramar_cita', { p_cita: cita.id, p_inicio: instanteLima(rep.fecha, rep.hora), p_profesional: rep.profesional }) }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label>Fecha<input className="input" type="date" value={rep.fecha} onChange={(e) => setRep({ ...rep, fecha: e.target.value })} required /></label>
            <label>Hora<input className="input" type="time" step={300} value={rep.hora} onChange={(e) => setRep({ ...rep, hora: e.target.value })} required /></label>
          </div>
          <label>Profesional
            <select className="input" value={rep.profesional} onChange={(e) => setRep({ ...rep, profesional: e.target.value })}>
              {profesionales.filter((p) => p.activo || p.id === cita.profesional_id).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="chip" onClick={() => setModo('ver')}>Volver</button>
            <button className="btn" disabled={ocupado}>Guardar nuevo horario</button>
          </div>
        </form>
      )}
    </Modal>
  )
}

function NuevaCita({ inicial, localId, servicios, profesionales, onClose, onCreada }) {
  const [f, setF] = useState({
    servicio: servicios[0]?.id || '', profesional: inicial.profesional || profesionales[0]?.id || '',
    fecha: inicial.fecha, hora: inicial.hora || '10:00', nombre: '', telefono: '', notas: '',
  })
  const [aviso, setAviso] = useState('')
  const [guardando, setGuardando] = useState(false)
  const s = servicios.find((x) => x.id === f.servicio)

  async function enviar(e) {
    e.preventDefault()
    if (f.nombre.trim().length < 2) return setAviso('Escribe el nombre de la clienta.')
    if (!normalizarTelefono(f.telefono)) return setAviso('Revisa el número de WhatsApp (9 dígitos).')
    setAviso(''); setGuardando(true)
    const { error } = await supabase.rpc('agendar_cita', {
      p_local: localId, p_servicio: f.servicio, p_profesional: f.profesional, p_inicio: instanteLima(f.fecha, f.hora),
      p_cliente: { nombre: f.nombre.trim(), telefono: f.telefono }, p_notas: f.notas.trim() || null,
    })
    setGuardando(false)
    if (error) setAviso(mensajeErrorReservas(error, 'agendar la cita'))
    else onCreada(f.fecha)
  }

  return (
    <Modal title="Nueva cita" subtitle="Queda confirmada al guardarla." onClose={onClose} width={460}>
      <form className="cuenta-form" onSubmit={enviar}>
        <label>Servicio
          <select className="input" value={f.servicio} onChange={(e) => setF({ ...f, servicio: e.target.value })}>
            {servicios.map((x) => <option key={x.id} value={x.id}>{x.nombre} · {textoDuracion(x.duracion_min)} · {formatearSoles(x.precio)}</option>)}
          </select>
        </label>
        <label>Profesional
          <select className="input" value={f.profesional} onChange={(e) => setF({ ...f, profesional: e.target.value })}>
            {profesionales.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <label>Fecha<input className="input" type="date" value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} required /></label>
          <label>Hora<input className="input" type="time" step={300} value={f.hora} onChange={(e) => setF({ ...f, hora: e.target.value })} required /></label>
        </div>
        {s && <p className="config-nota" style={{ margin: 0 }}>Termina a las {(() => { const m = aMinutos(f.hora) + s.duracion_min; return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` })()}</p>}
        <label>Clienta<input className="input" autoFocus maxLength={120} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} /></label>
        <label>WhatsApp<input className="input" type="tel" inputMode="numeric" placeholder="987 654 321" value={f.telefono} onChange={(e) => setF({ ...f, telefono: e.target.value })} /></label>
        <label>Notas (opcional)<textarea className="input" rows={2} maxLength={500} value={f.notas} onChange={(e) => setF({ ...f, notas: e.target.value })} /></label>
        {aviso && <div className="aviso-error">{aviso}</div>}
        <button className="btn" type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Agendar'}</button>
      </form>
    </Modal>
  )
}
