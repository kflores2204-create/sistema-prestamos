// Crear orden (POS de pantalla completa), como en IDPOS:
//  izquierda: catálogo (buscador, categorías, productos) o "Registra pagos";
//  derecha: tipo de orden, spot, mesa y comensales, detalles, cliente y pestañas Pedido / Datos / Pagos.
// Todo se guarda en UNA llamada (crear_orden_pos, migración 0016): orden + productos + pagos (+ finalizar).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  X, Search, RefreshCw, Plus, Minus, Trash2, Users, Gift, Receipt, Printer, ChevronDown, ChevronUp, UserRound, IdCard, ShoppingCart, Armchair, MessageSquare, Bike,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import Modal from '../components/Modal'
import ClienteModalCrear from '../components/ClienteModalCrear'
import { useLocalesReservas, SelectorLocal } from './Agenda'
import { imprimirPrecuenta } from './OrdenesVenta'
import { ICONO_TIPO } from './Ordenes'
import { categoriasConRuta, nuevaClave } from '../lib/ventas'
import { formatearSoles, mensajeErrorReservas } from '../lib/reservas'
import {
  METODOS_POS, metodoPorId, TIPOS_CON_MESA, TIPOS_CON_DELIVERY, pagarPorDefecto, totalesPedido, pagoVacio, repartir,
  resumenPagos, validarOrden, armarPayload, puedeFinalizar,
} from '../lib/pos'

const ORDEN_TIPOS = ['delivery_express', 'en_mesa', 'recojo', 'envio', 'backoffice', 'en_habitacion']
const NOMBRE_TIPO = { en_mesa: 'Mesa', recojo: 'Recojo', envio: 'Envío', delivery_express: 'Delivery express', backoffice: 'Backoffice', en_habitacion: 'Habitación' }
const zonaAtiende = (z, t) => !z.tipos_orden?.length || z.tipos_orden.includes(t)

