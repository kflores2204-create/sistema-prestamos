// Ordenes de venta (OV) del local: lista con filtros, detalle (items y pagos), nueva venta, cobro y anulacion.
// Todo pasa por funciones de la base (crear_orden, registrar_pago, cobrar_efectivo, anular_orden).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Minus, Trash2, Download, Search } from 'lucide-react'
import { supabase } from '../lib/supabase'
import Modal from '../components/Modal'
import { useLocalesReservas, SelectorLocal } from './Agenda'
import {
  MEDIOS_PAGO, nombreMedio, ESTADOS_ORDEN, numeroOV, totalPagado, saldoOrden, calcularVuelto, totalCarrito,
  desgloseIgv, aCsv, descargarArchivo, nuevaClave, redondear,
} from '../lib/ventas'
import { formatearSoles, fechaISOEnZona, horaEnZona, instanteLima, sumarDias, mensajeErrorReservas } from '../lib/reservas'
import { TIPOS_ORDEN, nombreTipoOrden } from '../lib/estructuraLocal'

export default function OrdenesVenta() {
  const { empresaActual, locales, localId, setLocalId, local } = useLocalesReservas()
  const hoy = fechaISOEnZona()
  const [desde, setDesde] = useState(hoy)
  const [hasta, setHasta] = useState(hoy)
  const [estado, setEstado] = useState('')
  const [ordenes, setOrdenes] = useState(null)
  const [cajas, setCajas] = useState([])
  const [error, setError] = useState('')
  const [abierta, setAbierta] = useState(null)
  const [nueva, setNueva] = useState(false)

  const cargar = useCallback(async () => {
    if (!localId) return
    let q = supabase.from('ordenes_venta').select('*, pagos_orden(monto, medio)').eq('local_id', localId)
      .gte('creado_en', instanteLima(desde, '00:00')).lt('creado_en', instanteLima(sumarDias(hasta, 1), '00:00'))
      .order('numero', { ascending: false }).limit(500)
    if (estado) q = q.eq('estado', estado)
    const [o, c] = await Promise.all([q, supabase.from('cajas').select('id, nombre').eq('local_id', localId).eq('activo', true).order('nombre')])
    if (o.error) { setError(mensajeErrorReservas(o.error, 'cargar las órdenes')); setOrdenes([]); return }
    setError('')
    setOrdenes(o.data)
    setCajas(c.data || [])
  }, [localId, desde, hasta, estado])
  useEffect(() => { setOrdenes(null); cargar() }, [cargar])

  const kpi = useMemo(() => {
    const l = ordenes || []
    const validas = l.filter((o) => o.estado !== 'anulada')
    return {
      vendido: redondear(validas.reduce((a, o) => a + Number(o.total), 0)),
      cobrado: redondear(validas.reduce((a, o) => a + totalPagado(o.pagos_orden), 0)),
      porCobrar: l.filter((o) => o.estado === 'abierta').length,
      n: validas.length,
    }
  }, [ordenes])

  function exportar() {
    descargarArchivo(`ordenes-${desde}-a-${hasta}.csv`, aCsv(ordenes, [
      { titulo: 'OV', valor: (o) => numeroOV(o.numero) },
      { titulo: 'Fecha', valor: (o) => fechaISOEnZona(new Date(o.creado_en)) }, { titulo: 'Hora', valor: (o) => horaEnZona(o.creado_en) },
      { titulo: 'Cliente', valor: 'cliente_nombre' }, { titulo: 'Origen', valor: 'origen' }, { titulo: 'Tipo', valor: (o) => nombreTipoOrden(o.tipo_orden) },
      { titulo: 'Gravada', valor: 'gravada' }, { titulo: 'Exonerada', valor: 'exonerada' }, { titulo: 'IGV', valor: 'igv' }, { titulo: 'Total', valor: 'total' },
      { titulo: 'Pagado', valor: (o) => totalPagado(o.pagos_orden) }, { titulo: 'Estado', valor: (o) => ESTADOS_ORDEN[o.estado].nombre },
    ]))
  }

  if (locales && !locales.length) return <div><h2>Órdenes de venta</h2><p className="pagina-sub">Primero crea un local.</p></div>

  return (
    <div>
      <div className="pagina-cabecera">
        <h2>Órdenes de venta</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <SelectorLocal locales={locales} localId={localId} setLocalId={setLocalId} />
          <button className="btn" onClick={() => setNueva(true)} disabled={!localId}><Plus size={16} strokeWidth={2.4} /> Nueva venta</button>
        </div>
      </div>
      <p className="pagina-sub">Las OV son ventas registradas sin comprobante electrónico. Cuando se active la facturación, desde aquí se emitirá la boleta o factura.</p>
      {local?.modo === 'demo' && <p className="config-nota" style={{ marginTop: 0 }}>Local en modo demo: las ventas son de prueba.</p>}
      {error && <div className="aviso-error" role="alert">{error}</div>}

      <div className="filtros-fila">
        <label className="filtro-fecha">Desde<input className="input" type="date" value={desde} max={hasta} onChange={(e) => e.target.value && setDesde(e.target.value)} /></label>
        <label className="filtro-fecha">Hasta<input className="input" type="date" value={hasta} min={desde} onChange={(e) => e.target.value && setHasta(e.target.value)} /></label>
        <select className="input" style={{ width: 'auto' }} value={estado} onChange={(e) => setEstado(e.target.value)} aria-label="Estado">
          <option value="">Todos los estados</option>
          {Object.entries(ESTADOS_ORDEN).map(([k, v]) => <option key={k} value={k}>{v.nombre}</option>)}
        </select>
        <button className="chip" onClick={exportar} disabled={!ordenes?.length}><Download size={14} /> Excel</button>
      </div>

      <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', marginBottom: 16 }}>
        <div className="kpi-card"><div className="label">Vendido</div><div className="value">{formatearSoles(kpi.vendido)}</div></div>
        <div className="kpi-card"><div className="label">Cobrado</div><div className="value">{formatearSoles(kpi.cobrado)}</div></div>
        <div className="kpi-card"><div className="label">Órdenes</div><div className="value">{kpi.n}</div></div>
        <div className="kpi-card"><div className="label">Por cobrar</div><div className="value" style={{ color: kpi.porCobrar ? 'var(--yellow)' : undefined }}>{kpi.porCobrar}</div></div>
      </div>

      <table className="table-cards">
        <thead><tr><th>OV</th><th>Fecha</th><th>Cliente</th><th>Tipo</th><th style={{ textAlign: 'right' }}>Total</th><th style={{ textAlign: 'right' }}>Saldo</th><th>Estado</th></tr></thead>
        <tbody>
          {ordenes === null && <tr><td colSpan={7} data-label="">Cargando…</td></tr>}
          {ordenes?.length === 0 && <tr><td colSpan={7} data-label="" style={{ textAlign: 'center', color: 'var(--muted)' }}>No hay órdenes en estas fechas.</td></tr>}
          {ordenes?.map((o) => (
            <tr key={o.id} className="fila-clickeable" onClick={() => setAbierta(o.id)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setAbierta(o.id)}>
              <td data-label="OV"><strong>{numeroOV(o.numero)}</strong>{o.origen === 'ecommerce' && <small style={{ display: 'block', color: 'var(--muted)' }}>Ecommerce</small>}</td>
              <td data-label="Fecha">{fechaISOEnZona(new Date(o.creado_en)).split('-').reverse().join('/')} {horaEnZona(o.creado_en)}</td>
              <td data-label="Cliente">{o.cliente_nombre || '—'}</td>
              <td data-label="Tipo">{nombreTipoOrden(o.tipo_orden)}</td>
              <td data-label="Total" style={{ textAlign: 'right' }}>{formatearSoles(o.total)}</td>
              <td data-label="Saldo" style={{ textAlign: 'right' }}>{o.estado === 'abierta' ? formatearSoles(saldoOrden(o, o.pagos_orden)) : '—'}</td>
              <td data-label="Estado"><span className={`badge ${ESTADOS_ORDEN[o.estado].clase}`}>{ESTADOS_ORDEN[o.estado].nombre}</span></td>
            </tr>
          ))}
        </tbody>
      </table>

      {abierta && <DetalleOrden id={abierta} onClose={() => setAbierta(null)} onCambio={cargar} />}
      {nueva && (
        <NuevaVenta empresaId={empresaActual.id} localId={localId} cajas={cajas} onClose={() => setNueva(false)}
          onCreada={(id) => { setNueva(false); cargar(); setAbierta(id) }} />
      )}
    </div>
  )
}

