// Detalle de una orden en curso: panel lateral derecho como en IDPOS.
// Cabecera (cerrar, imprimir, descargar, más), OV-000003 y tipo, spot y "Cambiar", estado, nota,
// pestañas Pedido / Datos / Pagos y pie con "Total de la orden" + Finalizar (o Cobrar).
import { textoOpciones } from '../lib/gruposOpciones'
import { useCallback, useEffect, useState } from 'react'
import {
  X, Printer, Download, MoreHorizontal, MapPin, Plus, Minus, Trash2, ChevronDown, ChevronUp, Receipt, Users, CreditCard, Banknote, Smartphone, CircleDollarSign,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import SelectorProductos from './SelectorProductos'
import { Interruptor, ClientePOS } from './PosComunes'
import { imprimirPrecuenta } from '../pages/OrdenesVenta'
import { ICONO_TIPO, NOMBRE_TIPO } from '../lib/tiposOrden'
import { numeroOV, totalPagado, saldoOrden, nombreMedio, aCsv, descargarArchivo, totalCarrito } from '../lib/ventas'
import { horaEnZona, mensajeErrorReservas } from '../lib/reservas'
import { METODOS_POS, metodoPorId, validarPagos, pagoVacio } from '../lib/pos'

const soles = (n) => `S/ ${(Number(n) || 0).toFixed(2)}`
const ICONO_METODO = { efectivo: Banknote, tarjeta: CreditCard, yape: Smartphone, plin: Smartphone }

export default function DrawerOrden({ id, empresaId, nombreLocal, onClose, onCambio }) {
  const [o, setO] = useState(null)
  const [tab, setTab] = useState('pedido')
  const [aviso, setAviso] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [menu, setMenu] = useState(false)
  const [modo, setModo] = useState('')
  const [nota, setNota] = useState('')
  const [nuevas, setNuevas] = useState([])
  const [motivo, setMotivo] = useState('')
  const [pago, setPago] = useState(pagoVacio())
  const [otraId, setOtraId] = useState(false)
  const [masDetalles, setMasDetalles] = useState(false)
  const [cargos, setCargos] = useState(false)
  const [imprimir, setImprimir] = useState(true)
  const [mesas, setMesas] = useState(null)
  const [contacto, setContacto] = useState({ celular: '', correo: '' })

  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('ordenes_venta')
      .select('*, orden_items(*, orden_item_opciones(nombre, cantidad)), pagos_orden(*), zonas_trabajo(nombre), clientes(id, nombre, dni, celular, correo)').eq('id', id).single()
    if (error) { setAviso(mensajeErrorReservas(error, 'abrir la orden')); return }
    setO(data); setNota(data.nota || '')
    setPago((p) => ({ ...p, monto: String(saldoOrden(data, data.pagos_orden)) }))
  }, [id])
  useEffect(() => { cargar() }, [cargar])

  async function rpc(fn, args, ok) {
    setAviso(''); setOcupado(true)
    const { error } = await supabase.rpc(fn, args)
    setOcupado(false)
    if (error) { setAviso(mensajeErrorReservas(error, 'completar la acción')); return false }
    await cargar(); onCambio?.(); ok?.()
    return true
  }

  if (!o) {
    return (
      <div className="ip-drawer-fondo" onClick={onClose}>
        <aside className="idpos ip-drawer" onClick={(e) => e.stopPropagation()}>
          <div className="ip-drawer-iconos"><button aria-label="Cerrar" onClick={onClose}><X size={18} /></button></div>
          {aviso ? <div className="ip-aviso">{aviso}</div> : <div className="ip-drawer-esqueleto"><i /><i /><i /><i /></div>}
        </aside>
      </div>
    )
  }

  const pagado = totalPagado(o.pagos_orden)
  const saldo = saldoOrden(o, o.pagos_orden)
  const editable = o.flujo === 'aceptada' && o.estado !== 'anulada'
  const Icono = ICONO_TIPO[o.tipo_orden]
  const conMesa = ['en_mesa', 'en_habitacion'].includes(o.tipo_orden)
  const puedeFinalizar = editable && o.orden_items.length > 0 && (saldo <= 0 || o.cortesia)
  const m = metodoPorId(pago.metodo)

  function descargar() {
    const cols = [
      { titulo: 'OV', valor: () => numeroOV(o.numero) }, { titulo: 'Producto', valor: 'descripcion' }, { titulo: 'SKU', valor: 'sku' },
      { titulo: 'Cantidad', valor: (i) => Number(i.cantidad) }, { titulo: 'Precio unitario', valor: 'precio_unitario' }, { titulo: 'Total', valor: 'total' },
      { titulo: 'Comentario', valor: (i) => i.comentario || '' },
    ]
    descargarArchivo(`${numeroOV(o.numero)}.csv`, aCsv(o.orden_items, cols))
  }
  async function abrirMesas() {
    const { data } = await supabase.from('componentes').select('id, zona_id, nombre, capacidad, zonas_trabajo(nombre)').eq('local_id', o.local_id).eq('activo', true).order('orden')
    const { data: oc } = await supabase.from('ordenes_venta').select('componente_id').eq('local_id', o.local_id).eq('flujo', 'aceptada').neq('estado', 'anulada').not('componente_id', 'is', null)
    const set = new Set((oc || []).map((x) => x.componente_id))
    setMesas((data || []).map((x) => ({ ...x, ocupada: set.has(x.id) && x.id !== o.componente_id })))
  }
  function cobrar() {
    const err = validarPagos([pago], saldo)
    if (err) return setAviso(err)
    rpc('registrar_pago_pos', {
      p_orden: o.id,
      p: { medio: m.medio, metodo: m.metodo || null, monto: Number(pago.monto), recibido: m.medio === 'efectivo' && pago.recibido !== '' ? Number(pago.recibido) : null, referencia: pago.referencia || null, ultimos4: m.tarjeta ? pago.ultimos4 || null : null, propina: Number(pago.propina) || 0 },
    }, () => setPago(pagoVacio()))
  }
  async function finalizar() {
    const ok = await rpc('finalizar_orden', { p_orden: o.id })
    if (ok) { if (imprimir) imprimirPrecuenta(o.id, nombreLocal); onClose() }
  }

  return (
    <div className="ip-drawer-fondo" onClick={onClose}>
      <aside className="idpos ip-drawer" role="dialog" aria-modal="true" aria-label={numeroOV(o.numero)} onClick={(e) => e.stopPropagation()}>
        <div className="ip-drawer-iconos">
          <button aria-label="Cerrar" onClick={onClose}><X size={18} /></button>
          <span>
            <button aria-label="Imprimir" title="Imprimir" onClick={() => imprimirPrecuenta(o.id, nombreLocal)}><Printer size={17} /></button>
            <button aria-label="Descargar" title="Descargar" onClick={descargar}><Download size={17} /></button>
            <button aria-label="Más acciones" aria-expanded={menu} onClick={() => setMenu(!menu)}><MoreHorizontal size={18} /></button>
          </span>
          {menu && (
            <ul className="ip-menu-acciones" role="menu">
              {editable && <li><button role="menuitem" onClick={() => { setMenu(false); setTab('pedido'); setModo('agregar'); setNuevas([]) }}>Agregar productos</button></li>}
              {o.estado !== 'anulada' && <li><button role="menuitem" className="peligro" onClick={() => { setMenu(false); setModo('anular') }}>Anular orden</button></li>}
            </ul>
          )}
        </div>

        <div className="ip-drawer-scroll">
          <div className="ip-drawer-cab">
            <small>Creado {horaEnZona(o.creado_en)}</small>
            <div className="ip-fila"><h3>{numeroOV(o.numero)}</h3><span className="ip-pill">{Icono && <Icono size={13} />} {NOMBRE_TIPO[o.tipo_orden]}</span></div>
            <div className="ip-spot-linea"><MapPin size={13} /> {(o.zonas_trabajo?.nombre || '—').toUpperCase()}{o.mesa ? ` · ${o.mesa}` : ''}
              {editable && conMesa && <button className="ip-enlace" onClick={abrirMesas}>Cambiar</button>}
              {conMesa && <span className="ip-pax"><Users size={12} /> {o.pax}</span>}
            </div>
            <div className="ip-fila ip-orden-id"><small>Orden {o.id.slice(0, 13)}</small>
              <span className={`ip-estado ${o.estado === 'anulada' ? 'rojo' : ''}`}>• {o.estado === 'anulada' ? 'Anulado' : o.flujo === 'finalizada' ? 'Finalizado' : 'Aceptado'}</span></div>
            <input className="ip-input" placeholder="Nota sobre la orden" value={nota} disabled={!editable} maxLength={300} aria-label="Nota sobre la orden"
              onChange={(e) => setNota(e.target.value)} onBlur={() => nota !== (o.nota || '') && rpc('actualizar_orden_datos', { p_orden: o.id, p: { nota } })} />
            <div className="ip-segmento lleno" role="tablist">
              {['pedido', 'datos', 'pagos'].map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'activo' : ''} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
            </div>
          </div>

          {modo === 'anular' && (
            <form className="ip-bloque" onSubmit={(e) => { e.preventDefault(); rpc('anular_orden', { p_orden: o.id, p_motivo: motivo }, () => setModo('')) }}>
              <label className="ip-label">Motivo de la anulación<input className="ip-input" autoFocus maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></label>
              <div className="ip-fila"><button type="button" className="ip-enlace gris" onClick={() => setModo('')}>Cancelar</button><button className="ip-boton peligro" disabled={ocupado || motivo.trim().length < 3}>Anular</button></div>
            </form>
          )}

          {tab === 'pedido' && (
            <div className="ip-bloque">
              {o.orden_items.map((i) => (
                <div key={i.id} className="ip-item">
                  <span className="ip-item-cant">{Number(i.cantidad)}</span>
                  <span className="ip-item-info"><strong>{i.descripcion}</strong>{i.orden_item_opciones?.length > 0 && <small>{textoOpciones(i.orden_item_opciones)}</small>}{i.comentario && <small>{i.comentario}</small>}</span>
                  <span className="ip-item-total">{soles(i.total)}</span>
                  {editable && !o.pagos_orden.length && <button className="ip-circulo borrar" aria-label={`Quitar ${i.descripcion}`} onClick={() => rpc('quitar_item_orden', { p_item: i.id })}><Trash2 size={12} /></button>}
                </div>
              ))}
              {!o.orden_items.length && <p className="ip-nota">Sin productos todavía.</p>}
              {editable && modo !== 'agregar' && <button className="ip-enlace" onClick={() => { setModo('agregar'); setNuevas([]) }}><Plus size={14} /> Agregar productos</button>}
              {modo === 'agregar' && (
                <div className="ip-agregar">
                  <SelectorProductos empresaId={empresaId} lineas={nuevas} setLineas={setNuevas} />
                  <div className="ip-fila"><button className="ip-enlace gris" onClick={() => setModo('')}>Cancelar</button>
                    <button className="ip-boton" disabled={ocupado || !nuevas.length} onClick={() => rpc('agregar_items_orden', { p_orden: o.id, p_items: nuevas.map((l) => ({ producto_id: l.id, cantidad: l.cantidad })) }, () => setModo(''))}>Agregar {soles(totalCarrito(nuevas))}</button></div>
                </div>
              )}
              {o.cortesia && <p className="ip-nota">Orden marcada como cortesía.</p>}
            </div>
          )}

          {tab === 'datos' && (
            <div className="ip-bloque">
              <div className="ip-vendedor centro"><span>Vendedor</span><span className="ip-avatar">{(o.vendedor_nombre || '?').slice(0, 1).toUpperCase()}</span><Plus size={14} className="morado" /></div>
              <p className="ip-subtitulo">Cliente</p>
              {editable ? (
                <ClientePOS empresaId={empresaId} cliente={o.clientes || (o.cliente_nombre ? { nombre: o.cliente_nombre, dni: o.cliente_documento } : null)} contacto={contacto} setContacto={setContacto} sinContacto
                  onCambio={(c) => rpc('actualizar_orden_datos', { p_orden: o.id, p: { cliente_id: c?.id || null } })} />
              ) : (
                <div className="ip-cliente"><span className="ip-cliente-datos"><small>{o.cliente_documento || 'Sin documento'}</small><strong>{o.cliente_nombre || 'Sin cliente'}</strong></span></div>
              )}
              <Interruptor icono={<Receipt size={15} />} etiqueta="Emitir comprobante" valor={o.emitir_comprobante} disabled={!editable}
                onCambio={(v) => rpc('actualizar_orden_datos', { p_orden: o.id, p: { emitir_comprobante: v, tipo_comprobante: o.tipo_comprobante || 'boleta' } })} />
              {o.emitir_comprobante && (
                <div className="ip-radios" role="radiogroup" aria-label="Tipo de comprobante">
                  {[['boleta', 'Boleta'], ['factura', 'Factura']].map(([v, n]) => (
                    <button key={v} role="radio" disabled={!editable} aria-checked={o.tipo_comprobante === v} className={o.tipo_comprobante === v ? 'activo' : ''}
                      onClick={() => rpc('actualizar_orden_datos', { p_orden: o.id, p: { emitir_comprobante: true, tipo_comprobante: v } })}><span className="ip-radio" />{n}</button>
                  ))}
                </div>
              )}
              {o.emitir_comprobante && <Interruptor etiqueta="Usar otra identificación" valor={otraId} onCambio={setOtraId} disabled={!editable} />}
              {otraId && <p className="ip-nota">Elige arriba el cliente con el documento que irá en el comprobante.</p>}
              <div className="ip-fila">
                <button className="ip-enlace" onClick={() => setMasDetalles(!masDetalles)}>Más detalles {masDetalles ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</button>
                <label className="ip-check"><Printer size={14} /> Imprimir <input type="checkbox" checked={imprimir} onChange={(e) => setImprimir(e.target.checked)} /></label>
              </div>
              {masDetalles && <div className="ip-mas-detalles"><p>Vendedor: {o.vendedor_nombre || '—'}</p><p>Comensales: {o.pax}</p><p>La emisión a SUNAT se activa con el facturador.</p></div>}
            </div>
          )}

          {tab === 'pagos' && (
            <div className="ip-bloque">
              {o.pagos_orden.map((p) => (
                <div key={p.id} className="ip-pago-hecho">
                  <span><strong>{nombreMedio(p.medio)}{p.metodo ? ` (${p.metodo})` : ''}</strong><small>{horaEnZona(p.creado_en)}{p.referencia ? ` · Ref. ${p.referencia}` : ''}{p.ultimos4 ? ` · **** ${p.ultimos4}` : ''}{Number(p.propina) > 0 ? ` · Propina ${soles(p.propina)}` : ''}</small></span>
                  <strong>{soles(p.monto)}</strong>
                </div>
              ))}
              {!o.pagos_orden.length && <p className="ip-nota">Aún no hay pagos registrados.</p>}
              {editable && saldo > 0 && !o.cortesia && (
                <div className="ip-pago compacto">
                  <div className="ip-pago-cab"><span className="ip-chip">Pago {o.pagos_orden.length + 1}</span>
                    <select className="ip-mas-select" value={pago.metodo} onChange={(e) => setPago({ ...pago, metodo: e.target.value })} aria-label="Más métodos">
                      {METODOS_POS.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
                    </select></div>
                  <div className="ip-metodos">
                    {METODOS_POS.filter((x) => ['tarjeta_izipay', 'efectivo'].includes(x.id)).map((x) => {
                      const I = ICONO_METODO[x.medio] || CircleDollarSign
                      return <button key={x.id} className={pago.metodo === x.id ? 'activo' : ''} onClick={() => setPago({ ...pago, metodo: x.id })}><I size={15} className={`ico-${x.medio}`} /> {x.nombre}</button>
                    })}
                  </div>
                  <div className="ip-pago-campos dos">
                    <label><span>Monto a cobrar</span><span className="ip-soles"><span>S/</span><input type="number" min={0} step="0.01" value={pago.monto} onChange={(e) => setPago({ ...pago, monto: e.target.value })} /></span></label>
                    {m.medio === 'efectivo'
                      ? <label><span>Monto recibido</span><span className="ip-soles"><span>S/</span><input type="number" min={0} step="0.1" placeholder={pago.monto} value={pago.recibido} onChange={(e) => setPago({ ...pago, recibido: e.target.value })} /></span></label>
                      : <label><span>Número de referencia {m.tarjeta && '(*)'}</span><input className="ip-input" placeholder="0000" value={pago.referencia} onChange={(e) => setPago({ ...pago, referencia: e.target.value })} /></label>}
                    {m.tarjeta && <label><span>Últimos 4 digitos</span><input className="ip-input" inputMode="numeric" maxLength={4} placeholder="8888" value={pago.ultimos4} onChange={(e) => setPago({ ...pago, ultimos4: e.target.value.replace(/\D/g, '') })} /></label>}
                    <label><span>Propina</span><span className="ip-soles"><span>S/</span><input type="number" min={0} step="0.5" placeholder="0" value={pago.propina} onChange={(e) => setPago({ ...pago, propina: e.target.value })} /></span></label>
                  </div>
                  {m.medio === 'efectivo' && pago.recibido !== '' && Number(pago.recibido) > Number(pago.monto) && <p className="ip-vuelto">Vuelto: <strong>{soles(Number(pago.recibido) - Number(pago.monto))}</strong></p>}
                  <button className="ip-boton" disabled={ocupado} onClick={cobrar}>Registrar pago</button>
                </div>
              )}
            </div>
          )}

          <div className="ip-bloque ip-resumen">
            <p><span>Pagado</span><span>{soles(pagado)}</span></p>
            <button className="ip-fila ip-cargos" onClick={() => setCargos(!cargos)}><span>Cargos adicionales</span>{cargos ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</button>
            {cargos && <>
              <p className="tenue"><span>Delivery</span><span>{soles(o.monto_delivery)}</span></p>
              <p className="tenue"><span>Op. gravada</span><span>{soles(o.gravada)}</span></p>
              {Number(o.isc) > 0 && <p className="tenue"><span>ISC</span><span>{soles(o.isc)}</span></p>}
              <p className="tenue"><span>IGV</span><span>{soles(o.igv)}</span></p>
              <p className="tenue"><span>Recargo al consumo</span><span>{soles(o.recargo)}</span></p>
              <p className="tenue"><span>ICBPER (bolsas)</span><span>{soles(o.icbper)}</span></p>
            </>}
            {o.estado === 'anulada' && <p className="ip-nota">Anulada: {o.motivo_anulacion}</p>}
          </div>
        </div>

        <footer className="ip-drawer-pie">
          {aviso && <div className="ip-aviso" role="alert">{aviso}</div>}
          <div className="ip-fila">
            <span className="ip-total-orden"><small>Total de la orden</small><strong>{soles(o.total)}</strong></span>
            {puedeFinalizar && <button className="ip-boton grande" disabled={ocupado} onClick={finalizar}>Finalizar</button>}
            {editable && !puedeFinalizar && saldo > 0 && !o.cortesia && <button className="ip-boton grande" onClick={() => setTab('pagos')}>Cobrar {soles(saldo)}</button>}
          </div>
        </footer>

        {mesas && (
          <div className="ip-mini-modal" role="dialog" aria-label="Cambiar mesa">
            <header><strong>Cambiar mesa</strong><button aria-label="Cerrar" onClick={() => setMesas(null)}><X size={16} /></button></header>
            <div className="ip-mesas chico">
              {mesas.map((x) => (
                <button key={x.id} disabled={x.ocupada} className={`ip-mesa-card ${x.ocupada ? 'ocupada' : 'libre'} ${x.id === o.componente_id ? 'elegida' : ''}`}
                  onClick={() => rpc('cambiar_mesa_orden', { p_orden: o.id, p_componente: x.id, p_pax: null }, () => setMesas(null))}>
                  <strong>{x.nombre}</strong><small>{x.zonas_trabajo?.nombre}</small>
                </button>
              ))}
              {!mesas.length && <p className="ip-nota">No hay mesas registradas.</p>}
            </div>
            <div className="ip-stepper"><span>Personas</span>
              <button className="menos" aria-label="Una persona menos" onClick={() => o.componente_id && rpc('cambiar_mesa_orden', { p_orden: o.id, p_componente: o.componente_id, p_pax: Math.max(1, o.pax - 1) })}><Minus size={12} /></button>
              <strong>{o.pax}</strong>
              <button className="mas" aria-label="Una persona más" onClick={() => o.componente_id && rpc('cambiar_mesa_orden', { p_orden: o.id, p_componente: o.componente_id, p_pax: o.pax + 1 })}><Plus size={12} /></button>
            </div>
          </div>
        )}
      </aside>
    </div>
  )
}
