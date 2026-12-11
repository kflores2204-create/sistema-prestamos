// Configuracion de la tienda por local (como IDPOS > Organizacion): spots, lugares de preparacion,
// canales de venta, metodos de pago, horarios de recojo y delivery, y ajustes generales.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Plus, Search, Trash2, Flag, ChefHat, Radio, CreditCard, Store, Bike, SlidersHorizontal, Wallet } from 'lucide-react'
import { supabase } from '../lib/supabase'
import Modal from '../components/Modal'
import { useLocalesReservas, SelectorLocal } from './Agenda'
import { CANALES, CANALES_PAGO, TIPOS_METODO, GRUPOS_AJUSTES, ajustesEfectivos, matrizCanales, tiposHabilitados } from '../lib/tienda'
import { TIPOS_ORDEN, nombreTipoOrden } from '../lib/estructuraLocal'
import { DIAS, validarRangos, mensajeErrorReservas } from '../lib/reservas'

// Misma estructura que Configuraciones > General: menu de secciones (icono, nombre y detalle) y panel.
const SECCIONES = [
  { id: 'spots', nombre: 'Spots', detalle: 'Zonas de trabajo, canales y lugares de preparación', icono: Flag },
  { id: 'lugares', nombre: 'Lugares de preparación', detalle: 'Cocina, barra, caja…', icono: ChefHat },
  { id: 'canales', nombre: 'Canales de venta', detalle: 'Qué tipos de orden se ofrecen por canal', icono: Radio },
  { id: 'pagos', nombre: 'Métodos de pago', detalle: 'Por canal y método por defecto', icono: CreditCard },
  { id: 'recojo', nombre: 'Horarios para recojo', detalle: 'Pedidos de recojo desde el ecommerce', icono: Store },
  { id: 'delivery', nombre: 'Horarios para delivery', detalle: 'Envíos y delivery express', icono: Bike },
  { id: 'ajustes', nombre: 'Configuraciones', detalle: 'Orden, impresoras, contable y más', icono: SlidersHorizontal },
]
const seccionValida = (id) => (SECCIONES.some((x) => x.id === id) ? id : 'spots')
const nombreCanal = (id) => CANALES.find((c) => c.id === id)?.nombre || id