export default function CrearOrden() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { empresaActual, locales, localId, setLocalId, local } = useLocalesReservas()
  const empresaId = empresaActual?.id

  // Datos del local
  const [zonas, setZonas] = useState([])
  const [mesas, setMesas] = useState([])
  const [ocupadas, setOcupadas] = useState({})
  const [productos, setProductos] = useState(null)
  const [categorias, setCategorias] = useState([])
  const [vendedor, setVendedor] = useState('')
  const [errorCarga, setErrorCarga] = useState('')

  // Estado de la orden
  const [tipo, setTipo] = useState(params.get('tipo') || '')
  const [zona, setZona] = useState(params.get('zona') || '')
  const [mesa, setMesa] = useState(null)
  const [pax, setPax] = useState(1)
  const [nota, setNota] = useState('')
  const [cliente, setCliente] = useState(null)
  const [lineas, setLineas] = useState([])
  const [cortesia, setCortesia] = useState(false)
  const [delivery, setDelivery] = useState('')
  const [comprobante, setComprobante] = useState(false)
  const [tipoComprobante, setTipoComprobante] = useState('boleta')
  const [imprimir, setImprimir] = useState(true)
  const [pagar, setPagar] = useState(true)
  const [pagos, setPagos] = useState([pagoVacio()])
  const [clave, setClave] = useState(nuevaClave)

  // UI
  const [tab, setTab] = useState('pedido')
  const [buscar, setBuscar] = useState('')
  const [cat, setCat] = useState('')
  const [mesaAbierta, setMesaAbierta] = useState(false)
  const [panelMovil, setPanelMovil] = useState(false)
  const [compacto, setCompacto] = useState(false)
  const [aviso, setAviso] = useState('')
  const [guardando, setGuardando] = useState(false)

  const cargar = useCallback(async () => {
    if (!localId || !empresaId) return
    const [z, c, o, p, cg] = await Promise.all([
      supabase.from('zonas_trabajo').select('id, nombre, orden, tipos_orden, caja_id').eq('local_id', localId).eq('activo', true).order('orden').order('nombre'),
      supabase.from('componentes').select('id, zona_id, nombre, tipo, capacidad, orden').eq('local_id', localId).eq('activo', true).order('orden').order('nombre'),
      supabase.from('ordenes_venta').select('id, componente_id, pax, total').eq('local_id', localId).eq('flujo', 'aceptada').neq('estado', 'anulada').not('componente_id', 'is', null),
      supabase.from('productos').select('id, sku, nombre, precio, categoria_id, imagen_url').eq('empresa_id', empresaId).eq('activo', true).order('nombre'),
      supabase.from('categorias').select('id, nombre, padre_id, activo').eq('empresa_id', empresaId).eq('activo', true),
    ])
    const err = z.error || c.error || o.error || p.error
    if (err) { setErrorCarga(mensajeErrorReservas(err, 'cargar el punto de venta')); setProductos([]); return }
    setErrorCarga('')
    setZonas(z.data); setMesas(c.data); setProductos(p.data); setCategorias(cg.data || [])
    setOcupadas(Object.fromEntries(o.data.map((x) => [x.componente_id, x])))
  }, [localId, empresaId])
  useEffect(() => { cargar() }, [cargar])
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      const u = data?.user
      setVendedor(u?.user_metadata?.nombre || u?.user_metadata?.full_name || u?.email || '')
    })
  }, [])

  // Tipos que atiende algún spot del local
  const tipos = useMemo(() => ORDEN_TIPOS.filter((t) => zonas.some((z) => zonaAtiende(z, t))), [zonas])
  useEffect(() => { if (tipos.length && !tipos.includes(tipo)) cambiarTipo(tipos.includes('recojo') ? 'recojo' : tipos[0]) }, [tipos]) // eslint-disable-line react-hooks/exhaustive-deps
  const spots = zonas.filter((z) => zonaAtiende(z, tipo))
  const conMesa = TIPOS_CON_MESA.includes(tipo)
  const conDelivery = TIPOS_CON_DELIVERY.includes(tipo)

  function cambiarTipo(t) {
    setTipo(t)
    const zs = zonas.filter((z) => zonaAtiende(z, t))
    // En mesa se prefiere un spot que tenga mesas registradas
    const conMesas = TIPOS_CON_MESA.includes(t) ? zs.filter((z) => mesas.some((m) => m.zona_id === z.id)) : zs
    const candidatos = conMesas.length ? conMesas : zs
    const nuevaZona = candidatos.some((z) => z.id === zona) ? zona : candidatos[0]?.id || ''
    setZona(nuevaZona)
    setMesa(null)
    setPagar(pagarPorDefecto(t))
    if (!TIPOS_CON_DELIVERY.includes(t)) setDelivery('')
    if (TIPOS_CON_MESA.includes(t)) setMesaAbierta(true)
    if (tab === 'pagos' && !pagarPorDefecto(t)) setTab('pedido')
  }

  const totales = totalesPedido(lineas, { delivery: conDelivery ? delivery : 0, cortesia })
  const resumen = resumenPagos(pagos, totales.total)
  const cobra = pagar && !cortesia && totales.total > 0
  const finalizable = puedeFinalizar({ pagar: cobra, pagos, total: totales.total, cortesia, lineas })

  // Con un solo pago, el monto sigue al total mientras el usuario no lo cambie a mano
  useEffect(() => {
    setPagos((ps) => (ps.length === 1 && !ps[0].tocado ? [{ ...ps[0], monto: totales.total ? String(totales.total) : '' }] : ps))
  }, [totales.total])

  // Catálogo
  const cats = useMemo(() => categoriasConRuta(categorias).filter((c) => (productos || []).some((p) => p.categoria_id === c.id)), [categorias, productos])
  const q = buscar.trim().toLowerCase()
  const visibles = (productos || []).filter((p) => (!cat || p.categoria_id === cat) && (!q || p.nombre.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)))
  const cantidadDe = (id) => lineas.filter((l) => l.id === id).reduce((a, l) => a + l.cantidad, 0)
  const agregar = (p) => setLineas((ls) => ls.some((l) => l.id === p.id) ? ls.map((l) => l.id === p.id ? { ...l, cantidad: l.cantidad + 1 } : l) : [...ls, { ...p, cantidad: 1, comentario: '' }])
  const cambiarCantidad = (id, d) => setLineas((ls) => ls.flatMap((l) => (l.id !== id ? [l] : l.cantidad + d <= 0 ? [] : [{ ...l, cantidad: l.cantidad + d }])))
  const ponerComentario = (id, comentario) => setLineas((ls) => ls.map((l) => (l.id === id ? { ...l, comentario } : l)))

  function cambiarNumeroPagos(n) {
    const nuevo = Math.min(6, Math.max(1, n))
    const montos = repartir(totales.total, nuevo)
    setPagos((ps) => montos.map((m, i) => ({ ...(ps[i] || pagoVacio()), monto: String(m), tocado: nuevo > 1 })))
  }
  const editarPago = (i, cambios) => setAviso('') || setPagos((ps) => ps.map((p, j) => (j === i ? { ...p, ...cambios, tocado: true } : p)))

  async function crear(finalizar) {
    const error = validarOrden({ tipo, zona, mesa, lineas, pagar: cobra, pagos, total: totales.total, cortesia })
    if (error) {
      setAviso(error)
      if (error.includes('mesa')) setMesaAbierta(true)
      else if (error.includes('pago') || error.includes('referencia') || error.includes('monto') || error.includes('recibido')) setTab('pagos')
      return
    }
    setAviso(''); setGuardando(true)
    const payload = armarPayload({
      localId, zona, tipo, mesa, pax, nota, cliente, lineas, cortesia, delivery, comprobante, tipoComprobante, clave, finalizar,
      pagar: cobra, pagos, total: totales.total,
    })
    const { data, error: e } = await supabase.rpc('crear_orden_pos', { p: payload })
    setGuardando(false)
    if (e) { setAviso(mensajeErrorReservas(e, 'crear la orden')); return }
    if (imprimir) imprimirPrecuenta(data, local?.nombre)
    setClave(nuevaClave())
    navigate(`/ventas/ordenes?creada=${data}${finalizar ? '&finalizada=1' : ''}`)
  }

  const zonaSel = zonas.find((z) => z.id === zona)
  const totalBoton = formatearSoles(totales.total)

  if (locales && !locales.length) return <div className="pos-vacio"><p>Primero crea un local.</p></div>

  return (
    <div className="pos-pantalla">
      {/* ---------- Izquierda: catálogo o pagos ---------- */}
      <section className="pos-izq" aria-label={tab === 'pagos' ? 'Registra pagos' : 'Catálogo'}>
        {tab === 'pagos' && cobra ? (
          <PanelPagos pagos={pagos} total={totales.total} resumen={resumen} onNumero={cambiarNumeroPagos} onEditar={editarPago} />
        ) : <>
          <div className="pos-barra">
            <button className="icono-boton" aria-label="Cerrar y volver a órdenes" title="Volver a órdenes" onClick={() => navigate('/ventas/ordenes')}><X size={20} /></button>
            <div className="search-box pos-buscar">
              <Search size={16} aria-hidden="true" />
              <input className="input" placeholder="Busca por nombre o código SKU" value={buscar} onChange={(e) => setBuscar(e.target.value)} aria-label="Buscar producto"
                onKeyDown={(e) => { if (e.key === 'Enter' && visibles[0]) { e.preventDefault(); agregar(visibles[0]); setBuscar('') } }} />
            </div>
            <button className="icono-boton" aria-label="Actualizar catálogo" title="Actualizar" onClick={cargar}><RefreshCw size={18} /></button>
            {locales?.length > 1 && <SelectorLocal locales={locales} localId={localId} setLocalId={(id) => { setLocalId(id); setMesa(null); setZona('') }} />}
            <span className="pos-moneda" title="Moneda">S/</span>
          </div>
          {cats.length > 0 && (
            <div className="pos-categorias" role="tablist" aria-label="Categorías">
              <button role="tab" aria-selected={!cat} className={!cat ? 'activo' : ''} onClick={() => setCat('')}>Todos</button>
              {cats.map((c) => <button key={c.id} role="tab" aria-selected={cat === c.id} className={cat === c.id ? 'activo' : ''} onClick={() => setCat(c.id)}>{c.ruta}</button>)}
            </div>
          )}
          {errorCarga && <div className="aviso-error" role="alert">{errorCarga}</div>}
          <div className="pos-productos">
            {productos === null && Array.from({ length: 8 }).map((_, i) => <div key={i} className="pos-prod esqueleto" aria-hidden="true" />)}
            {productos?.length === 0 && !errorCarga && <p className="pagina-sub">No hay productos activos. Créalos en Ventas › Catálogo.</p>}
            {productos?.length > 0 && !visibles.length && <p className="pagina-sub">Nada coincide con la búsqueda.</p>}
            {visibles.map((p) => {
              const n = cantidadDe(p.id)
              return (
                <button key={p.id} className={`pos-prod ${n ? 'sel' : ''}`} onClick={() => agregar(p)} aria-label={`Agregar ${p.nombre}, ${formatearSoles(p.precio)}`}>
                  <span className="pos-prod-img" aria-hidden="true">{p.imagen_url ? <img src={p.imagen_url} alt="" loading="lazy" /> : p.nombre.slice(0, 2).toUpperCase()}</span>
                  <span className="pos-prod-info">
                    <span className="pos-prod-nombre">{p.nombre}</span>
                    <strong>{formatearSoles(p.precio)}</strong>
                    <small>{p.sku}</small>
                  </span>
                  <span className="pos-prod-cant">{n > 0 && <em>{n}</em>}<span className="pos-mas"><Plus size={16} strokeWidth={2.6} /></span></span>
                </button>
              )
            })}
          </div>
        </>}
        {/* Barra inferior en celular: abre el pedido */}
        <button className="pos-ver-pedido" onClick={() => setPanelMovil(true)}>
          <ShoppingCart size={18} /> Ver pedido {totales.unidades > 0 && <em>{totales.unidades}</em>}<strong>{totalBoton}</strong>
        </button>
      </section>

      {/* ---------- Derecha: datos de la orden ---------- */}
      <aside className={`pos-der ${panelMovil ? 'abierto' : ''}`} aria-label="Orden">
        <button className="pos-cerrar-panel" onClick={() => setPanelMovil(false)} aria-label="Volver al catálogo"><ChevronDown size={20} /> Catálogo</button>
        <div className="pos-tipos" role="radiogroup" aria-label="Tipo de orden">
          {tipos.map((t) => {
            const Icono = ICONO_TIPO[t]
            return <button key={t} role="radio" aria-checked={tipo === t} className={tipo === t ? 'sel' : ''} onClick={() => cambiarTipo(t)}><Icono size={18} /><span>{NOMBRE_TIPO[t]}</span></button>
          })}
          {!tipos.length && zonas.length === 0 && productos !== null && <p className="pagina-sub" style={{ padding: 12 }}>Este local no tiene spots. Créalos en Configuración › Locales.</p>}
        </div>

        <div className="pos-der-scroll">
          <div className="pos-cabecera">
            <div className="pos-fila">
              <label className="pos-spot">
                <span className="sr-only">Spot</span>
                <select value={zona} onChange={(e) => { setZona(e.target.value); setMesa(null) }} aria-label="Spot">
                  {spots.map((z) => <option key={z.id} value={z.id}>{z.nombre.toUpperCase()}</option>)}
                </select>
              </label>
              <button className="icono-boton" aria-label={compacto ? 'Mostrar detalles' : 'Ocultar detalles'} onClick={() => setCompacto(!compacto)}>{compacto ? <ChevronDown size={16} /> : <ChevronUp size={16} />}</button>
            </div>

            {conMesa && (
              <div className="pos-fila">
                <button className={`pos-mesa ${mesa ? 'elegida' : ''}`} onClick={() => setMesaAbierta(true)}>
                  <Armchair size={16} /> {mesa ? mesa.nombre : 'Elegir mesa'}
                </button>
                <div className="pos-pax" aria-label="Comensales">
                  <Users size={16} aria-hidden="true" />
                  <button aria-label="Un comensal menos" onClick={() => setPax(Math.max(1, pax - 1))}><Minus size={14} /></button>
                  <strong aria-live="polite">{pax}</strong>
                  <button aria-label="Un comensal más" onClick={() => setPax(Math.min(99, pax + 1))}><Plus size={14} /></button>
                </div>
              </div>
            )}

            {!compacto && <>
              <div className="pos-campo"><MessageSquare size={15} aria-hidden="true" />
                <input placeholder={conDelivery ? 'Dirección y referencia de entrega' : 'Escribe detalles adicionales'} maxLength={300} value={nota} onChange={(e) => setNota(e.target.value)} aria-label="Detalles adicionales" />
              </div>
              <BuscadorClientePOS empresaId={empresaId} cliente={cliente} onCambio={setCliente} />
            </>}
          </div>

          <div className="pos-tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'pedido'} className={tab === 'pedido' ? 'activo' : ''} onClick={() => setTab('pedido')}>Pedido{totales.unidades > 0 && <em>{totales.unidades}</em>}</button>
            <button role="tab" aria-selected={tab === 'datos'} className={tab === 'datos' ? 'activo' : ''} onClick={() => setTab('datos')}>Datos</button>
            {cobra && <button role="tab" aria-selected={tab === 'pagos'} className={tab === 'pagos' ? 'activo' : ''} onClick={() => { setTab('pagos'); setPanelMovil(false) }}>Pagos</button>}
          </div>

          {tab === 'pedido' && (
            <div className="pos-pedido">
              {!lineas.length ? (
                <div className="pos-carrito-vacio"><ShoppingCart size={34} aria-hidden="true" /><p>Aún no hay productos agregados a la orden.</p></div>
              ) : <>
                <div className="pos-pedido-cab"><span>Total <em>{totales.unidades}</em></span><button className="enlace-peligro" onClick={() => setLineas([])}><Trash2 size={14} /> Vaciar canasta</button></div>
                <ul className="pos-lineas">
                  {lineas.map((l) => (
                    <li key={l.id}>
                      <div className="pos-linea-top">
                        <span className="pos-linea-nombre">{l.nombre}<strong>{formatearSoles(l.precio * l.cantidad)}</strong></span>
                        <div className="pos-pax">
                          <button aria-label={l.cantidad === 1 ? `Quitar ${l.nombre}` : `Uno menos de ${l.nombre}`} onClick={() => cambiarCantidad(l.id, -1)}>{l.cantidad === 1 ? <Trash2 size={14} /> : <Minus size={14} />}</button>
                          <strong>{l.cantidad} u</strong>
                          <button aria-label={`Uno más de ${l.nombre}`} onClick={() => cambiarCantidad(l.id, 1)}><Plus size={14} /></button>
                        </div>
                      </div>
                      <input className="pos-comentario" placeholder="Agrega algún comentario" maxLength={200} value={l.comentario} onChange={(e) => ponerComentario(l.id, e.target.value)} aria-label={`Comentario para ${l.nombre}`} />
                    </li>
                  ))}
                </ul>
              </>}
              <Interruptor icono={<Gift size={16} />} etiqueta="Marcar como cortesía" valor={cortesia} onCambio={(v) => { setCortesia(v); if (v && tab === 'pagos') setTab('pedido') }} />
            </div>
          )}

          {tab === 'datos' && (
            <div className="pos-datos">
              <div className="pos-vendedor"><span>Vendedor / mesero</span><strong><UserRound size={15} /> {vendedor || '—'}</strong></div>
              {conDelivery && (
                <label className="pos-delivery"><Bike size={16} /> Precio del delivery
                  <span className="pos-soles"><span>S/</span><input type="number" min={0} step="0.5" inputMode="decimal" value={delivery} onChange={(e) => setDelivery(e.target.value)} placeholder="0.00" /></span>
                </label>
              )}
              <Interruptor icono={<Receipt size={16} />} etiqueta="Pagar ahora" ayuda={conMesa ? 'En mesa se suele cobrar al final, al imprimir la OV.' : ''} valor={pagar} onCambio={setPagar} disabled={cortesia} />
              <Interruptor icono={<Receipt size={16} />} etiqueta="Emitir comprobante" valor={comprobante} onCambio={setComprobante} />
              {comprobante && (
                <div className="pos-comprobante" role="radiogroup" aria-label="Tipo de comprobante">
                  {[['boleta', 'Boleta'], ['factura', 'Factura']].map(([v, n]) => (
                    <button key={v} role="radio" aria-checked={tipoComprobante === v} className={tipoComprobante === v ? 'sel' : ''} onClick={() => setTipoComprobante(v)}><span className="radio" />{n}</button>
                  ))}
                  {tipoComprobante === 'factura' && !(cliente?.dni?.length === 11) && <p className="config-nota" style={{ gridColumn: '1 / -1', margin: 0 }}>Para factura elige un cliente con RUC.</p>}
                  <p className="config-nota" style={{ gridColumn: '1 / -1', margin: 0 }}>La emisión electrónica (SUNAT) se activará con el facturador; por ahora queda registrado en la orden.</p>
                </div>
              )}
              <label className="pos-check"><input type="checkbox" checked={imprimir} onChange={(e) => setImprimir(e.target.checked)} /> <Printer size={15} /> Imprimir al crear</label>
            </div>
          )}

          {tab === 'pagos' && cobra && (
            <div className="pos-pagos-resumen">
              <p><span>Monto a cobrar</span><strong>{formatearSoles(totales.total)}</strong></p>
              <p><span>Cobrado</span><strong>{formatearSoles(resumen.cobrado)}</strong></p>
              {resumen.falta > 0 && <p className="falta"><span>Falta</span><strong>{formatearSoles(resumen.falta)}</strong></p>}
              {resumen.vuelto > 0 && <p><span>Vuelto</span><strong>{formatearSoles(resumen.vuelto)}</strong></p>}
              <button className="chip pos-solo-movil" onClick={() => setPanelMovil(false)}>Editar pagos</button>
            </div>
          )}

          <div className="pos-totales">
            {totales.delivery > 0 && !cortesia && <p><span>Subtotal</span><span>{formatearSoles(totales.subtotal)}</span></p>}
            {totales.delivery > 0 && !cortesia && <p><span>Delivery</span><span>{formatearSoles(totales.delivery)}</span></p>}
            {cortesia && <p><span>Cortesía</span><span>−{formatearSoles(totales.subtotal)}</span></p>}
            <p className="total"><span>Total</span><strong>{totalBoton}</strong></p>
          </div>
        </div>

        <div className="pos-acciones">
          {aviso && <div className="aviso-error" role="alert">{aviso}</div>}
          {zonaSel && conMesa && mesa && <p className="pos-resumen-linea">{zonaSel.nombre} · {mesa.nombre} · {pax} {pax === 1 ? 'comensal' : 'comensales'}</p>}
          {finalizable && (cobra || cortesia) ? (
            <div className="pos-botones">
              <button className="btn pos-btn-principal" disabled={guardando} onClick={() => crear(true)}>{guardando ? 'Creando…' : `Crear y finalizar ${totalBoton}`}</button>
              <button className="btn secondary" disabled={guardando} onClick={() => crear(false)} title="Crear sin finalizar">Solo crear</button>
            </div>
          ) : (
            <button className="btn pos-btn-principal" disabled={guardando || !lineas.length} onClick={() => crear(false)}>
              {guardando ? 'Creando…' : cobra && resumen.falta > 0 && resumen.cobrado > 0 ? `Crear (falta ${formatearSoles(resumen.falta)})` : `Crear orden ${totalBoton}`}
            </button>
          )}
        </div>
      </aside>

      {mesaAbierta && conMesa && (
        <MesaModal zonas={spots} mesas={mesas} ocupadas={ocupadas} zona={zona} mesa={mesa} pax={pax}
          onClose={() => setMesaAbierta(false)}
          onElegir={(m, p) => { setMesa(m); setZona(m.zona_id); setPax(p); setMesaAbierta(false) }} />
      )}
    </div>
  )
}