export function DetalleOrden({ id, onClose, onCambio }) {
  const [o, setO] = useState(null)
  const [modo, setModo] = useState('ver')
  const [cobro, setCobro] = useState({ medio: 'efectivo', monto: '', recibido: '', referencia: '' })
  const [motivo, setMotivo] = useState('')
  const [aviso, setAviso] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('ordenes_venta')
      .select('*, orden_items(*), pagos_orden(*), cajas(nombre)').eq('id', id).single()
    if (error) setAviso(mensajeErrorReservas(error, 'abrir la orden'))
    else { setO(data); setCobro((c) => ({ ...c, monto: String(saldoOrden(data, data.pagos_orden)) })) }
  }, [id])
  useEffect(() => { cargar() }, [cargar])

  async function rpc(fn, args) {
    setAviso(''); setOcupado(true)
    const { error } = await supabase.rpc(fn, args)
    setOcupado(false)
    if (error) { setAviso(mensajeErrorReservas(error, 'completar la acción')); return false }
    setModo('ver'); await cargar(); onCambio?.()
    return true
  }

  if (!o) return <Modal title="Orden de venta" onClose={onClose}>{aviso ? <div className="aviso-error">{aviso}</div> : <p className="pagina-sub">Cargando…</p>}</Modal>

  const pagado = totalPagado(o.pagos_orden)
  const saldo = saldoOrden(o, o.pagos_orden)
  const monto = Number(cobro.monto)
  const vuelto = cobro.medio === 'efectivo' && cobro.recibido ? calcularVuelto(monto, cobro.recibido) : null

  function cobrar(e) {
    e.preventDefault()
    if (!(monto > 0) || monto > saldo) return setAviso(`El monto debe ser mayor a 0 y hasta ${formatearSoles(saldo)}.`)
    if (cobro.medio === 'efectivo' && cobro.recibido !== '') {
      if (vuelto === null) return setAviso('Lo recibido no alcanza para el monto.')
      return rpc('cobrar_efectivo', { p_orden: o.id, p_monto: monto, p_recibido: Number(cobro.recibido), p_referencia: null })
    }
    return rpc('registrar_pago', { p_orden: o.id, p_medio: cobro.medio, p_monto: monto, p_referencia: cobro.referencia.trim() || null })
  }

  return (
    <Modal title={numeroOV(o.numero)} subtitle={`${fechaISOEnZona(new Date(o.creado_en)).split('-').reverse().join('/')} ${horaEnZona(o.creado_en)} · ${nombreTipoOrden(o.tipo_orden)}${o.cajas ? ` · ${o.cajas.nombre}` : ''}`} onClose={onClose} width={520}>
      <span className={`badge ${ESTADOS_ORDEN[o.estado].clase}`}>{ESTADOS_ORDEN[o.estado].nombre}</span>
      {o.cliente_nombre && <p style={{ margin: '8px 0 0' }}>Cliente: <strong>{o.cliente_nombre}</strong>{o.cliente_documento ? ` · ${o.cliente_documento}` : ''}</p>}

      <table className="tabla-detalle">
        <thead><tr><th>Producto</th><th style={{ textAlign: 'right' }}>Cant.</th><th style={{ textAlign: 'right' }}>P. unit.</th><th style={{ textAlign: 'right' }}>Total</th></tr></thead>
        <tbody>
          {o.orden_items.map((i) => (
            <tr key={i.id}><td>{i.descripcion}<small style={{ display: 'block', color: 'var(--muted)' }}>{i.sku}{!i.afecto_igv ? ' · exonerado' : ''}</small></td>
              <td style={{ textAlign: 'right' }}>{Number(i.cantidad)}</td><td style={{ textAlign: 'right' }}>{formatearSoles(i.precio_unitario)}</td><td style={{ textAlign: 'right' }}>{formatearSoles(i.total)}</td></tr>
          ))}
        </tbody>
        <tfoot>
          {Number(o.gravada) > 0 && <tr><td colSpan={3}>Op. gravada</td><td style={{ textAlign: 'right' }}>{formatearSoles(o.gravada)}</td></tr>}
          {Number(o.exonerada) > 0 && <tr><td colSpan={3}>Op. exonerada</td><td style={{ textAlign: 'right' }}>{formatearSoles(o.exonerada)}</td></tr>}
          <tr><td colSpan={3}>IGV (18%)</td><td style={{ textAlign: 'right' }}>{formatearSoles(o.igv)}</td></tr>
          <tr className="total"><td colSpan={3}>Total</td><td style={{ textAlign: 'right' }}>{formatearSoles(o.total)}</td></tr>
        </tfoot>
      </table>

      <h4 className="detalle-subtitulo">Pagos</h4>
      {!o.pagos_orden.length ? <p className="pagina-sub" style={{ margin: 0 }}>Sin pagos todavía.</p> : (
        <ul className="lista-pagos">
          {o.pagos_orden.map((p) => <li key={p.id}><span>{nombreMedio(p.medio)}{p.referencia ? ` · ${p.referencia}` : ''}<small> {horaEnZona(p.creado_en)}</small></span><strong>{formatearSoles(p.monto)}</strong></li>)}
          <li className="total"><span>Pagado</span><strong>{formatearSoles(pagado)}</strong></li>
          {saldo > 0 && o.estado !== 'anulada' && <li className="saldo"><span>Saldo</span><strong>{formatearSoles(saldo)}</strong></li>}
        </ul>
      )}
      {o.estado === 'anulada' && <p className="config-nota">Anulada: {o.motivo_anulacion}</p>}
      {aviso && <div className="aviso-error" role="alert">{aviso}</div>}

      {modo === 'ver' && o.estado !== 'anulada' && (
        <div className="cita-acciones">
          {o.estado === 'abierta' && <button className="btn" onClick={() => setModo('cobrar')}>Cobrar {formatearSoles(saldo)}</button>}
          <button className="chip cita-peligro" onClick={() => setModo('anular')}>Anular</button>
        </div>
      )}

      {modo === 'cobrar' && (
        <form className="cuenta-form" onSubmit={cobrar} style={{ marginTop: 12 }}>
          <fieldset className="reservas-fieldset"><legend>Medio de pago</legend>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {MEDIOS_PAGO.map(([v, n]) => <button key={v} type="button" className={`chip ${cobro.medio === v ? 'chip-active' : ''}`} aria-pressed={cobro.medio === v} onClick={() => setCobro({ ...cobro, medio: v })}>{n}</button>)}
            </div>
          </fieldset>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label>Monto a cobrar<input className="input" type="number" min={0.01} max={saldo} step="0.01" value={cobro.monto} onChange={(e) => setCobro({ ...cobro, monto: e.target.value })} /></label>
            {cobro.medio === 'efectivo'
              ? <label>Recibido (para vuelto)<input className="input" type="number" min={0} step="0.01" placeholder="Opcional" value={cobro.recibido} onChange={(e) => setCobro({ ...cobro, recibido: e.target.value })} /></label>
              : <label>N° de operación<input className="input" maxLength={60} value={cobro.referencia} onChange={(e) => setCobro({ ...cobro, referencia: e.target.value })} /></label>}
          </div>
          {vuelto !== null && <p className="vuelto">Vuelto: <strong>{formatearSoles(vuelto)}</strong></p>}
          {cobro.medio === 'efectivo' && o.caja_id && <p className="config-nota" style={{ margin: 0 }}>El efectivo entra a la caja {o.cajas?.nombre}; debe estar abierta.</p>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="chip" onClick={() => setModo('ver')}>Volver</button>
            <button className="btn" disabled={ocupado}>{ocupado ? 'Cobrando…' : `Cobrar ${formatearSoles(monto || 0)}`}</button>
          </div>
        </form>
      )}

      {modo === 'anular' && (
        <form className="cuenta-form" style={{ marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); rpc('anular_orden', { p_orden: o.id, p_motivo: motivo }) }}>
          <label>Motivo de la anulación<input className="input" autoFocus maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></label>
          {pagado > 0 && <p className="config-nota" style={{ margin: 0 }}>Esta orden tiene pagos por {formatearSoles(pagado)}. Si hubo efectivo, registra la devolución como egreso manual en la caja.</p>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="chip" onClick={() => setModo('ver')}>Volver</button>
            <button className="btn cita-btn-peligro" disabled={ocupado || motivo.trim().length < 3}>Anular orden</button>
          </div>
        </form>
      )}
    </Modal>
  )
}