export default function ConfiguracionTienda() {
  const { empresaActual, locales, localId, setLocalId, local } = useLocalesReservas()
  const [params, setParams] = useSearchParams()
  const seccion = seccionValida(params.get('seccion'))
  const [d, setD] = useState(null)
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')

  const cargar = useCallback(async () => {
    if (!localId || !empresaActual) return
    const r = await Promise.all([
      supabase.from('zonas_trabajo').select('*').eq('local_id', localId).order('numero', { nullsFirst: false }).order('orden'),
      supabase.from('cajas').select('id, nombre, activo').eq('local_id', localId).order('nombre'),
      supabase.from('lugares_preparacion').select('*').eq('local_id', localId).order('nombre'),
      supabase.from('zona_lugares').select('*'),
      supabase.from('local_canales').select('*').eq('local_id', localId),
      supabase.from('metodos_pago').select('*').order('orden'),
      supabase.from('local_metodos_pago').select('*').eq('local_id', localId),
      supabase.from('horarios_local').select('*').eq('local_id', localId).order('abre'),
      supabase.from('local_ajustes').select('*').eq('local_id', localId).maybeSingle(),
    ])
    const fallo = r.find((x) => x.error)
    if (fallo) {
      setError(/relation .* does not exist|schema cache/i.test(fallo.error.message)
        ? 'La configuración de tienda aún no está instalada en esta base (migración 0015).'
        : mensajeErrorReservas(fallo.error, 'cargar la configuración'))
      setD(null)
      return
    }
    setError('')
    const [zonas, cajas, lugares, zl, canales, metodos, lmp, horarios, aj] = r.map((x) => x.data)
    setD({ zonas, cajas, lugares, zl, canales, metodos, lmp, horarios, ajustes: aj?.ajustes || {} })
  }, [localId, empresaActual])
  useEffect(() => { setD(null); cargar() }, [cargar])

  const irA = (id) => setParams({ seccion: id }, { replace: true })
  function hecho(m) { setOk(m); setError(''); setTimeout(() => setOk(''), 2200); cargar() }
  const comun = { d, localId, empresaId: empresaActual?.id, setError, hecho }

  return (
    <div>
      <div className="pagina-cabecera">
        <h2>Tienda</h2>
        <SelectorLocal locales={locales} localId={localId} setLocalId={setLocalId} />
      </div>
      <p className="pagina-sub">Todo lo que hace funcionar las ventas de {local?.nombre || 'este local'}: dónde se atiende, qué canales y pagos acepta y en qué horarios.</p>
      {error && <div className="aviso-error" role="alert">{error}</div>}
      {ok && <div className="aviso-ok" role="status">{ok}</div>}
      <div className="config-layout">
        <nav className="config-nav" aria-label="Secciones de la tienda">
          {SECCIONES.map(({ id, nombre, detalle, icono: Icono }) => (
            <button key={id} type="button" className={`config-nav-item ${seccion === id ? 'activo' : ''}`} aria-current={seccion === id ? 'page' : undefined} onClick={() => irA(id)}>
              <Icono size={17} strokeWidth={2} />
              <span><strong>{nombre}</strong><small>{detalle}</small></span>
            </button>
          ))}
          {localId && (
            <Link to={`/locales/${localId}`} className="config-nav-item">
              <Wallet size={17} strokeWidth={2} />
              <span><strong>Cajas, pisos y series</strong><small>En la estructura del local</small></span>
            </Link>
          )}
        </nav>
        <section className="config-panel">
          {!d ? (!error && <p className="pagina-sub" role="status">Cargando…</p>) : <>
            {seccion === 'spots' && <Spots {...comun} />}
            {seccion === 'lugares' && <Lugares {...comun} />}
            {seccion === 'canales' && <Canales {...comun} />}
            {seccion === 'pagos' && <Pagos {...comun} />}
            {seccion === 'recojo' && <HorariosUso uso="recojo" titulo="Horarios para recojo" nota="Horas en que se aceptan pedidos de recojo desde el ecommerce." {...comun} />}
            {seccion === 'delivery' && <HorariosUso uso="delivery" titulo="Horarios para delivery" nota="Horas en que se aceptan órdenes de envío y delivery. Es distinto del horario de apertura del local." {...comun} />}
            {seccion === 'ajustes' && <Ajustes {...comun} />}
          </>}
        </section>
      </div>
    </div>
  )
}