function Interruptor({ icono, etiqueta, ayuda, valor, onCambio, disabled }) {
  return (
    <label className={`pos-interruptor ${disabled ? 'deshabilitado' : ''}`}>
      <span className="pos-interruptor-texto">{icono}<span>{etiqueta}{ayuda && <small>{ayuda}</small>}</span></span>
      <input type="checkbox" role="switch" checked={valor && !disabled} disabled={disabled} onChange={(e) => onCambio(e.target.checked)} />
      <span className="interruptor-pista" aria-hidden="true" />
    </label>
  )
}

// "Asigna la mesa de tu cliente": spots en pestañas, mesas libres/ocupadas y comensales
function MesaModal({ zonas, mesas, ocupadas, zona, mesa, pax, onClose, onElegir }) {
  const [z, setZ] = useState(() => mesa?.zona_id || (mesas.some((m) => m.zona_id === zona) ? zona : zonas.find((s) => mesas.some((m) => m.zona_id === s.id))?.id || zona || zonas[0]?.id))
  const [sel, setSel] = useState(mesa)
  const [p, setP] = useState(pax)
  const delSpot = mesas.filter((m) => m.zona_id === z)
  const libres = delSpot.filter((m) => !ocupadas[m.id]).length
  return (
    <Modal title="Asigna la mesa de tu cliente" subtitle={`${libres} de ${delSpot.length} disponibles`} onClose={onClose} width={720}>
      <div className="pos-categorias" role="tablist" aria-label="Spots">
        {zonas.map((s) => {
          const n = mesas.filter((m) => m.zona_id === s.id).length
          return <button key={s.id} role="tab" aria-selected={z === s.id} className={z === s.id ? 'activo' : ''} onClick={() => setZ(s.id)}>{s.nombre}{n > 0 && <small> {n}</small>}</button>
        })}
      </div>
      <div className="mesas-leyenda"><span><i className="libre" /> Disponible</span><span><i className="ocupada" /> Ocupada</span><span><i className="elegida" /> Elegida</span></div>
      {!delSpot.length ? (
        <p className="pagina-sub">Este spot no tiene mesas registradas. Agrégalas en Configuración de tienda › Spots.</p>
      ) : (
        <div className="mesas-grid">
          {delSpot.map((m) => {
            const oc = ocupadas[m.id]
            return (
              <button key={m.id} disabled={!!oc} className={`mesa ${oc ? 'ocupada' : ''} ${sel?.id === m.id ? 'elegida' : ''} ${m.tipo}`}
                onClick={() => { setSel(m); if (p > m.capacidad) setP(m.capacidad) }}
                aria-label={`${m.nombre}, ${oc ? `ocupada, ${oc.pax} personas` : `disponible, ${m.capacidad} personas`}`} aria-pressed={sel?.id === m.id}>
                <strong>{m.nombre}</strong>
                <span><Users size={13} aria-hidden="true" /> {oc ? oc.pax : m.capacidad}</span>
                {oc && <small>{formatearSoles(oc.total)}</small>}
              </button>
            )
          })}
        </div>
      )}
      <div className="mesa-pie">
        <div className="pos-pax grande" aria-label="Comensales">
          <span>Comensales</span>
          <button aria-label="Un comensal menos" onClick={() => setP(Math.max(1, p - 1))}><Minus size={16} /></button>
          <strong aria-live="polite">{p}</strong>
          <button aria-label="Un comensal más" onClick={() => setP(Math.min(99, p + 1))}><Plus size={16} /></button>
        </div>
        <button className="btn" disabled={!sel} onClick={() => onElegir(sel, p)}>{sel ? `Asignar ${sel.nombre}` : 'Elige una mesa'}</button>
      </div>
      {sel && p > sel.capacidad && <p className="config-nota">La mesa es para {sel.capacidad}; igual puedes asignarla.</p>}
    </Modal>
  )
}