function NuevaVenta({ empresaId, localId, cajas, onClose, onCreada }) {
  const [productos, setProductos] = useState([])
  const [buscar, setBuscar] = useState('')
  const [lineas, setLineas] = useState([])
  const [f, setF] = useState({ caja: cajas[0]?.id || '', tipo: 'backoffice', cliente: '', documento: '' })
  const [clave] = useState(nuevaClave)
  const [aviso, setAviso] = useState('')
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    supabase.from('productos').select('id, sku, nombre, precio, afecto_igv').eq('empresa_id', empresaId).eq('activo', true).order('nombre')
      .then(({ data }) => setProductos(data || []))
  }, [empresaId])

  const q = buscar.trim().toLowerCase()
  const sugeridos = q ? productos.filter((p) => p.nombre.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)).slice(0, 8) : productos.slice(0, 8)
  const total = totalCarrito(lineas)
  const agregar = (p) => setLineas((ls) => ls.some((l) => l.id === p.id) ? ls.map((l) => l.id === p.id ? { ...l, cantidad: l.cantidad + 1 } : l) : [...ls, { ...p, cantidad: 1 }])
  const cambiar = (id, d) => setLineas((ls) => ls.map((l) => l.id === id ? { ...l, cantidad: Math.max(1, l.cantidad + d) } : l))

  async function crear() {
    if (!lineas.length) return setAviso('Agrega al menos un producto.')
    setAviso(''); setGuardando(true)
    const { data, error } = await supabase.rpc('crear_orden', {
      p_local: localId, p_zona: null, p_caja: f.caja || null, p_origen: 'punto_venta', p_tipo_orden: f.tipo,
      p_items: lineas.map((l) => ({ producto_id: l.id, cantidad: l.cantidad })), p_clave: clave,
      p_cliente: { nombre: f.cliente.trim(), documento: f.documento.trim() },
    })
    setGuardando(false)
    if (error) setAviso(mensajeErrorReservas(error, 'crear la venta'))
    else onCreada(data)
  }

  return (
    <Modal title="Nueva venta" subtitle="El precio y el IGV los toma el sistema del catálogo." onClose={onClose} width={620}>
      <div className="search-box" style={{ marginBottom: 8 }}>
        <Search size={16} aria-hidden="true" />
        <input className="input" autoFocus placeholder="Buscar producto por nombre o SKU" value={buscar} onChange={(e) => setBuscar(e.target.value)} aria-label="Buscar producto"
          onKeyDown={(e) => { if (e.key === 'Enter' && sugeridos[0]) { e.preventDefault(); agregar(sugeridos[0]); setBuscar('') } }} />
      </div>
      <div className="pos-sugeridos">
        {sugeridos.map((p) => (
          <button key={p.id} type="button" className="pos-producto" onClick={() => agregar(p)}>
            <span>{p.nombre}</span><strong>{formatearSoles(p.precio)}</strong>
          </button>
        ))}
        {!productos.length && <p className="pagina-sub">No hay productos activos. Créalos en Catálogo.</p>}
      </div>

      <ul className="pos-carrito">
        {!lineas.length && <li className="pagina-sub">El carrito está vacío.</li>}
        {lineas.map((l) => (
          <li key={l.id}>
            <span className="pos-nombre">{l.nombre}<small>{formatearSoles(l.precio)} c/u</small></span>
            <span className="pos-cant">
              <button type="button" className="chip" aria-label="Quitar uno" onClick={() => cambiar(l.id, -1)}><Minus size={14} /></button>
              <strong>{l.cantidad}</strong>
              <button type="button" className="chip" aria-label="Agregar uno" onClick={() => cambiar(l.id, 1)}><Plus size={14} /></button>
            </span>
            <strong className="pos-sub">{formatearSoles(l.precio * l.cantidad)}</strong>
            <button type="button" className="chip" aria-label="Eliminar" onClick={() => setLineas(lineas.filter((x) => x.id !== l.id))}><Trash2 size={14} /></button>
          </li>
        ))}
      </ul>

      <div className="cuenta-form">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <label>Tipo de orden
            <select className="input" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>
              {TIPOS_ORDEN.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
            </select>
          </label>
          <label>Caja
            <select className="input" value={f.caja} onChange={(e) => setF({ ...f, caja: e.target.value })}>
              <option value="">Sin caja</option>
              {cajas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </label>
          <label>Cliente (opcional)<input className="input" maxLength={120} value={f.cliente} onChange={(e) => setF({ ...f, cliente: e.target.value })} /></label>
          <label>DNI / RUC (opcional)<input className="input" inputMode="numeric" maxLength={11} value={f.documento} onChange={(e) => setF({ ...f, documento: e.target.value.replace(/\D/g, '') })} /></label>
        </div>
        <div className="pos-total"><span>Total (inc. IGV {formatearSoles(desgloseIgv(total).igv)})</span><strong>{formatearSoles(total)}</strong></div>
        {aviso && <div className="aviso-error">{aviso}</div>}
        <button className="btn" onClick={crear} disabled={guardando || !lineas.length}>{guardando ? 'Creando…' : 'Crear orden y cobrar'}</button>
      </div>
    </Modal>
  )
}
