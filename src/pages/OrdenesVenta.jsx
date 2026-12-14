// Ordenes de venta (OV) del local: lista con filtros, detalle (items y pagos), nueva venta, cobro y anulacion.
// Todo pasa por funciones de la base (crear_orden, registrar_pago, cobrar_efectivo, anular_orden).
import { textoOpciones } from '../lib/gruposOpciones'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Trash2, Download, Printer } from 'lucide-react'
import SelectorProductos from '../components/SelectorProductos'
import { supabase } from '../lib/supabase'
import Modal from '../components/Modal'
import { useLocalesReservas, SelectorLocal } from './Agenda'
import {
  MEDIOS_PAGO, nombreMedio, ESTADOS_ORDEN, numeroOV, totalPagado, saldoOrden, calcularVuelto, totalCarrito,
  aCsv, descargarArchivo, redondear,
} from '../lib/ventas'
import { formatearSoles, fechaISOEnZona, horaEnZona, instanteLima, sumarDias, mensajeErrorReservas } from '../lib/reservas'
import { nombreTipoOrden } from '../lib/estructuraLocal'

export default function OrdenesVenta() {
  const { empresaActual, locales, localId, setLocalId, local } = useLocalesReservas()
  const hoy = fechaISOEnZona()
  const [desde, setDesde] = useState(hoy)
  const [hasta, setHasta] = useState(hoy)
  const [estado, setEstado] = useState('')
  const [ordenes, setOrdenes] = useState(null)
  const [error, setError] = useState('')
  const [abierta, setAbierta] = useState(null)

  const cargar = useCallback(async () => {
    if (!localId) return
    let q = supabase.from('ordenes_venta').select('*, pagos_orden(monto, medio)').eq('local_id', localId)
      .gte('creado_en', instanteLima(desde, '00:00')).lt('creado_en', instanteLima(sumarDias(hasta, 1), '00:00'))
      .order('numero', { ascending: false }).limit(500)
    if (estado) q = q.eq('estado', estado)
    const o = await q
    if (o.error) { setError(mensajeErrorReservas(o.error, 'cargar las órdenes')); setOrdenes([]); return }
    setError('')
    setOrdenes(o.data)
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
      { titulo: 'Gravada', valor: 'gravada' }, { titulo: 'Exonerada', valor: 'exonerada' }, { titulo: 'IGV', valor: 'igv' }, { titulo: 'ISC', valor: 'isc' }, { titulo: 'Recargo', valor: 'recargo' }, { titulo: 'ICBPER', valor: 'icbper' }, { titulo: 'Total', valor: 'total' },
      { titulo: 'Pagado', valor: (o) => totalPagado(o.pagos_orden) }, { titulo: 'Estado', valor: (o) => ESTADOS_ORDEN[o.estado].nombre },
    ]))
  }

  if (locales && !locales.length) return <div><h2>Historial de ventas</h2><p className="pagina-sub">Primero crea un local.</p></div>

  return (
    <div>
      <div className="pagina-cabecera">
        <h2>Órdenes de venta</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <SelectorLocal locales={locales} localId={localId} setLocalId={setLocalId} />
        </div>
      </div>
      <p className="pagina-sub">Todas las órdenes de venta (OV) del local: abiertas, pagadas y anuladas. Las OV son ventas sin comprobante electrónico; cuando se active la facturación, desde aquí se emitirá la boleta o factura.</p>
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
              <td data-label="Estado"><span className={`badge ${ESTADOS_ORDEN[o.estado].clase}`}>{ESTADOS_ORDEN[o.estado].nombre}</span>
        {o.flujo === 'finalizada' && <span className="badge pagado">Finalizada</span>}
        {o.cortesia && <span className="badge en-proceso">Cortesía</span>}
        {o.emitir_comprobante && <span className="badge pendiente">{o.tipo_comprobante === 'factura' ? 'Factura' : 'Boleta'} por emitir</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {abierta && <DetalleOrden id={abierta} empresaId={empresaActual?.id} nombreLocal={local?.nombre} onClose={() => setAbierta(null)} onCambio={cargar} />}
    </div>
  )
}