// Cliente: busca por nombre o documento; si no existe, se crea (consulta RENIEC/SUNAT con DNI o RUC)
function BuscadorClientePOS({ empresaId, cliente, onCambio }) {
  const [texto, setTexto] = useState('')
  const [res, setRes] = useState([])
  const [abierto, setAbierto] = useState(false)
  const [creando, setCreando] = useState(false)
  const q = texto.trim()

  useEffect(() => {
    if (q.length < 2 || !empresaId) { setRes([]); return }
    const t = setTimeout(async () => {
      const limpio = q.replace(/[%,()]/g, ' ')
      const { data } = await supabase.from('clientes').select('id, nombre, dni, tipo_documento, celular, correo')
        .eq('empresa_id', empresaId).or(`nombre.ilike.%${limpio}%,dni.ilike.${limpio}%`).order('nombre').limit(8)
      setRes(data || [])
    }, 250)
    return () => clearTimeout(t)
  }, [q, empresaId])

  if (cliente) {
    return (
      <div className="pos-cliente-elegido">
        <UserRound size={18} aria-hidden="true" />
        <span><small>{cliente.dni || 'Sin documento'}</small><strong>{cliente.nombre}</strong></span>
        <button className="icono-boton" aria-label="Quitar cliente" onClick={() => onCambio(null)}><X size={16} /></button>
      </div>
    )
  }
  return (
    <div className="pos-cliente">
      <div className="pos-campo"><UserRound size={15} aria-hidden="true" />
        <input placeholder="Busca por nombre o documento" value={texto} onChange={(e) => { setTexto(e.target.value); setAbierto(true) }} onFocus={() => setAbierto(true)}
          onBlur={() => setTimeout(() => setAbierto(false), 150)} aria-label="Buscar cliente" aria-expanded={abierto && q.length > 0} />
        <span className="pos-campo-etiqueta"><IdCard size={14} /> Identificación</span>
      </div>
      {abierto && q.length > 0 && (
        <ul className="pos-sugerencias" role="listbox">
          <li><button onMouseDown={(e) => e.preventDefault()} onClick={() => { setCreando(true); setAbierto(false) }}><Plus size={14} /> Crear cliente “{q}”</button></li>
          {res.map((c) => <li key={c.id}><button onMouseDown={(e) => e.preventDefault()} onClick={() => { onCambio(c); setTexto(''); setAbierto(false) }}><strong>{c.nombre}</strong><small>{c.dni || '—'}</small></button></li>)}
        </ul>
      )}
      {creando && <ClienteModalCrear nombreInicial={q} onClose={() => setCreando(false)} onCreado={(c) => { onCambio(c); setCreando(false); setTexto('') }} />}
    </div>
  )
}

