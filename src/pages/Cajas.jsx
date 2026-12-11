// Operacion de cajas: estado de cada caja, apertura, movimientos manuales, cierre con arqueo y
// cuenta de deposito (PEN/USD) con su historial. La base aplica permisos y caja ciega.
import { useCallback, useEffect, useState } from 'react'
import { Lock, Unlock, ArrowDownCircle, ArrowUpCircle, Download, History } from 'lucide-react'
import { supabase } from '../lib/supabase'
import Modal from '../components/Modal'
import { useLocalesReservas, SelectorLocal } from './Agenda'
import { CONCEPTOS_CAJA, numeroOV, aCsv, descargarArchivo, redondear } from '../lib/ventas'
import { formatearSoles, fechaISOEnZona, horaEnZona, instanteLima, sumarDias, mensajeErrorReservas } from '../lib/reservas'
import { DetalleOrden } from './OrdenesVenta'

const usd = (n) => `US$ ${Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const dinero = (n, m) => (m === 'USD' ? usd(n) : formatearSoles(n))

export default function Cajas() {
  const { locales, localId, setLocalId, local } = useLocalesReservas()
  const [cajas, setCajas] = useState(null)
  const [error, setError] = useState('')
  const [accion, setAccion] = useState(null) // { tipo: 'abrir'|'movimiento'|'cerrar'|'historial', caja }
  const [resultado, setResultado] = useState(null)

  const cargar = useCallback(async () => {
    if (!localId) return
    const { data, error: e } = await supabase.from('cajas').select('id, nombre, caja_ciega, visible').eq('local_id', localId).eq('activo', true).order('nombre')
    if (e) { setError(mensajeErrorReservas(e, 'cargar las cajas')); setCajas([]); return }
    const resumenes = await Promise.all((data || []).map((c) => supabase.rpc('resumen_caja', { p_caja: c.id })))
    setError('')
    setCajas((data || []).map((c, i) => ({ ...c, r: resumenes[i].data, err: resumenes[i].error })).filter((c) => !c.err))
  }, [localId])
  useEffect(() => { setCajas(null); cargar() }, [cargar])

  if (locales && !locales.length) return <div><h2>Cajas</h2><p className="pagina-sub">Primero crea un local.</p></div>

  return (
    <div>
      <div className="pagina-cabecera">
        <h2>Cajas</h2>
        <SelectorLocal locales={locales} localId={localId} setLocalId={setLocalId} />
      </div>
      <p className="pagina-sub">Abre la caja al iniciar el turno, registra ingresos y egresos fuera de las ventas, y ciérrala contando el efectivo. Los cobros en efectivo y los vueltos se registran solos.</p>
      {local?.modo === 'demo' && <p className="config-nota" style={{ marginTop: 0 }}>Local en modo demo.</p>}
      {error && <div className="aviso-error" role="alert">{error}</div>}

      {cajas === null ? <p className="pagina-sub" role="status">Cargando…</p> : !cajas.length ? (
        <div className="agenda-vacia"><p>No hay cajas en este local (o no tienes acceso a ninguna).</p><p className="pagina-sub">Créalas en Configuración › Locales › Estructura › Cajas.</p></div>
      ) : (
        <div className="cajas-grid">
          {cajas.map((c) => (
            <article key={c.id} className={`caja-card ${c.r.abierta ? 'abierta' : ''}`}>
              <header>
                <h3>{c.nombre}</h3>
                <span className={`badge ${c.r.abierta ? 'pagado' : 'pendiente'}`}>{c.r.abierta ? 'Abierta' : 'Cerrada'}</span>
              </header>
              {c.r.abierta && <p className="pagina-sub" style={{ margin: 0 }}>Desde {fechaISOEnZona(new Date(c.r.abierto_en)).split('-').reverse().join('/')} {horaEnZona(c.r.abierto_en)}</p>}
              <dl className="caja-saldos">
                {c.r.saldo_pen === null ? <div className="caja-ciega"><Lock size={14} /> Caja ciega: el saldo no se muestra</div> : <>
                  <div><dt>Efectivo soles</dt><dd>{formatearSoles(c.r.saldo_pen)}</dd></div>
                  <div><dt>Efectivo dólares</dt><dd>{usd(c.r.saldo_usd)}</dd></div>
                </>}
                <div><dt>Órdenes por cobrar</dt><dd>{c.r.ordenes_abiertas}</dd></div>
              </dl>
              <div className="caja-acciones">
                {c.r.abierta ? <>
                  <button className="chip" onClick={() => setAccion({ tipo: 'movimiento', caja: c })}><ArrowDownCircle size={14} /> Ingreso / egreso</button>
                  <button className="btn" onClick={() => setAccion({ tipo: 'cerrar', caja: c })}><Lock size={14} /> Cerrar caja</button>
                </> : <button className="btn" onClick={() => setAccion({ tipo: 'abrir', caja: c })}><Unlock size={14} /> Abrir caja</button>}
                {c.r.saldo_pen !== null && <button className="chip" onClick={() => setAccion({ tipo: 'historial', caja: c })}><History size={14} /> Movimientos</button>}
              </div>
            </article>
          ))}
        </div>
      )}

      {accion?.tipo === 'abrir' && <Abrir caja={accion.caja} onClose={() => setAccion(null)} onListo={() => { setAccion(null); cargar() }} />}
      {accion?.tipo === 'movimiento' && <Movimiento caja={accion.caja} onClose={() => setAccion(null)} onListo={() => { setAccion(null); cargar() }} />}
      {accion?.tipo === 'cerrar' && <Cerrar caja={accion.caja} onClose={() => setAccion(null)} onListo={(r) => { setAccion(null); setResultado({ caja: accion.caja, r }); cargar() }} />}
      {accion?.tipo === 'historial' && <Historial caja={accion.caja} onClose={() => setAccion(null)} />}
      {resultado && (
        <Modal title={`Caja cerrada · ${resultado.caja.nombre}`} onClose={() => setResultado(null)}>
          {'esperado_pen' in resultado.r ? (
            <dl className="arqueo">
              <div><dt>Esperado</dt><dd>{formatearSoles(resultado.r.esperado_pen)}</dd></div>
              <div><dt>Contado</dt><dd>{formatearSoles(resultado.r.contado_pen)}</dd></div>
              <div className={Number(resultado.r.diferencia_pen) === 0 ? 'ok' : 'dif'}><dt>{Number(resultado.r.diferencia_pen) >= 0 ? (Number(resultado.r.diferencia_pen) ? 'Sobrante' : 'Cuadra') : 'Faltante'}</dt><dd>{formatearSoles(Math.abs(resultado.r.diferencia_pen))}</dd></div>
              {(Number(resultado.r.esperado_usd) || Number(resultado.r.contado_usd)) ? <div><dt>Dólares (esperado / contado)</dt><dd>{usd(resultado.r.esperado_usd)} / {usd(resultado.r.contado_usd)}</dd></div> : null}
            </dl>
          ) : <p>El cierre quedó registrado. Por ser caja ciega, el resultado lo revisa el administrador.</p>}
          <button className="btn" onClick={() => setResultado(null)}>Listo</button>
        </Modal>
      )}
    </div>
  )
}

function useRpc() {
  const [aviso, setAviso] = useState('')
  const [ocupado, setOcupado] = useState(false)
  async function ejecutar(fn, args, accion) {
    setAviso(''); setOcupado(true)
    const { data, error } = await supabase.rpc(fn, args)
    setOcupado(false)
    if (error) { setAviso(mensajeErrorReservas(error, accion)); return undefined }
    return data ?? true
  }
  return { aviso, setAviso, ocupado, ejecutar }
}

function Abrir({ caja, onClose, onListo }) {
  const { aviso, ocupado, ejecutar } = useRpc()
  const [f, setF] = useState({ pen: '', usd: '', obs: '' })
  return (
    <Modal title={`Abrir ${caja.nombre}`} subtitle="Cuenta el efectivo con el que empiezas." onClose={onClose}>
      <form className="cuenta-form" onSubmit={async (e) => {
        e.preventDefault()
        if (await ejecutar('abrir_caja', { p_caja: caja.id, p_monto_pen: Number(f.pen || 0), p_monto_usd: Number(f.usd || 0), p_observacion: f.obs || null }, 'abrir la caja')) onListo()
      }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <label>Fondo en soles<input className="input" autoFocus type="number" min={0} step="0.01" placeholder="0.00" value={f.pen} onChange={(e) => setF({ ...f, pen: e.target.value })} /></label>
          <label>Fondo en dólares<input className="input" type="number" min={0} step="0.01" placeholder="0.00" value={f.usd} onChange={(e) => setF({ ...f, usd: e.target.value })} /></label>
        </div>
        {caja.r.saldo_pen !== null && Number(f.pen || 0) !== Number(caja.r.saldo_pen) && (
          <p className="config-nota" style={{ margin: 0 }}>El saldo registrado es {formatearSoles(caja.r.saldo_pen)}. La diferencia quedará como ajuste de apertura.</p>
        )}
        <label>Observación (opcional)<input className="input" maxLength={300} value={f.obs} onChange={(e) => setF({ ...f, obs: e.target.value })} /></label>
        {aviso && <div className="aviso-error">{aviso}</div>}
        <button className="btn" disabled={ocupado}>{ocupado ? 'Abriendo…' : 'Abrir caja'}</button>
      </form>
    </Modal>
  )
}

function Movimiento({ caja, onClose, onListo }) {
  const { aviso, ocupado, ejecutar } = useRpc()
  const [f, setF] = useState({ tipo: 'egreso', moneda: 'PEN', monto: '', desc: '' })
  return (
    <Modal title={`Movimiento · ${caja.nombre}`} subtitle="Para pagos, gastos o ingresos fuera de las ventas." onClose={onClose}>
      <form className="cuenta-form" onSubmit={async (e) => {
        e.preventDefault()
        if (await ejecutar('movimiento_caja', { p_caja: caja.id, p_tipo: f.tipo, p_moneda: f.moneda, p_monto: Number(f.monto), p_descripcion: f.desc }, 'registrar el movimiento')) onListo()
      }}>
        <div className="tabs-simple" role="radiogroup" aria-label="Tipo">
          {[['egreso', 'Egreso', ArrowUpCircle], ['ingreso', 'Ingreso', ArrowDownCircle]].map(([v, n, Icono]) => (
            <button key={v} type="button" role="radio" aria-checked={f.tipo === v} className={f.tipo === v ? 'activo' : ''} onClick={() => setF({ ...f, tipo: v })}><Icono size={14} /> {n}</button>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10 }}>
          <label>Moneda<select className="input" value={f.moneda} onChange={(e) => setF({ ...f, moneda: e.target.value })}><option value="PEN">Soles</option><option value="USD">Dólares</option></select></label>
          <label>Monto<input className="input" autoFocus type="number" min={0.01} step="0.01" value={f.monto} onChange={(e) => setF({ ...f, monto: e.target.value })} /></label>
        </div>
        <label>Descripción<input className="input" maxLength={200} placeholder={f.tipo === 'egreso' ? 'Ej. Compra de hielo' : 'Ej. Sencillo para vuelto'} value={f.desc} onChange={(e) => setF({ ...f, desc: e.target.value })} /></label>
        {aviso && <div className="aviso-error">{aviso}</div>}
        <button className="btn" disabled={ocupado || !(Number(f.monto) > 0) || f.desc.trim().length < 3}>{ocupado ? 'Guardando…' : `Registrar ${f.tipo}`}</button>
      </form>
    </Modal>
  )
}

function Cerrar({ caja, onClose, onListo }) {
  const { aviso, ocupado, ejecutar } = useRpc()
  const [f, setF] = useState({ pen: '', usd: '', obs: '' })
  return (
    <Modal title={`Cerrar ${caja.nombre}`} subtitle="Cuenta el efectivo que hay en la caja." onClose={onClose}>
      <form className="cuenta-form" onSubmit={async (e) => {
        e.preventDefault()
        const r = await ejecutar('cerrar_caja', { p_caja: caja.id, p_contado_pen: Number(f.pen), p_contado_usd: Number(f.usd || 0), p_observacion: f.obs || null }, 'cerrar la caja')
        if (r) onListo(r)
      }}>
        {caja.r.ordenes_abiertas > 0 && <p className="config-nota" style={{ margin: 0 }}>Hay {caja.r.ordenes_abiertas} órdenes por cobrar en esta caja.</p>}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <label>Efectivo contado en soles<input className="input" autoFocus type="number" min={0} step="0.01" value={f.pen} onChange={(e) => setF({ ...f, pen: e.target.value })} /></label>
          <label>En dólares<input className="input" type="number" min={0} step="0.01" placeholder="0.00" value={f.usd} onChange={(e) => setF({ ...f, usd: e.target.value })} /></label>
        </div>
        <label>Observación (opcional)<input className="input" maxLength={300} value={f.obs} onChange={(e) => setF({ ...f, obs: e.target.value })} /></label>
        {aviso && <div className="aviso-error">{aviso}</div>}
        <button className="btn" disabled={ocupado || f.pen === ''}>{ocupado ? 'Cerrando…' : 'Cerrar caja'}</button>
      </form>
    </Modal>
  )
}

function Historial({ caja, onClose }) {
  const hoy = fechaISOEnZona()
  const [desde, setDesde] = useState(sumarDias(hoy, -6))
  const [hasta, setHasta] = useState(hoy)
  const [filtro, setFiltro] = useState({ moneda: 'PEN', modo: '', tipo: '' })
  const [movs, setMovs] = useState(null)
  const [orden, setOrden] = useState(null)

  useEffect(() => {
    let q = supabase.from('caja_movimientos').select('*, ordenes_venta(numero)').eq('caja_id', caja.id).eq('moneda', filtro.moneda)
      .gte('creado_en', instanteLima(desde, '00:00')).lt('creado_en', instanteLima(sumarDias(hasta, 1), '00:00'))
      .order('creado_en', { ascending: false }).limit(1000)
    if (filtro.modo) q = q.eq('modo', filtro.modo)
    if (filtro.tipo) q = q.eq('tipo', filtro.tipo)
    setMovs(null)
    q.then(({ data }) => setMovs(data || []))
  }, [caja.id, desde, hasta, filtro])

  const ingresos = redondear((movs || []).filter((m) => m.tipo === 'ingreso').reduce((a, m) => a + Number(m.monto), 0))
  const egresos = redondear((movs || []).filter((m) => m.tipo === 'egreso').reduce((a, m) => a + Number(m.monto), 0))

  return (
    <Modal title={`Movimientos · ${caja.nombre}`} subtitle={`Saldo actual: ${dinero(filtro.moneda === 'USD' ? caja.r.saldo_usd : caja.r.saldo_pen, filtro.moneda)}`} onClose={onClose} width={720}>
      <div className="filtros-fila">
        <label className="filtro-fecha">Desde<input className="input" type="date" value={desde} max={hasta} onChange={(e) => e.target.value && setDesde(e.target.value)} /></label>
        <label className="filtro-fecha">Hasta<input className="input" type="date" value={hasta} min={desde} onChange={(e) => e.target.value && setHasta(e.target.value)} /></label>
        <select className="input" style={{ width: 'auto' }} value={filtro.moneda} onChange={(e) => setFiltro({ ...filtro, moneda: e.target.value })} aria-label="Moneda"><option value="PEN">Soles</option><option value="USD">Dólares</option></select>
        <select className="input" style={{ width: 'auto' }} value={filtro.modo} onChange={(e) => setFiltro({ ...filtro, modo: e.target.value })} aria-label="Modo"><option value="">Sistema y manual</option><option value="sistema">Sistema</option><option value="manual">Manual</option></select>
        <select className="input" style={{ width: 'auto' }} value={filtro.tipo} onChange={(e) => setFiltro({ ...filtro, tipo: e.target.value })} aria-label="Tipo"><option value="">Ingresos y egresos</option><option value="ingreso">Ingresos</option><option value="egreso">Egresos</option></select>
        <button className="chip" disabled={!movs?.length} onClick={() => descargarArchivo(`movimientos-${caja.nombre}-${desde}-a-${hasta}.csv`, aCsv(movs, [
          { titulo: 'Fecha', valor: (m) => fechaISOEnZona(new Date(m.creado_en)) }, { titulo: 'Hora', valor: (m) => horaEnZona(m.creado_en) },
          { titulo: 'Modo', valor: 'modo' }, { titulo: 'Concepto', valor: (m) => CONCEPTOS_CAJA[m.concepto] }, { titulo: 'Descripción', valor: 'descripcion' },
          { titulo: 'OV', valor: (m) => (m.ordenes_venta ? numeroOV(m.ordenes_venta.numero) : '') }, { titulo: 'Moneda', valor: 'moneda' },
          { titulo: 'Ingreso', valor: (m) => (m.tipo === 'ingreso' ? m.monto : '') }, { titulo: 'Egreso', valor: (m) => (m.tipo === 'egreso' ? m.monto : '') },
        ]))}><Download size={14} /> Excel</button>
      </div>
      <div className="caja-totales"><span>Ingresos <strong>{dinero(ingresos, filtro.moneda)}</strong></span><span>Egresos <strong>{dinero(egresos, filtro.moneda)}</strong></span></div>
      <table className="table-cards">
        <thead><tr><th>Fecha</th><th>Concepto</th><th>Detalle</th><th style={{ textAlign: 'right' }}>Monto</th></tr></thead>
        <tbody>
          {movs === null && <tr><td colSpan={4} data-label="">Cargando…</td></tr>}
          {movs?.length === 0 && <tr><td colSpan={4} data-label="" style={{ textAlign: 'center', color: 'var(--muted)' }}>Sin movimientos en estas fechas.</td></tr>}
          {movs?.map((m) => (
            <tr key={m.id}>
              <td data-label="Fecha">{fechaISOEnZona(new Date(m.creado_en)).split('-').reverse().join('/')} {horaEnZona(m.creado_en)}</td>
              <td data-label="Concepto"><span className={`chip-mini ${m.modo}`}>{m.modo === 'sistema' ? 'Sistema' : 'Manual'}</span> {CONCEPTOS_CAJA[m.concepto]}</td>
              <td data-label="Detalle">{m.ordenes_venta ? <button className="enlace-boton" onClick={() => setOrden(m.orden_id)}>{numeroOV(m.ordenes_venta.numero)}</button> : m.descripcion}</td>
              <td data-label="Monto" style={{ textAlign: 'right', color: m.tipo === 'ingreso' ? 'var(--green)' : 'var(--red)' }}>{m.tipo === 'ingreso' ? '+' : '−'}{dinero(m.monto, m.moneda)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {orden && <DetalleOrden id={orden} onClose={() => setOrden(null)} />}
    </Modal>
  )
}
