// Pagina PUBLICA de reservas de un local: /reservar/:slug (sin iniciar sesion).
// Solo usa 3 funciones de la base (reservas_publico, reservas_disponibilidad, reservar_cita);
// la disponibilidad, el precio y la duracion los decide el servidor.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import {
  diasReservables, fechaCorta, fechaLarga, horarioPorDia, textoHorarioDia, textoDuracion, formatearSoles,
  normalizarTelefono, enlaceWhatsApp, mensajeReservaCliente, mensajeErrorReservas, DIAS, horaEnZona,
} from '../lib/reservas'
import '../reservar.css'

const PASOS = ['Servicio', 'Fecha y hora', 'Tus datos']

function franja(hora) {
  const h = Number(hora.slice(0, 2))
  return h < 12 ? 'Mañana' : h < 18 ? 'Tarde' : 'Noche'
}

function archivoCalendario({ titulo, inicio, fin, lugar }) {
  const f = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Confianza OS//Reservas//ES', 'BEGIN:VEVENT',
    `UID:${f(inicio)}-${Math.random().toString(36).slice(2)}@confianza`, `DTSTAMP:${f(new Date())}`,
    `DTSTART:${f(inicio)}`, `DTEND:${f(fin)}`, `SUMMARY:${titulo}`, lugar ? `LOCATION:${lugar}` : '',
    'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', `DESCRIPTION:${titulo}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR']
    .filter(Boolean).join('\r\n')
  return URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }))
}

export default function ReservarPublico() {
  const { slug } = useParams()
  const [params] = useSearchParams()
  const [agenda, setAgenda] = useState(null)
  const [errorCarga, setErrorCarga] = useState('')
  const [paso, setPaso] = useState(0)
  const [servicio, setServicio] = useState(null)
  const [profesional, setProfesional] = useState('')
  const [fecha, setFecha] = useState('')
  const [horas, setHoras] = useState(null)
  const [hora, setHora] = useState('')
  const [datos, setDatos] = useState({ nombre: '', telefono: '', email: '', notas: '' })
  const [aviso, setAviso] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [reserva, setReserva] = useState(null)
  const tiraRef = useRef(null)
  const tituloRef = useRef(null)

  useEffect(() => {
    supabase.rpc('reservas_publico', { p_slug: slug }).then(({ data, error }) => {
      if (error) setErrorCarga(/no disponible/i.test(error.message) ? 'Esta agenda no está disponible.' : mensajeErrorReservas(error, 'cargar la agenda'))
      else {
        setAgenda(data)
        document.title = `Reservar · ${data.local}`
        // Viene desde la web del negocio con un servicio elegido: se salta al paso de fecha y hora
        const elegido = data.servicios.find((x) => x.id === params.get('servicio'))
        if (elegido) { setServicio(elegido); setPaso(1) }
      }
    })
  }, [slug]) // eslint-disable-line react-hooks/exhaustive-deps

  const dias = useMemo(() => agenda ? diasReservables(agenda.hoy, Math.min(agenda.anticipacion_max_dias, 60), agenda.horarios) : [], [agenda])
  const horarioSemana = useMemo(() => horarioPorDia(agenda?.horarios), [agenda])
  const categorias = useMemo(() => {
    const g = new Map()
    for (const s of agenda?.servicios || []) {
      const c = s.categoria || 'Servicios'
      if (!g.has(c)) g.set(c, [])
      g.get(c).push(s)
    }
    return [...g.entries()]
  }, [agenda])
  const profesionalesDelServicio = useMemo(() => (agenda?.profesionales || [])
    .filter((p) => !servicio || !p.servicios?.length || p.servicios.includes(servicio.id)), [agenda, servicio])

  // Primer dia abierto por defecto al llegar al paso 2
  useEffect(() => {
    if (paso === 1 && !fecha) {
      const primero = dias.find((d) => d.abierto)
      if (primero) setFecha(primero.iso)
    }
  }, [paso, fecha, dias])

  // Horas libres: se piden al servidor cada vez que cambia servicio, dia o profesional
  useEffect(() => {
    if (paso !== 1 || !servicio || !fecha) return
    let vigente = true
    setHoras(null); setHora('')
    supabase.rpc('reservas_disponibilidad', { p_slug: slug, p_servicio: servicio.id, p_fecha: fecha, p_profesional: profesional || null })
      .then(({ data, error }) => {
        if (!vigente) return
        if (error) { setAviso(mensajeErrorReservas(error, 'ver los horarios')); setHoras([]) }
        else setHoras(data || [])
      })
    return () => { vigente = false }
  }, [paso, servicio, fecha, profesional, slug])

  useEffect(() => { tituloRef.current?.focus() }, [paso, reserva])

  function irA(n) { setAviso(''); setPaso(n); window.scrollTo({ top: 0, behavior: 'smooth' }) }

  async function confirmar(e) {
    e.preventDefault()
    setAviso('')
    if (datos.nombre.trim().length < 2) return setAviso('Escribe tu nombre.')
    if (!normalizarTelefono(datos.telefono)) return setAviso('Revisa tu número de WhatsApp (9 dígitos).')
    if (datos.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(datos.email.trim())) return setAviso('Revisa tu correo o déjalo vacío.')
    setEnviando(true)
    const { data, error } = await supabase.rpc('reservar_cita', {
      p_slug: slug, p_servicio: servicio.id, p_fecha: fecha, p_hora: hora, p_profesional: profesional || null,
      p_nombre: datos.nombre.trim(), p_telefono: datos.telefono, p_email: datos.email.trim() || null, p_notas: datos.notas.trim() || null,
    })
    setEnviando(false)
    if (error) {
      const msg = mensajeErrorReservas(error, 'reservar')
      setAviso(msg)
      if (/disponible/i.test(msg)) { setHora(''); setPaso(1) } // el horario se tomo: volver a elegir
      return
    }
    setReserva(data)
  }

  if (errorCarga) {
    return (
      <div className="rv"><div className="rv-wrap rv-centro">
        <h1 className="rv-titulo">Reservas</h1>
        <p className="rv-sub">{errorCarga}</p>
      </div></div>
    )
  }
  if (!agenda) return <div className="rv"><div className="rv-wrap rv-centro" role="status"><div className="rv-cargando" /> <span className="rv-sub">Cargando agenda…</span></div></div>

  const demo = agenda.modo !== 'produccion'

  if (reserva) {
    const inicio = new Date(reserva.inicio)
    const texto = mensajeReservaCliente({ local: agenda.local, servicio: reserva.servicio, fechaISO: fecha, hora, nombre: datos.nombre.trim(), numero: reserva.numero })
    return (
      <div className="rv">
        {demo && <div className="rv-demo">Modo demo: esta reserva es de prueba.</div>}
        <div className="rv-wrap">
          <div className="rv-ok-icono" aria-hidden="true">✓</div>
          <h1 className="rv-titulo rv-centro-texto" tabIndex={-1} ref={tituloRef}>¡Reserva registrada!</h1>
          <p className="rv-sub rv-centro-texto">Te esperamos, {datos.nombre.trim().split(/\s+/)[0]}.</p>
          <div className="rv-resumen">
            <div><span>Servicio</span><strong>{reserva.servicio}</strong></div>
            <div><span>Fecha</span><strong>{fechaLarga(fecha)}</strong></div>
            <div><span>Hora</span><strong>{horaEnZona(inicio, agenda.zona_horaria)} – {horaEnZona(reserva.fin, agenda.zona_horaria)}</strong></div>
            {reserva.profesional && <div><span>Te atiende</span><strong>{reserva.profesional}</strong></div>}
            <div><span>Precio</span><strong>{formatearSoles(reserva.precio)}</strong></div>
            <div><span>N° de reserva</span><strong>{reserva.numero}</strong></div>
          </div>
          {agenda.mensaje_confirmacion && <p className="rv-nota">{agenda.mensaje_confirmacion}</p>}
          <div className="rv-acciones-col">
            {agenda.whatsapp && <a className="rv-btn rv-btn-wa" href={enlaceWhatsApp(agenda.whatsapp, texto)} target="_blank" rel="noreferrer">Confirmar por WhatsApp</a>}
            <a className="rv-btn rv-btn-sec" download="reserva.ics"
               href={archivoCalendario({ titulo: `${reserva.servicio} · ${agenda.local}`, inicio: reserva.inicio, fin: reserva.fin, lugar: agenda.direccion })}>
              Agregar a mi calendario
            </a>
            <button className="rv-enlace" onClick={() => { setReserva(null); setServicio(null); setFecha(''); setHora(''); setPaso(0) }}>Hacer otra reserva</button>
          </div>
        </div>
      </div>
    )
  }

  const puedeSeguir = [!!servicio, !!hora, true][paso]
  const porFranja = (horas || []).reduce((acc, h) => { (acc[franja(h.hora)] ||= []).push(h); return acc }, {})

  return (
    <div className="rv">
      {demo && <div className="rv-demo">Modo demo: las reservas son de prueba.</div>}
      <header className="rv-cabecera">
        <div className="rv-wrap">
          <p className="rv-eyebrow">Reserva tu cita</p>
          <h1 className="rv-marca">{agenda.local}</h1>
          {agenda.direccion && <p className="rv-sub">{agenda.direccion}</p>}
          <ol className="rv-pasos" aria-label="Pasos">
            {PASOS.map((p, i) => (
              <li key={p} className={i === paso ? 'activo' : i < paso ? 'hecho' : ''} aria-current={i === paso ? 'step' : undefined}>
                <button type="button" disabled={i > paso} onClick={() => irA(i)}><span>{i < paso ? '✓' : i + 1}</span>{p}</button>
              </li>
            ))}
          </ol>
        </div>
      </header>

      <main className="rv-wrap rv-cuerpo">
        {aviso && <div className="rv-aviso" role="alert">{aviso}</div>}

        {paso === 0 && (
          <section>
            <h2 className="rv-titulo" tabIndex={-1} ref={tituloRef}>¿Qué servicio quieres?</h2>
            {!agenda.servicios.length && <p className="rv-sub">Aún no hay servicios disponibles para reservar.</p>}
            {categorias.map(([cat, lista]) => (
              <div key={cat} className="rv-grupo">
                {categorias.length > 1 && <h3 className="rv-grupo-titulo">{cat}</h3>}
                <div className="rv-servicios">
                  {lista.map((s) => (
                    <button key={s.id} type="button" className={`rv-servicio ${servicio?.id === s.id ? 'sel' : ''}`} aria-pressed={servicio?.id === s.id}
                      onClick={() => { setServicio(s); setProfesional(''); setHora('') }}>
                      {s.imagen && <img src={s.imagen} alt="" loading="lazy" />}
                      <div className="rv-servicio-txt">
                        <strong>{s.nombre}</strong>
                        {s.descripcion && <p>{s.descripcion}</p>}
                        <div className="rv-servicio-meta"><span>{textoDuracion(s.duracion)}</span><span className="rv-precio">{formatearSoles(s.precio)}</span></div>
                      </div>
                      <span className="rv-check" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <details className="rv-horario">
              <summary>Horario de atención</summary>
              <ul>{[1, 2, 3, 4, 5, 6, 0].map((d) => <li key={d}><span>{DIAS[d]}</span><span>{textoHorarioDia(horarioSemana[d])}</span></li>)}</ul>
            </details>
          </section>
        )}

        {paso === 1 && servicio && (
          <section>
            <h2 className="rv-titulo" tabIndex={-1} ref={tituloRef}>Elige el día y la hora</h2>
            <p className="rv-sub">{servicio.nombre} · {textoDuracion(servicio.duracion)}</p>

            {profesionalesDelServicio.length > 1 && (
              <div className="rv-campo">
                <span className="rv-etiqueta">¿Con quién?</span>
                <div className="rv-chips" role="radiogroup">
                  <button type="button" role="radio" aria-checked={!profesional} className={!profesional ? 'sel' : ''} onClick={() => setProfesional('')}>Sin preferencia</button>
                  {profesionalesDelServicio.map((p) => (
                    <button key={p.id} type="button" role="radio" aria-checked={profesional === p.id} className={profesional === p.id ? 'sel' : ''} onClick={() => setProfesional(p.id)}>
                      <span className="rv-punto" style={{ background: p.color }} />{p.nombre}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="rv-campo">
              <span className="rv-etiqueta">Día</span>
              <div className="rv-dias" ref={tiraRef} role="radiogroup" aria-label="Día">
                {dias.map((d) => {
                  const c = fechaCorta(d.iso)
                  return (
                    <button key={d.iso} type="button" role="radio" aria-checked={fecha === d.iso} disabled={!d.abierto}
                      className={`rv-dia ${fecha === d.iso ? 'sel' : ''}`} onClick={() => setFecha(d.iso)}
                      aria-label={`${fechaLarga(d.iso)}${d.abierto ? '' : ', cerrado'}`}>
                      <span>{d.iso === agenda.hoy ? 'Hoy' : c.dia}</span><strong>{c.numero}</strong><span>{c.mes}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="rv-campo" aria-live="polite">
              <span className="rv-etiqueta">Hora {fecha && <em>· {fechaLarga(fecha)}</em>}</span>
              {horas === null && <div className="rv-horas rv-esqueleto">{Array.from({ length: 8 }).map((_, i) => <span key={i} />)}</div>}
              {horas?.length === 0 && (
                <div className="rv-vacio">
                  <p>No quedan horarios este día.</p>
                  <button type="button" className="rv-enlace" onClick={() => {
                    const i = dias.findIndex((d) => d.iso === fecha)
                    const sig = dias.slice(i + 1).find((d) => d.abierto)
                    if (sig) setFecha(sig.iso)
                  }}>Ver el siguiente día disponible →</button>
                </div>
              )}
              {horas?.length > 0 && ['Mañana', 'Tarde', 'Noche'].filter((f) => porFranja[f]).map((f) => (
                <div key={f} className="rv-franja">
                  <span className="rv-franja-titulo">{f}</span>
                  <div className="rv-horas" role="radiogroup" aria-label={f}>
                    {porFranja[f].map((h) => (
                      <button key={h.hora} type="button" role="radio" aria-checked={hora === h.hora} className={hora === h.hora ? 'sel' : ''} onClick={() => setHora(h.hora)}>
                        {h.hora}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {paso === 2 && (
          <section>
            <h2 className="rv-titulo" tabIndex={-1} ref={tituloRef}>Tus datos</h2>
            <p className="rv-sub">Te contactaremos por WhatsApp para confirmar.</p>
            <div className="rv-resumen rv-resumen-mini">
              <div><span>{servicio.nombre}</span><strong>{formatearSoles(servicio.precio)}</strong></div>
              <div><span>{fechaLarga(fecha)}</span><strong>{hora}</strong></div>
            </div>
            <form id="rv-form" onSubmit={confirmar} noValidate>
              <label className="rv-campo">
                <span className="rv-etiqueta">Nombre y apellido</span>
                <input className="rv-input" autoComplete="name" maxLength={120} value={datos.nombre} onChange={(e) => setDatos({ ...datos, nombre: e.target.value })} required />
              </label>
              <label className="rv-campo">
                <span className="rv-etiqueta">WhatsApp</span>
                <div className="rv-tel"><span>+51</span>
                  <input className="rv-input" type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="987 654 321" maxLength={15}
                    value={datos.telefono} onChange={(e) => setDatos({ ...datos, telefono: e.target.value })} required />
                </div>
              </label>
              <label className="rv-campo">
                <span className="rv-etiqueta">Correo <em>(opcional)</em></span>
                <input className="rv-input" type="email" autoComplete="email" maxLength={120} value={datos.email} onChange={(e) => setDatos({ ...datos, email: e.target.value })} />
              </label>
              <label className="rv-campo">
                <span className="rv-etiqueta">¿Algo que debamos saber? <em>(opcional)</em></span>
                <textarea className="rv-input" rows={3} maxLength={500} placeholder="Alergias, primera vez, referencias…" value={datos.notas} onChange={(e) => setDatos({ ...datos, notas: e.target.value })} />
              </label>
            </form>
          </section>
        )}
      </main>

      <div className="rv-barra">
        <div className="rv-wrap rv-barra-int">
          <div className="rv-barra-info">
            {servicio ? <><strong>{servicio.nombre}</strong><span>{hora ? `${fechaCorta(fecha).dia} ${fechaCorta(fecha).numero} · ${hora}` : textoDuracion(servicio.duracion)} · {formatearSoles(servicio.precio)}</span></>
              : <span>Elige un servicio para continuar</span>}
          </div>
          {paso > 0 && <button type="button" className="rv-btn rv-btn-sec rv-btn-chico" onClick={() => irA(paso - 1)}>Atrás</button>}
          {paso < 2
            ? <button type="button" className="rv-btn" disabled={!puedeSeguir} onClick={() => irA(paso + 1)}>Continuar</button>
            : <button type="submit" form="rv-form" className="rv-btn" disabled={enviando}>{enviando ? 'Reservando…' : 'Confirmar reserva'}</button>}
        </div>
      </div>
    </div>
  )
}