// "Registra pagos": ¿cuántos pagos?, método por pago, monto, recibido, referencia, últimos 4 y propina
function PanelPagos({ pagos, total, resumen, onNumero, onEditar }) {
  const [mas, setMas] = useState(null)
  const frecuentes = METODOS_POS.filter((m) => m.frecuente)
  return (
    <div className="pos-registro-pagos">
      <div className="pos-barra">
        <h3>Registra pagos</h3>
        <div className="pos-pax"><span>¿Cuántos pagos?</span>
          <button aria-label="Un pago menos" onClick={() => onNumero(pagos.length - 1)}><Minus size={14} /></button>
          <strong>{pagos.length}</strong>
          <button aria-label="Un pago más" onClick={() => onNumero(pagos.length + 1)}><Plus size={14} /></button>
        </div>
      </div>
      <div className="pos-pagos-lista">
        {pagos.map((p, i) => {
          const m = metodoPorId(p.metodo)
          const vuelto = m.medio === 'efectivo' && p.recibido !== '' ? Number(p.recibido) - Number(p.monto || 0) : null
          return (
            <fieldset key={i} className="pos-pago">
              <legend>Pago {i + 1}</legend>
              <div className="pos-metodos">
                {frecuentes.map((f) => <button key={f.id} type="button" className={p.metodo === f.id ? 'sel' : ''} aria-pressed={p.metodo === f.id} onClick={() => onEditar(i, { metodo: f.id })}>{f.nombre}</button>)}
                {!m.frecuente && <button type="button" className="sel" aria-pressed="true">{m.nombre}</button>}
                <button type="button" className="enlace" onClick={() => setMas(mas === i ? null : i)}>Más métodos</button>
              </div>
              {mas === i && (
                <div className="pos-metodos mas">
                  {METODOS_POS.filter((x) => !x.frecuente).map((x) => <button key={x.id} type="button" className={p.metodo === x.id ? 'sel' : ''} onClick={() => { onEditar(i, { metodo: x.id }); setMas(null) }}>{x.nombre}</button>)}
                </div>
              )}
              <div className="pos-pago-campos">
                <label>Monto a cobrar<span className="pos-soles"><span>S/</span><input type="number" min={0} step="0.01" inputMode="decimal" value={p.monto} onChange={(e) => onEditar(i, { monto: e.target.value })} /></span></label>
                {m.medio === 'efectivo' && <label>Monto recibido<span className="pos-soles"><span>S/</span><input type="number" min={0} step="0.1" inputMode="decimal" placeholder={p.monto || '0'} value={p.recibido} onChange={(e) => onEditar(i, { recibido: e.target.value })} /></span></label>}
                {m.medio !== 'efectivo' && <label>Número de referencia{m.tarjeta && ' *'}<input className="input" maxLength={60} placeholder="0000" value={p.referencia} onChange={(e) => onEditar(i, { referencia: e.target.value })} /></label>}
                {m.tarjeta && <label>Últimos 4 dígitos<input className="input" inputMode="numeric" maxLength={4} placeholder="8888" value={p.ultimos4} onChange={(e) => onEditar(i, { ultimos4: e.target.value.replace(/\D/g, '') })} /></label>}
                <label>Propina<span className="pos-soles"><span>S/</span><input type="number" min={0} step="0.5" inputMode="decimal" placeholder="0" value={p.propina} onChange={(e) => onEditar(i, { propina: e.target.value })} /></span></label>
              </div>
              {vuelto !== null && vuelto >= 0 && <p className="vuelto">Vuelto: <strong>{formatearSoles(vuelto)}</strong></p>}
              {vuelto !== null && vuelto < 0 && <p className="aviso-error" style={{ margin: 0 }}>Lo recibido no alcanza.</p>}
            </fieldset>
          )
        })}
        {pagos.some((p) => metodoPorId(p.metodo).medio === 'efectivo') && <p className="config-nota">El efectivo entra a la caja del spot: debe estar abierta.</p>}
      </div>
      <div className="pos-pagos-pie">
        <div><span>Monto a cobrar</span><strong className="naranja">{formatearSoles(total)}</strong></div>
        <div><span>Monto cobrado</span><strong>{formatearSoles(resumen.cobrado)}</strong></div>
        {resumen.propinas > 0 && <div><span>Propinas</span><strong>{formatearSoles(resumen.propinas)}</strong></div>}
      </div>
    </div>
  )
}