export function DetalleOrden({ id, empresaId, nombreLocal, onClose, onCambio }) {
  const [nuevas, setNuevas] = useState([])
  const [o, setO] = useState(null)
  const [modo, setModo] = useState('ver')
  const [cobro, setCobro] = useState({ medio: 'efectivo', monto: '', recibido: '', referencia: '' })
  const [motivo, setMotivo] = useState('')
  const [aviso, setAviso] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('ordenes_venta')
      .select('*, orden_items(*, orden_item_opciones(nombre, cantidad)), pagos_orden(*), cajas(nombre), zonas_trabajo(nombre)').eq('id', id).single()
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
    <Modal title={[o.mesa, o.cliente_nombre].filter(Boolean).join(' - ') || numeroOV(o.numero)} subtitle={`${numeroOV(o.numero)} · ${nombreTipoOrden(o.tipo_orden)}${o.zonas_trabajo ? ` · ${o.zonas_trabajo.nombre}` : ''} · ${fechaISOEnZona(new Date(o.creado_en)).split('-').reverse().join('/')} ${horaEnZona(o.creado_en)}`} onClose={onClose} width={560}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span className={`badge ${ESTADOS_ORDEN[o.estado].clase}`}>{ESTADOS_ORDEN[o.estado].nombre}</span>
        {o.flujo === 'finalizada' && <span className="badge pagado">Finalizada</span>}
        {o.cortesia && <span className="badge en-proceso">Cortesía</span>}
        {o.emitir_comprobante && <span className="badge pendiente">{o.tipo_comprobante === 'factura' ? 'Factura' : 'Boleta'} por emitir</span>}
        <span className="pagina-sub" style={{ margin: 0 }}>{o.pax} {o.pax === 1 ? 'comensal' : 'comensales'}{o.vendedor_nombre ? ` · ${o.vendedor_nombre}` : ''}{o.cajas ? ` · ${o.cajas.nombre}` : ''}</span>
        <button className="chip" style={{ marginLeft: 'auto' }} onClick={() => imprimirPrecuenta(o.id, nombreLocal)}><Printer size={14} /> Precuenta</button>
      </div>
      {o.cliente_documento && <p style={{ margin: '8px 0 0' }}>Documento: {o.cliente_documento}</p>}
      {o.nota && <p className="config-nota" style={{ margin: '8px 0 0' }}>{o.nota}</p>}

      <table className="tabla-detalle">
        <thead><tr><th>Producto</th><th style={{ textAlign: 'right' }}>Cant.</th><th style={{ textAlign: 'right' }}>P. unit.</th><th style={{ textAlign: 'right' }}>Total</th></tr></thead>
        <tbody>
          {!o.orden_items.length && <tr><td colSpan={4} style={{ color: 'var(--muted)' }}>Sin productos todavía.</td></tr>}
          {o.orden_items.map((i) => (
            <tr key={i.id}><td>{i.descripcion}<small style={{ display: 'block', color: 'var(--muted)' }}>{i.sku}{!i.afecto_igv ? ' · exonerado' : ''}</small>{i.orden_item_opciones?.length > 0 && <small style={{ display: 'block', color: 'var(--muted)' }}>{textoOpciones(i.orden_item_opciones)}</small>}{i.comentario && <small className="item-comentario">“{i.comentario}”</small>}</td>
              <td style={{ textAlign: 'right' }}>{Number(i.cantidad)}</td><td style={{ textAlign: 'right' }}>{formatearSoles(i.precio_unitario)}</td><td style={{ textAlign: 'right' }}>{formatearSoles(i.total)}
                {o.estado === 'abierta' && !o.pagos_orden.length && <button className="icono-boton" aria-label={`Quitar ${i.descripcion}`} title="Quitar" onClick={() => rpc('quitar_item_orden', { p_item: i.id })}><Trash2 size={14} /></button>}</td></tr>
          ))}
        </tbody>
        <tfoot>
          {Number(o.monto_delivery) > 0 && <tr><td colSpan={3}>Delivery</td><td style={{ textAlign: 'right' }}>{formatearSoles(o.monto_delivery)}</td></tr>}
          {o.cortesia && <tr><td colSpan={3}>Cortesía</td><td style={{ textAlign: 'right' }}>sin costo</td></tr>}
          {Number(o.gravada) > 0 && <tr><td colSpan={3}>Op. gravada</td><td style={{ textAlign: 'right' }}>{formatearSoles(o.gravada)}</td></tr>}
          {Number(o.exonerada) > 0 && <tr><td colSpan={3}>Op. exonerada</td><td style={{ textAlign: 'right' }}>{formatearSoles(o.exonerada)}</td></tr>}
          {Number(o.isc) > 0 && <tr><td colSpan={3}>ISC</td><td style={{ textAlign: 'right' }}>{formatearSoles(o.isc)}</td></tr>}
          <tr><td colSpan={3}>IGV</td><td style={{ textAlign: 'right' }}>{formatearSoles(o.igv)}</td></tr>
          {Number(o.recargo) > 0 && <tr><td colSpan={3}>Recargo al consumo</td><td style={{ textAlign: 'right' }}>{formatearSoles(o.recargo)}</td></tr>}
          {Number(o.icbper) > 0 && <tr><td colSpan={3}>ICBPER (bolsas)</td><td style={{ textAlign: 'right' }}>{formatearSoles(o.icbper)}</td></tr>}
          <tr className="total"><td colSpan={3}>Total</td><td style={{ textAlign: 'right' }}>{formatearSoles(o.total)}</td></tr>
        </tfoot>
      </table>

      <h4 className="detalle-subtitulo">Pagos</h4>
      {!o.pagos_orden.length ? <p className="pagina-sub" style={{ margin: 0 }}>Sin pagos todavía.</p> : (
        <ul className="lista-pagos">
          {o.pagos_orden.map((p) => <li key={p.id}><span>{nombreMedio(p.medio)}{p.metodo ? ` (${p.metodo})` : ''}{p.referencia ? ` · ${p.referencia}` : ''}{p.ultimos4 ? ` · **** ${p.ultimos4}` : ''}{Number(p.propina) > 0 ? ` · propina ${formatearSoles(p.propina)}` : ''}<small> {horaEnZona(p.creado_en)}</small></span><strong>{formatearSoles(p.monto)}</strong></li>)}
          <li className="total"><span>Pagado</span><strong>{formatearSoles(pagado)}</strong></li>
          {saldo > 0 && o.estado !== 'anulada' && <li className="saldo"><span>Saldo</span><strong>{formatearSoles(saldo)}</strong></li>}
        </ul>
      )}
      {o.estado === 'anulada' && <p className="config-nota">Anulada: {o.motivo_anulacion}</p>}
      {aviso && <div className="aviso-error" role="alert">{aviso}</div>}

      {modo === 'ver' && o.estado !== 'anulada' && (
        <div className="cita-acciones">
          {o.estado === 'abierta' && empresaId && <button className="chip" onClick={() => { setNuevas([]); setModo('agregar') }}><Plus size={14} /> Agregar productos</button>}
          {o.estado === 'abierta' && saldo > 0 && <button className="btn" onClick={() => setModo('cobrar')}>Cobrar {formatearSoles(saldo)}</button>}
          {o.flujo === 'aceptada' && (saldo <= 0 || o.cortesia) && o.orden_items.length > 0 && <button className="btn" disabled={ocupado} onClick={() => rpc('finalizar_orden', { p_orden: o.id })}>Finalizar</button>}
          <button className="chip cita-peligro" onClick={() => setModo('anular')}>Anular</button>
        </div>
      )}

      {modo === 'agregar' && (
        <div style={{ marginTop: 12 }}>
          <SelectorProductos empresaId={empresaId} lineas={nuevas} setLineas={setNuevas} />
          <div className="pos-total"><span>A agregar</span><strong>{formatearSoles(totalCarrito(nuevas))}</strong></div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="chip" onClick={() => setModo('ver')}>Volver</button>
            <button className="btn" disabled={ocupado || !nuevas.length} onClick={() => rpc('agregar_items_orden', { p_orden: o.id, p_items: nuevas.map((l) => ({ producto_id: l.id, cantidad: l.cantidad })) })}>{ocupado ? 'Agregando…' : 'Agregar a la orden'}</button>
          </div>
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

/** Abre la precuenta en formato ticket (80 mm) y lanza la impresion del navegador. */
export async function imprimirPrecuenta(id, nombreLocal = '') {
  const v = window.open('', '_blank', 'width=380,height=640')
  if (!v) return
  const { data: o } = await supabase.from('ordenes_venta').select('*, orden_items(*, orden_item_opciones(nombre, cantidad)), zonas_trabajo(nombre)').eq('id', id).single()
  if (!o) { v.close(); return }
  const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  const filas = o.orden_items.map((i) => `<tr><td>${Number(i.cantidad)} x ${esc(i.descripcion)}${i.orden_item_opciones?.length ? `<br><small>${esc(textoOpciones(i.orden_item_opciones))}</small>` : ''}</td><td class="d">${Number(i.total).toFixed(2)}</td></tr>`).join('')
  v.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Precuenta ${numeroOV(o.numero)}</title><style>
    body{font-family:ui-monospace,Menlo,Consolas,monospace;width:72mm;margin:0 auto;padding:4mm;font-size:12px;color:#000}
    h1{font-size:15px;text-align:center;margin:0 0 4px}p{margin:2px 0}.c{text-align:center}table{width:100%;border-collapse:collapse;margin:6px 0}
    td{padding:2px 0;vertical-align:top}.d{text-align:right;white-space:nowrap}hr{border:0;border-top:1px dashed #000;margin:6px 0}.t td{font-size:15px;font-weight:700}
    @media print{@page{size:80mm auto;margin:0}}</style></head><body>
    <h1>${esc(nombreLocal)}</h1><p class="c">PRECUENTA · ${numeroOV(o.numero)}</p><hr>
    <p>${esc(nombreTipoOrden(o.tipo_orden))}${o.zonas_trabajo ? ' · ' + esc(o.zonas_trabajo.nombre) : ''}${o.mesa ? ' · ' + esc(o.mesa) : ''}</p>
    ${o.cliente_nombre ? `<p>Cliente: ${esc(o.cliente_nombre)}</p>` : ''}<p>PAX: ${o.pax} · ${new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' })}</p>
    ${o.vendedor_nombre ? `<p>Atendió: ${esc(o.vendedor_nombre)}</p>` : ''}<hr>
    <table>${filas}</table><hr>
    <table>${Number(o.gravada) > 0 ? `<tr><td>Op. gravada</td><td class="d">${Number(o.gravada).toFixed(2)}</td></tr>` : ''}
    ${Number(o.exonerada) > 0 ? `<tr><td>Op. exonerada</td><td class="d">${Number(o.exonerada).toFixed(2)}</td></tr>` : ''}
    ${Number(o.isc) > 0 ? `<tr><td>ISC</td><td class="d">${Number(o.isc).toFixed(2)}</td></tr>` : ''}
    <tr><td>IGV</td><td class="d">${Number(o.igv).toFixed(2)}</td></tr>
    ${Number(o.recargo) > 0 ? `<tr><td>Recargo al consumo</td><td class="d">${Number(o.recargo).toFixed(2)}</td></tr>` : ''}
    ${Number(o.icbper) > 0 ? `<tr><td>ICBPER</td><td class="d">${Number(o.icbper).toFixed(2)}</td></tr>` : ''}
    ${Number(o.monto_delivery) > 0 ? `<tr><td>Delivery (incluido)</td><td class="d">${Number(o.monto_delivery).toFixed(2)}</td></tr>` : ''}<tr class="t"><td>TOTAL S/</td><td class="d">${Number(o.total).toFixed(2)}</td></tr></table>
    <hr><p class="c">Documento no válido como comprobante de pago</p>
    <script>window.onload=()=>{window.print();setTimeout(()=>window.close(),300)}<\/script></body></html>`)
  v.document.close()
}