function Spots({ d, localId, empresaId, setError, hecho }) {
  const [modal, setModal] = useState(null)
  const lugaresDe = (zid) => d.zl.filter((x) => x.zona_id === zid).map((x) => x.lugar_id)
  const caja = (id) => d.cajas.find((c) => c.id === id)?.nombre
  const habilitados = useMemo(() => new Set(d.canales.filter((c) => c.activo).map((c) => `${c.canal}:${c.tipo_orden}`)), [d.canales])

  async function guardar(f) {
    if (!f.nombre.trim()) return setError('Escribe el nombre del spot.')
    if (!f.canales_venta.length) return setError('Elige al menos un canal de venta.')
    const fila = {
      nombre: f.nombre.trim().toUpperCase(), descripcion: f.descripcion.trim() || null, numero: f.numero === '' ? null : Number(f.numero),
      capacidad: Number(f.capacidad) || 0, area_m2: f.area_m2 === '' ? null : Number(f.area_m2), caja_id: f.caja_id || null,
      tipos_orden: f.tipos_orden, canales_venta: f.canales_venta, activo: f.activo,
    }
    let id = f.id
    if (id) {
      const { error } = await supabase.from('zonas_trabajo').update(fila).eq('id', id)
      if (error) return setError(mensajeErrorReservas(error, 'guardar el spot'))
    } else {
      const { data, error } = await supabase.from('zonas_trabajo').insert({ ...fila, empresa_id: empresaId, local_id: localId, orden: d.zonas.length + 1 }).select('id').single()
      if (error) return setError(/duplicate/.test(error.message) ? 'Ya existe un spot con ese nombre.' : mensajeErrorReservas(error, 'crear el spot'))
      id = data.id
    }
    const antes = lugaresDe(id)
    const quitar = antes.filter((x) => !f.lugares.includes(x))
    const poner = f.lugares.filter((x) => !antes.includes(x))
    if (quitar.length) await supabase.from('zona_lugares').delete().eq('zona_id', id).in('lugar_id', quitar)
    if (poner.length) {
      const { error } = await supabase.from('zona_lugares').insert(poner.map((l) => ({ zona_id: id, lugar_id: l })))
      if (error) return setError(mensajeErrorReservas(error, 'asociar los lugares de preparación'))
    }
    setModal(null)
    hecho('Spot guardado.')
  }

  return (
    <div>
      <div className="seccion-cabecera">
        <h3>Spots</h3>
        <button className="btn" onClick={() => setModal({ nombre: '', descripcion: '', numero: d.zonas.length + 1, capacidad: 0, area_m2: '', caja_id: d.cajas[0]?.id || '', tipos_orden: [], canales_venta: ['punto_venta'], lugares: [], activo: true })}>
          <Plus size={16} strokeWidth={2.4} /> Crear nuevo spot
        </button>
      </div>
      <p className="pagina-sub">Un spot es una zona de trabajo donde se toman órdenes: salón, terraza, barra, delivery o un agregador como Rappi.</p>
      <table className="table-cards">
        <thead><tr><th>Nombre</th><th>N°</th><th>Capacidad</th><th>Caja</th><th>Tipos de orden</th><th>Canales</th><th>Preparación</th><th /></tr></thead>
        <tbody>
          {!d.zonas.length && <tr><td colSpan={8} data-label="" style={{ textAlign: 'center', color: 'var(--muted)' }}>Crea tu primer spot.</td></tr>}
          {d.zonas.map((z) => (
            <tr key={z.id} style={{ opacity: z.activo ? 1 : 0.55 }}>
              <td data-label="Nombre"><strong>{z.nombre}</strong>{z.descripcion && <small style={{ display: 'block', color: 'var(--muted)' }}>{z.descripcion}</small>}</td>
              <td data-label="N°">{z.numero ?? '—'}</td>
              <td data-label="Capacidad">{z.capacidad}</td>
              <td data-label="Caja">{caja(z.caja_id) || '—'}</td>
              <td data-label="Tipos de orden">{z.tipos_orden?.length ? z.tipos_orden.map(nombreTipoOrden).join(', ') : 'Todos'}</td>
              <td data-label="Canales">{z.canales_venta?.map(nombreCanal).join(', ') || '—'}</td>
              <td data-label="Preparación">{lugaresDe(z.id).map((l) => d.lugares.find((x) => x.id === l)?.nombre).filter(Boolean).join(', ') || '—'}</td>
              <td data-label=""><button className="chip" onClick={() => setModal({ ...z, descripcion: z.descripcion || '', numero: z.numero ?? '', area_m2: z.area_m2 ?? '', caja_id: z.caja_id || '', lugares: lugaresDe(z.id) })}>Editar</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {modal && (
        <Modal title={modal.id ? 'Editar spot' : 'Crear nuevo spot'} onClose={() => setModal(null)} width={600}>
          <form className="cuenta-form" onSubmit={(e) => { e.preventDefault(); guardar(modal) }}>
            <label>Nombre<input className="input" autoFocus maxLength={60} value={modal.nombre} onChange={(e) => setModal({ ...modal, nombre: e.target.value })} placeholder="Ej. SALÓN PRINCIPAL" /></label>
            <label>Descripción<input className="input" maxLength={120} value={modal.descripcion} onChange={(e) => setModal({ ...modal, descripcion: e.target.value })} placeholder="Ej. Pedidos en mesa" /></label>
            <div className="grid-3">
              <label>Número<input className="input" type="number" min={0} value={modal.numero} onChange={(e) => setModal({ ...modal, numero: e.target.value })} /></label>
              <label>Capacidad<input className="input" type="number" min={0} value={modal.capacidad} onChange={(e) => setModal({ ...modal, capacidad: e.target.value })} /></label>
              <label>Área (m²)<input className="input" type="number" min={0} step="0.01" value={modal.area_m2} onChange={(e) => setModal({ ...modal, area_m2: e.target.value })} /></label>
            </div>
            <label>Caja
              <select className="input" value={modal.caja_id} onChange={(e) => setModal({ ...modal, caja_id: e.target.value })}>
                <option value="">Sin caja</option>
                {d.cajas.filter((c) => c.activo || c.id === modal.caja_id).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
            </label>
            <fieldset className="reservas-fieldset"><legend>Canales de venta</legend>
              <div className="chips-wrap">
                {CANALES.map((c) => <Alternador key={c.id} activo={modal.canales_venta.includes(c.id)} onClick={() => setModal({ ...modal, canales_venta: alternar(modal.canales_venta, c.id) })}>{c.nombre}</Alternador>)}
              </div>
            </fieldset>
            <fieldset className="reservas-fieldset"><legend>Tipos de orden</legend>
              <div className="chips-wrap">
                {TIPOS_ORDEN.map((t) => {
                  const ok = modal.canales_venta.some((c) => habilitados.has(`${c}:${t.id}`))
                  return <Alternador key={t.id} activo={modal.tipos_orden.includes(t.id)} apagado={!ok} onClick={() => setModal({ ...modal, tipos_orden: alternar(modal.tipos_orden, t.id) })}>{t.nombre}</Alternador>
                })}
              </div>
              {modal.tipos_orden.some((t) => !modal.canales_venta.some((c) => habilitados.has(`${c}:${t}`))) && (
                <p className="config-nota" style={{ margin: '6px 0 0' }}>Algunos tipos no están activos en los canales elegidos. Actívalos en "Canales de venta" para que se ofrezcan.</p>
              )}
            </fieldset>
            <fieldset className="reservas-fieldset"><legend>Lugares de preparación</legend>
              {!d.lugares.length ? <p className="pagina-sub" style={{ margin: 0 }}>Aún no hay lugares de preparación. Créalos en su sección.</p> : (
                <div className="lista-interruptores">
                  {d.lugares.filter((l) => l.activo || modal.lugares.includes(l.id)).map((l) => (
                    <label key={l.id} className="interruptor-fila"><span>{l.nombre}{l.impresora && <small> · {l.impresora}</small>}</span>
                      <Interruptor activo={modal.lugares.includes(l.id)} onChange={() => setModal({ ...modal, lugares: alternar(modal.lugares, l.id) })} /></label>
                  ))}
                </div>
              )}
            </fieldset>
            <label className="reservas-check"><input type="checkbox" checked={modal.activo} onChange={(e) => setModal({ ...modal, activo: e.target.checked })} /> Activo</label>
            <button className="btn">Guardar</button>
          </form>
        </Modal>
      )}
    </div>
  )
}

function Lugares({ d, localId, empresaId, setError, hecho }) {
  const [modal, setModal] = useState(null)
  async function guardar(f) {
    if (!f.nombre.trim()) return setError('Escribe el nombre.')
    const fila = { nombre: f.nombre.trim().toUpperCase(), impresora: f.impresora.trim() || null, almacen: f.almacen.trim() || null, activo: f.activo }
    const { error } = f.id
      ? await supabase.from('lugares_preparacion').update(fila).eq('id', f.id)
      : await supabase.from('lugares_preparacion').insert({ ...fila, empresa_id: empresaId, local_id: localId })
    if (error) return setError(/duplicate/.test(error.message) ? 'Ya existe un lugar con ese nombre.' : mensajeErrorReservas(error, 'guardar el lugar'))
    setModal(null)
    hecho('Lugar de preparación guardado.')
  }
  const spots = (lid) => d.zl.filter((x) => x.lugar_id === lid).map((x) => d.zonas.find((z) => z.id === x.zona_id)?.nombre).filter(Boolean)
  return (
    <div>
      <div className="seccion-cabecera">
        <h3>Lugares de preparación</h3>
        <button className="btn" onClick={() => setModal({ nombre: '', impresora: '', almacen: '', activo: true })}><Plus size={16} strokeWidth={2.4} /> Nuevo lugar</button>
      </div>
      <p className="pagina-sub">Donde se prepara cada pedido (cocina, barra, jugos, vitrina). Cada uno imprime su comanda en su impresora y descarga inventario de su almacén.</p>
      <table className="table-cards">
        <thead><tr><th>Nombre</th><th>Impresora</th><th>Almacén</th><th>Spots</th><th /></tr></thead>
        <tbody>
          {!d.lugares.length && <tr><td colSpan={5} data-label="" style={{ textAlign: 'center', color: 'var(--muted)' }}>Ejemplo: COCINA, BARRA, JUGOS.</td></tr>}
          {d.lugares.map((l) => (
            <tr key={l.id} style={{ opacity: l.activo ? 1 : 0.55 }}>
              <td data-label="Nombre"><strong>{l.nombre}</strong></td>
              <td data-label="Impresora">{l.impresora || '—'}</td>
              <td data-label="Almacén">{l.almacen || '—'}</td>
              <td data-label="Spots">{spots(l.id).join(', ') || '—'}</td>
              <td data-label=""><button className="chip" onClick={() => setModal({ ...l, impresora: l.impresora || '', almacen: l.almacen || '' })}>Editar</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {modal && (
        <Modal title={modal.id ? 'Editar lugar de preparación' : 'Nuevo lugar de preparación'} onClose={() => setModal(null)}>
          <form className="cuenta-form" onSubmit={(e) => { e.preventDefault(); guardar(modal) }}>
            <label>Nombre<input className="input" autoFocus maxLength={60} value={modal.nombre} onChange={(e) => setModal({ ...modal, nombre: e.target.value })} /></label>
            <label>Impresora<input className="input" maxLength={80} placeholder="Nombre o IP de la impresora" value={modal.impresora} onChange={(e) => setModal({ ...modal, impresora: e.target.value })} /></label>
            <label>Almacén<input className="input" maxLength={80} placeholder="Se conectará con Inventario" value={modal.almacen} onChange={(e) => setModal({ ...modal, almacen: e.target.value })} /></label>
            <label className="reservas-check"><input type="checkbox" checked={modal.activo} onChange={(e) => setModal({ ...modal, activo: e.target.checked })} /> Activo</label>
            <button className="btn">Guardar</button>
          </form>
        </Modal>
      )}
    </div>
  )
}

function Canales({ d, localId, empresaId, setError, hecho }) {
  const m = matrizCanales(d.canales)
  async function cambiar(canal, tipo) {
    const { error } = await supabase.from('local_canales').upsert({ local_id: localId, empresa_id: empresaId, canal, tipo_orden: tipo, activo: !m[`${canal}:${tipo}`] })
    if (error) setError(mensajeErrorReservas(error, 'cambiar el canal'))
    else hecho('Canal actualizado.')
  }
  return (
    <div>
      <div className="seccion-cabecera"><h3>Canales de venta</h3></div>
      <p className="pagina-sub">Por dónde entran las ventas y qué tipos de orden acepta cada canal. Solo lo activado se puede asignar a los spots y mostrar en la tienda.</p>
      {CANALES.map((c) => (
        <div key={c.id} className="canal-bloque">
          <h4>{c.nombre} <small>{c.detalle}</small></h4>
          <div className="canal-grid">
            {TIPOS_ORDEN.map((t) => (
              <label key={t.id} className="canal-tarjeta"><span>{t.nombre}</span><Interruptor activo={!!m[`${c.id}:${t.id}`]} onChange={() => cambiar(c.id, t.id)} etiqueta={`${t.nombre} en ${c.nombre}`} /></label>
            ))}
          </div>
        </div>
      ))}
      {tiposHabilitados(d.canales, 'punto_venta').length === 0 && <p className="config-nota">Activa al menos un tipo en Punto de ventas para vender en el local.</p>}
    </div>
  )
}

function Pagos({ d, localId, empresaId, setError, hecho }) {
  const [buscar, setBuscar] = useState('')
  const [todos, setTodos] = useState(false)
  const estado = (canal, metodo) => d.lmp.find((x) => x.canal === canal && x.metodo === metodo)
  async function alternarMetodo(canal, metodo) {
    const e = estado(canal, metodo)
    const activo = !(e?.activo)
    const { error } = await supabase.from('local_metodos_pago').upsert({ local_id: localId, empresa_id: empresaId, canal, metodo, activo, por_defecto: activo ? !!e?.por_defecto : false })
    if (error) setError(mensajeErrorReservas(error, 'cambiar el método de pago'))
    else hecho('Método de pago actualizado.')
  }
  async function porDefecto(canal, metodo) {
    await supabase.from('local_metodos_pago').update({ por_defecto: false }).eq('local_id', localId).eq('canal', canal).eq('por_defecto', true)
    if (!metodo) return hecho('Método por defecto quitado.')
    const { error } = await supabase.from('local_metodos_pago').upsert({ local_id: localId, empresa_id: empresaId, canal, metodo, activo: true, por_defecto: true })
    if (error) setError(mensajeErrorReservas(error, 'elegir el método por defecto'))
    else hecho('Método por defecto actualizado.')
  }
  const q = buscar.trim().toLowerCase()
  return (
    <div>
      <div className="seccion-cabecera"><h3>Métodos de pago</h3></div>
      {CANALES_PAGO.map((c) => {
        const disponibles = d.metodos.filter((x) => x.canales.includes(c.id))
        const activos = disponibles.filter((x) => estado(c.id, x.codigo)?.activo)
        const lista = disponibles.filter((x) => (!q || x.nombre.toLowerCase().includes(q)) && (todos || c.id !== 'punto_venta' || q || estado(c.id, x.codigo)?.activo || x.orden <= 17))
        const def = d.lmp.find((x) => x.canal === c.id && x.por_defecto)?.metodo || ''
        return (
          <div key={c.id} className="canal-bloque">
            <div className="seccion-cabecera">
              <h4>{c.nombre} <small>{activos.length} activos</small></h4>
              <label className="filtro-fecha">Por defecto
                <select className="input" value={def} onChange={(e) => porDefecto(c.id, e.target.value)}>
                  <option value="">Seleccione una opción</option>
                  {activos.map((x) => <option key={x.codigo} value={x.codigo}>{x.nombre}</option>)}
                </select>
              </label>
            </div>
            {c.id === 'punto_venta' && (
              <div className="search-box" style={{ display: 'flex', alignItems: 'center', gap: 6, maxWidth: 'none', marginBottom: 10 }}>
                <Search size={16} aria-hidden="true" /><input className="input" placeholder="Buscar método de pago" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
              </div>
            )}
            <div className="canal-grid metodos">
              {lista.map((x) => (
                <label key={x.codigo} className="canal-tarjeta">
                  <span>{x.nombre} <em className="chip-mini">{TIPOS_METODO[x.tipo]}</em></span>
                  <Interruptor activo={!!estado(c.id, x.codigo)?.activo} onChange={() => alternarMetodo(c.id, x.codigo)} etiqueta={`${x.nombre} en ${c.nombre}`} />
                </label>
              ))}
            </div>
            {c.id === 'punto_venta' && !q && <button className="chip" style={{ marginTop: 8 }} onClick={() => setTodos(!todos)}>{todos ? 'Ver menos' : 'Ver todos'}</button>}
          </div>
        )
      })}
      <p className="config-nota">El cobro en caja hoy registra efectivo, Yape, Plin, tarjeta y transferencia. Los demás métodos se conectarán al registrar pagos.</p>
    </div>
  )
}

function HorariosUso({ uso, titulo, nota, d, localId, empresaId, setError, hecho }) {
  const hoy = new Date().getDay()
  const [dia, setDia] = useState(hoy)
  const [nuevo, setNuevo] = useState(null)
  const del = (x) => d.horarios.filter((h) => h.uso === uso && h.dia_semana === x)

  async function crear(e) {
    e.preventDefault()
    const dias = [dia, ...nuevo.repetir.filter((x) => x !== dia)]
    for (const x of dias) {
      const m = validarRangos([...del(x).map((h) => ({ abre: h.abre.slice(0, 5), cierra: h.cierra.slice(0, 5) })), { abre: nuevo.abre, cierra: nuevo.cierra }])
      if (m) return setError(`${DIAS[x]}: ${m}`)
    }
    const { error } = await supabase.from('horarios_local').insert(dias.map((x) => ({ empresa_id: empresaId, local_id: localId, uso, dia_semana: x, abre: nuevo.abre, cierra: nuevo.cierra })))
    if (error) return setError(mensajeErrorReservas(error, 'guardar el horario'))
    setNuevo(null)
    hecho('Horario guardado.')
  }
  async function borrar(id) {
    const { error } = await supabase.from('horarios_local').delete().eq('id', id)
    if (error) setError(mensajeErrorReservas(error, 'quitar el horario'))
    else hecho('Horario quitado.')
  }

  return (
    <div>
      <div className="seccion-cabecera"><h3>{titulo}</h3></div>
      <p className="pagina-sub">{nota}</p>
      <div className="dias-chips" role="tablist">
        {[0, 1, 2, 3, 4, 5, 6].map((x) => (
          <button key={x} role="tab" aria-selected={dia === x} className={dia === x ? 'sel' : ''} onClick={() => setDia(x)}>
            {DIAS[x]}{del(x).length > 0 && <em>{del(x).length}</em>}
          </button>
        ))}
      </div>
      <div className="seccion-cabecera" style={{ marginTop: 14 }}>
        <h4>Horarios registrados · {DIAS[dia]}</h4>
        <button className="btn" onClick={() => setNuevo({ abre: '09:00', cierra: '18:00', repetir: [] })}><Plus size={16} strokeWidth={2.4} /> Nuevo horario</button>
      </div>
      {!del(dia).length ? <p className="pagina-sub">Sin horarios: este día no se aceptan pedidos de {uso}.</p> : (
        <ul className="lista-horarios">
          {del(dia).map((h) => (
            <li key={h.id}><strong>{h.abre.slice(0, 5)} – {h.cierra.slice(0, 5)}</strong>
              <button className="icono-boton" aria-label="Quitar horario" onClick={() => borrar(h.id)}><Trash2 size={16} /></button></li>
          ))}
        </ul>
      )}
      {nuevo && (
        <Modal title={`Nuevo horario de ${uso}`} subtitle={DIAS[dia]} onClose={() => setNuevo(null)}>
          <form className="cuenta-form" onSubmit={crear}>
            <div className="grid-2">
              <label>Desde<input className="input" type="time" step={900} value={nuevo.abre} onChange={(e) => setNuevo({ ...nuevo, abre: e.target.value })} /></label>
              <label>Hasta<input className="input" type="time" step={900} value={nuevo.cierra} onChange={(e) => setNuevo({ ...nuevo, cierra: e.target.value })} /></label>
            </div>
            <fieldset className="reservas-fieldset"><legend>Repetir en otros días</legend>
              <div className="chips-wrap">
                {[1, 2, 3, 4, 5, 6, 0].filter((x) => x !== dia).map((x) => (
                  <Alternador key={x} activo={nuevo.repetir.includes(x)} onClick={() => setNuevo({ ...nuevo, repetir: alternar(nuevo.repetir, x) })}>{DIAS[x]}</Alternador>
                ))}
              </div>
            </fieldset>
            <button className="btn">Guardar</button>
          </form>
        </Modal>
      )}
    </div>
  )
}

function Ajustes({ d, localId, empresaId, setError, hecho }) {
  const [v, setV] = useState(() => ajustesEfectivos(d.ajustes))
  const [guardando, setGuardando] = useState(false)
  async function guardar(nuevo, msg = 'Configuración guardada.') {
    setV(nuevo); setGuardando(true)
    const { data: u } = await supabase.auth.getUser()
    const { error } = await supabase.from('local_ajustes').upsert({ local_id: localId, empresa_id: empresaId, ajustes: nuevo, actualizado_en: new Date().toISOString(), actualizado_por: u?.user?.id })
    setGuardando(false)
    if (error) setError(mensajeErrorReservas(error, 'guardar la configuración'))
    else hecho(msg)
  }
  return (
    <div>
      <div className="seccion-cabecera"><h3>Configuraciones</h3>{guardando && <span className="pagina-sub" style={{ margin: 0 }}>Guardando…</span>}</div>
      <p className="pagina-sub">Ajustes de funcionamiento de la tienda. Los marcados con <span className="chip-mini aplica">aplica</span> ya los usa el sistema; el resto queda guardado para los módulos que vienen.</p>
      <div className="ajustes-grid">
        <div className="ajustes-grupo">
          <h4>Montos mínimos</h4>
          {[['monto_minimo_compra', 'Monto mínimo de compra'], ['monto_minimo_delivery_gratis', 'Monto mínimo para delivery gratis']].map(([k, n]) => (
            <label key={k} className="interruptor-fila"><span>{n}</span>
              <input className="input" style={{ width: 110 }} type="number" min={0} step="0.01" defaultValue={v[k] ?? ''}
                onBlur={(e) => { const x = e.target.value === '' ? null : Number(e.target.value); if (x !== v[k]) guardar({ ...v, [k]: x }) }} /></label>
          ))}
        </div>
        {GRUPOS_AJUSTES.map((g) => (
          <div key={g.id} className="ajustes-grupo">
            <h4>{g.nombre}</h4>
            {g.ajustes.map(([k, n, , aplica]) => (
              <label key={k} className="interruptor-fila"><span>{n}{aplica && <em className="chip-mini aplica">aplica</em>}</span>
                <Interruptor activo={!!v[k]} onChange={() => guardar({ ...v, [k]: !v[k] })} etiqueta={n} /></label>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

function alternar(lista, x) { return lista.includes(x) ? lista.filter((y) => y !== x) : [...lista, x] }

function Alternador({ activo, apagado, onClick, children }) {
  return <button type="button" className={`chip ${activo ? 'chip-active' : ''} ${apagado && !activo ? 'chip-apagado' : ''}`} aria-pressed={activo} onClick={onClick}>{children}</button>
}

export function Interruptor({ activo, onChange, etiqueta }) {
  return (
    <button type="button" role="switch" aria-checked={activo} aria-label={etiqueta} className={`interruptor ${activo ? 'on' : ''}`}
      onClick={(e) => { e.preventDefault(); onChange() }}><span /></button>
  )
}
