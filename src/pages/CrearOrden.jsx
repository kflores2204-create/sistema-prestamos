// Crear orden: réplica de la pantalla de IDPOS (pos.idbi.pe › Órdenes › Crear).
//  izquierda: barra (cerrar, buscador, actualizar, Catálogo PRINCIPAL, S/), categorías y tarjetas de producto;
//             en la pestaña Pagos, "Registra pagos".
//  derecha: tipos de orden, spot, detalles, cliente, Pedido / Datos / Pagos, cupón, cortesía, subtotal y
//           el botón dividido "Crear y finalizar S/ X".
// Distribución de IDPOS con los colores y la letra del sistema (claro/oscuro).
// Se guarda en UNA llamada: crear_orden_pos (migración 0016).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  X, Search, RefreshCw, Plus, Minus, Trash2, Users, Gift, Printer, ChevronDown, ChevronUp, ChevronLeft, ChevronRight,
  Heart, Menu, Store, NotebookPen, Ticket, CircleDollarSign, Armchair, Lock, Receipt, CreditCard, Banknote, Smartphone, Bike,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Interruptor, ClientePOS } from '../components/PosComunes'
import { useLocalesReservas } from './Agenda'
import { imprimirPrecuenta } from './OrdenesVenta'
import { ICONO_TIPO } from '../lib/tiposOrden'
import { nuevaClave } from '../lib/ventas'
import { mensajeErrorReservas } from '../lib/reservas'
import { tasasDe, totalesConImpuestos } from '../lib/impuestosVenta'
import { claveLinea, textoOpciones, evaluarEleccion, alternarOpcion, textoReglas, esUnica } from '../lib/gruposOpciones'
import {
  METODOS_POS, metodoPorId, TIPOS_CON_MESA, TIPOS_CON_DELIVERY, pagarPorDefecto, pagoVacio, repartir,
  resumenPagos, validarOrden, armarPayload, puedeFinalizar,
} from '../lib/pos'

const ORDEN_TIPOS = ['delivery_express', 'en_mesa', 'recojo', 'envio', 'backoffice', 'en_habitacion']
const NOMBRE_TIPO = { en_mesa: 'Mesa', recojo: 'Recojo', envio: 'Envío', delivery_express: 'Delivery express', backoffice: 'Backoffice', en_habitacion: 'En habitación' }
const zonaAtiende = (z, t) => !z.tipos_orden?.length || z.tipos_orden.includes(t)
const soles = (n) => `S/ ${(Number(n) || 0).toFixed(2)}`
const ICONO_METODO = { efectivo: Banknote, tarjeta: CreditCard, yape: Smartphone, plin: Smartphone, transferencia: Receipt, otro: CircleDollarSign }
const leerFavoritos = () => { try { return JSON.parse(localStorage.getItem('pos.favoritos') || '[]') } catch { return [] } }

export default function CrearOrden() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { empresaActual, locales, localId, local } = useLocalesReservas()
  const empresaId = empresaActual?.id

  const [zonas, setZonas] = useState([])
  const [mesas, setMesas] = useState([])
  const [ocupadas, setOcupadas] = useState({})
  const [productos, setProductos] = useState(null)
  const [categorias, setCategorias] = useState([])
  const [vendedor, setVendedor] = useState('')
  const [errorCarga, setErrorCarga] = useState('')
  const [cargando, setCargando] = useState(false)

  const [tipo, setTipo] = useState(params.get('tipo') || '')
  const [zona, setZona] = useState(params.get('zona') || '')
  const [mesa, setMesa] = useState(null)
  const [pax, setPax] = useState(1)
  const [nota, setNota] = useState('')
  const [cliente, setCliente] = useState(null)
  const [contacto, setContacto] = useState({ celular: '', correo: '' })
  const [lineas, setLineas] = useState([])
  const [gruposDe, setGruposDe] = useState({})
  const [eligiendo, setEligiendo] = useState(null)
  const [cortesia, setCortesia] = useState(false)
  const [delivery, setDelivery] = useState('')
  const [comprobante, setComprobante] = useState(false)
  const [tipoComprobante, setTipoComprobante] = useState('boleta')
  const [imprimir, setImprimir] = useState(true)
  const [pagar, setPagar] = useState(true)
  const [pagos, setPagos] = useState([pagoVacio()])
  const [clave, setClave] = useState(nuevaClave)
  const [cupon, setCupon] = useState('')

  const [tab, setTab] = useState('pedido')
  const [buscar, setBuscar] = useState('')
  const [cat, setCat] = useState('')
  const [favoritos, setFavoritos] = useState(leerFavoritos)
  const [vistaLista, setVistaLista] = useState(false)
  const [mesaAbierta, setMesaAbierta] = useState(false)
  const [panelMovil, setPanelMovil] = useState(false)
  const [compacto, setCompacto] = useState(false)
  const [masDetalles, setMasDetalles] = useState(false)
  const [menuCrear, setMenuCrear] = useState(false)
  const [aviso, setAviso] = useState('')
  const [guardando, setGuardando] = useState(false)
  const catsRef = useRef(null)
  const scrollRef = useRef(null)

  const cargar = useCallback(async () => {
    if (!localId || !empresaId) return
    setCargando(true)
    const [z, c, o, p, cg, im, pg, gr, gi, gc] = await Promise.all([
      supabase.from('zonas_trabajo').select('id, nombre, orden, tipos_orden, caja_id').eq('local_id', localId).eq('activo', true).order('orden').order('nombre'),
      supabase.from('componentes').select('id, zona_id, nombre, tipo, capacidad, orden').eq('local_id', localId).eq('activo', true).order('orden').order('nombre'),
      supabase.from('ordenes_venta').select('id, componente_id, pax, total').eq('local_id', localId).eq('flujo', 'aceptada').neq('estado', 'anulada').not('componente_id', 'is', null),
      supabase.from('productos').select('id, sku, nombre, precio, categoria_id, imagen_url, afecto_igv, igv_id, impuestos').order('orden').eq('empresa_id', empresaId).eq('activo', true).order('nombre'),
      supabase.from('categorias').select('id, nombre, padre_id, activo, orden').eq('empresa_id', empresaId).eq('activo', true),
      supabase.from('impuestos').select('id, tipo, porcentaje, monto, predeterminado, activo').eq('empresa_id', empresaId),
      supabase.from('producto_grupos').select('producto_id, grupo_id, orden').eq('empresa_id', empresaId).order('orden'),
      supabase.from('grupos_opciones').select('id, tipo, nombre, descripcion, minimo, maximo').eq('empresa_id', empresaId).eq('activo', true).neq('tipo', 'producto'),
      supabase.from('grupo_opcion_items').select('id, grupo_id, producto_id, nombre, precio, maximo, orden, productos(nombre, precio, activo)').eq('empresa_id', empresaId).eq('activo', true).order('orden'),

      supabase.from('grupo_categorias').select('grupo_id, categoria_id').eq('empresa_id', empresaId),
    ])
    setCargando(false)
    const err = z.error || c.error || o.error || p.error
    if (err) { setErrorCarga(mensajeErrorReservas(err, 'cargar el punto de venta')); setProductos([]); return }
    setErrorCarga('')
    setZonas(z.data); setMesas(c.data); setProductos(p.data.map((x) => ({ ...x, tasas: tasasDe(x, im.data || []) }))); setCategorias(cg.data || [])
    setOcupadas(Object.fromEntries(o.data.map((x) => [x.componente_id, x])))
    setGruposDe(armarGruposPorProducto(pg.data || [], gr.data || [], gi.data || [], { porCategoria: gc.data || [], productos: p.data || [], categorias: cg.data || [] }))
  }, [localId, empresaId])
  useEffect(() => { cargar() }, [cargar])
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      const u = data?.user
      setVendedor(u?.user_metadata?.nombre || u?.user_metadata?.full_name || u?.email || '')
    })
  }, [])

  const tipos = useMemo(() => ORDEN_TIPOS.filter((t) => zonas.some((z) => zonaAtiende(z, t))), [zonas])
  useEffect(() => { if (tipos.length && !tipos.includes(tipo)) cambiarTipo(tipos.includes('recojo') ? 'recojo' : tipos[0]) }, [tipos]) // eslint-disable-line react-hooks/exhaustive-deps
  const spots = zonas.filter((z) => zonaAtiende(z, tipo))
  const conMesa = TIPOS_CON_MESA.includes(tipo)
  const conDelivery = TIPOS_CON_DELIVERY.includes(tipo)

  function cambiarTipo(t) {
    setTipo(t)
    const zs = zonas.filter((z) => zonaAtiende(z, t))
    const conMesas = TIPOS_CON_MESA.includes(t) ? zs.filter((z) => mesas.some((m) => m.zona_id === z.id)) : zs
    const candidatos = conMesas.length ? conMesas : zs
    setZona(candidatos.some((z) => z.id === zona) ? zona : candidatos[0]?.id || '')
    setMesa(null)
    setPagar(pagarPorDefecto(t))
    if (!TIPOS_CON_DELIVERY.includes(t)) setDelivery('')
    if (TIPOS_CON_MESA.includes(t)) setMesaAbierta(true)
    if (tab === 'pagos' && !pagarPorDefecto(t)) setTab('pedido')
  }

  const totales = totalesConImpuestos(lineas, { delivery: conDelivery ? delivery : 0, cortesia })
  const resumen = resumenPagos(pagos, totales.total)
  const cobra = pagar && !cortesia && totales.total > 0
  const finalizable = puedeFinalizar({ pagar: cobra, pagos, total: totales.total, cortesia, lineas })

  useEffect(() => {
    setPagos((ps) => (ps.length === 1 && !ps[0].tocado ? [{ ...ps[0], monto: totales.total ? String(totales.total) : '' }] : ps))
  }, [totales.total])

  // Catálogo
  // Pestañas = categorías principales; cada una incluye los productos de sus subcategorías
  const raizDe = useMemo(() => Object.fromEntries(categorias.map((c) => [c.id, c.padre_id || c.id])), [categorias])
  const cats = useMemo(() => categorias.filter((c) => !c.padre_id && (productos || []).some((p) => raizDe[p.categoria_id] === c.id))
    .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0) || a.nombre.localeCompare(b.nombre, 'es')).map((c) => ({ ...c, ruta: c.nombre })), [categorias, productos, raizDe])
  useEffect(() => { if (!cat && cats.length) setCat(favoritos.length ? 'favoritos' : cats[0].id) }, [cats.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const q = buscar.trim().toLowerCase()
  const visibles = (productos || []).filter((p) => {
    if (q) return p.nombre.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)
    if (cat === 'favoritos') return favoritos.includes(p.id)
    return !cat || raizDe[p.categoria_id] === cat
  })
  const cantidadDe = (id) => lineas.filter((l) => l.id === id).reduce((a, l) => a + l.cantidad, 0)
  // Productos con toppings o modificadores abren la elección; la misma combinación se junta en una línea
  const sumarLinea = (p, opciones = [], extra = 0, cantidad = 1) => {
    const linea = claveLinea(p.id, opciones)
    setLineas((ls) => ls.some((l) => l.linea === linea)
      ? ls.map((l) => (l.linea === linea ? { ...l, cantidad: l.cantidad + cantidad } : l))
      : [...ls, { ...p, linea, opciones, precio: Math.round((Number(p.precio) + extra) * 100) / 100, precioBase: Number(p.precio), cantidad, comentario: '' }])
  }
  const agregar = (p) => (gruposDe[p.id]?.length ? setEligiendo(p) : sumarLinea(p))
  const cambiarCantidad = (linea, d) => setLineas((ls) => ls.flatMap((l) => (l.linea !== linea ? [l] : l.cantidad + d <= 0 ? [] : [{ ...l, cantidad: l.cantidad + d }])))
  const ponerComentario = (linea, comentario) => setLineas((ls) => ls.map((l) => (l.linea === linea ? { ...l, comentario } : l)))
  function alternarFavorito(e, id) {
    e.stopPropagation()
    const nuevos = favoritos.includes(id) ? favoritos.filter((x) => x !== id) : [...favoritos, id]
    setFavoritos(nuevos)
    try { localStorage.setItem('pos.favoritos', JSON.stringify(nuevos)) } catch { /* sin almacenamiento */ }
  }

  function cambiarNumeroPagos(n) {
    const nuevo = Math.min(6, Math.max(1, n))
    const montos = repartir(totales.total, nuevo)
    setPagos((ps) => montos.map((m, i) => ({ ...(ps[i] || pagoVacio()), monto: String(m), tocado: nuevo > 1 })))
  }
  const editarPago = (i, cambios) => { setAviso(''); setPagos((ps) => ps.map((p, j) => (j === i ? { ...p, ...cambios, tocado: true } : p))) }

  async function crear(finalizar) {
    setMenuCrear(false)
    const error = validarOrden({ tipo, zona, mesa, lineas, pagar: cobra, pagos, total: totales.total, cortesia })
    if (error) {
      setAviso(error)
      if (error.includes('mesa')) setMesaAbierta(true)
      else if (/pago|referencia|monto|recibido|dígitos/.test(error)) setTab('pagos')
      return
    }
    setAviso(''); setGuardando(true)
    // Celular y correo del cliente (si se escribieron) se guardan en su ficha
    if (cliente && (contacto.celular !== (cliente.celular || '') || contacto.correo !== (cliente.correo || ''))) {
      await supabase.from('clientes').update({ celular: contacto.celular || null, correo: contacto.correo || null }).eq('id', cliente.id)
    }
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

  const desplazarCats = (d) => catsRef.current?.scrollBy({ left: d * 240, behavior: 'smooth' })
  const etiquetaPrincipal = finalizable && (cobra || cortesia) ? `Crear y finalizar ${soles(totales.total)}` : `Crear ${soles(totales.total)}`
  const accionPrincipal = () => crear(finalizable && (cobra || cortesia))

  if (locales && !locales.length) return <div className="ip-vacio"><p>Primero crea un local.</p></div>

  return (
    <div className="idpos ip-crear">
      <button className="ip-menu-lateral" aria-label="Volver a órdenes" title="Volver a órdenes" onClick={() => navigate('/ventas/ordenes')}><ChevronRight size={16} /></button>

      {/* ================= Izquierda ================= */}
      <section className="ip-izq">
        {tab === 'pagos' && cobra ? (
          <RegistraPagos pagos={pagos} total={totales.total} resumen={resumen} onNumero={cambiarNumeroPagos} onEditar={editarPago} />
        ) : <>
          <header className="ip-barra">
            <button className="ip-x" aria-label="Cerrar" onClick={() => navigate('/ventas/ordenes')}><X size={16} /></button>
            <label className="ip-buscador">
              <Search size={16} aria-hidden="true" />
              <input placeholder="Busca por nombre, código sku y etiqueta" value={buscar} onChange={(e) => setBuscar(e.target.value)} aria-label="Buscar producto"
                onKeyDown={(e) => { if (e.key === 'Enter' && visibles[0]) { e.preventDefault(); agregar(visibles[0]); setBuscar('') } }} />
            </label>
            <button className={`ip-refrescar ${cargando ? 'girando' : ''}`} aria-label="Actualizar" title="Actualizar" onClick={cargar}><RefreshCw size={18} /></button>
            <div className="ip-catalogo"><span>Catálogo</span><strong>PRINCIPAL</strong><ChevronDown size={14} /></div>
            <span className="ip-moneda">S/</span>
          </header>

          <div className="ip-cats">
            <button className={`ip-cats-menu ${vistaLista ? 'activo' : ''}`} aria-label={vistaLista ? 'Ver en tarjetas' : 'Ver en lista'} aria-pressed={vistaLista} onClick={() => setVistaLista(!vistaLista)}><Menu size={16} /></button>
            <button className="ip-cats-flecha" aria-label="Categorías anteriores" onClick={() => desplazarCats(-1)}><ChevronLeft size={16} /></button>
            <div className="ip-cats-lista" ref={catsRef} role="tablist" aria-label="Categorías">
              <button role="tab" aria-selected={cat === 'favoritos'} className={cat === 'favoritos' ? 'activo' : ''} onClick={() => setCat('favoritos')}>Favoritos</button>
              {cats.map((c) => <button key={c.id} role="tab" aria-selected={cat === c.id} className={cat === c.id ? 'activo' : ''} onClick={() => setCat(c.id)}>{c.ruta}</button>)}
            </div>
            <button className="ip-cats-flecha" aria-label="Más categorías" onClick={() => desplazarCats(1)}><ChevronRight size={16} /></button>
          </div>

          {errorCarga && <div className="aviso-error" role="alert" style={{ margin: 12 }}>{errorCarga}</div>}
          <div className={`ip-productos ${vistaLista ? 'lista' : ''}`}>
            {productos === null && Array.from({ length: 10 }).map((_, i) => <div key={i} className="ip-prod esqueleto" aria-hidden="true" />)}
            {productos?.length === 0 && !errorCarga && <p className="ip-nota">No hay productos activos. Créalos en Ventas › Productos.</p>}
            {productos?.length > 0 && !visibles.length && <p className="ip-nota">{cat === 'favoritos' && !q ? 'Marca productos con el corazón para verlos aquí.' : 'Nada coincide con la búsqueda.'}</p>}
            {visibles.map((p) => {
              const n = cantidadDe(p.id)
              const fav = favoritos.includes(p.id)
              return (
                <div key={p.id} className="ip-prod" onClick={() => agregar(p)} role="button" tabIndex={0} aria-label={`Agregar ${p.nombre}`}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); agregar(p) } }}>
                  <span className="ip-prod-img">
                    {p.imagen_url ? <img src={p.imagen_url} alt="" loading="lazy" /> : <span className="ip-prod-ini">{p.nombre.slice(0, 2).toUpperCase()}</span>}
                    <button className={`ip-fav ${fav ? 'activo' : ''}`} aria-label={fav ? 'Quitar de favoritos' : 'Agregar a favoritos'} aria-pressed={fav} onClick={(e) => alternarFavorito(e, p.id)}><Heart size={10} /></button>
                    <span className="ip-prod-sku">{p.sku}</span>
                  </span>
                  <span className="ip-prod-info"><span className="ip-prod-nombre">{p.nombre}</span><strong>{soles(p.precio)}</strong></span>
                  <span className="ip-prod-cant">{n}</span>
                  <span className="ip-mas" aria-hidden="true"><Plus size={14} strokeWidth={2.6} /></span>
                </div>
              )
            })}
          </div>
        </>}
        <button className="ip-ver-pedido" onClick={() => setPanelMovil(true)}>Ver pedido {totales.unidades > 0 && <em>{totales.unidades}</em>}<strong>{soles(totales.total)}</strong></button>
      </section>

      {/* ================= Derecha ================= */}
      <aside className={`ip-der ${panelMovil ? 'abierto' : ''}`}>
        <button className="ip-cerrar-panel" onClick={() => setPanelMovil(false)}><ChevronDown size={18} /> Catálogo</button>
        <nav className="ip-tipos" role="radiogroup" aria-label="Tipo de orden">
          {tipos.map((t) => {
            const Icono = ICONO_TIPO[t]
            return <button key={t} role="radio" aria-checked={tipo === t} className={tipo === t ? 'activo' : ''} onClick={() => cambiarTipo(t)}><Icono size={16} /><span>{NOMBRE_TIPO[t]}</span></button>
          })}
        </nav>

        <div className="ip-der-scroll" ref={scrollRef}>
          <div className="ip-cab">
            <div className="ip-fila">
              <label className="ip-spot"><Store size={14} aria-hidden="true" />
                <select value={zona} onChange={(e) => { setZona(e.target.value); setMesa(null) }} aria-label="Spot">
                  {spots.map((z) => <option key={z.id} value={z.id}>{z.nombre.toUpperCase()}</option>)}
                </select>
                <ChevronDown size={14} aria-hidden="true" />
              </label>
              <span className="ip-fila-iconos">
                <NotebookPen size={14} aria-hidden="true" />
                <button aria-label={compacto ? 'Mostrar datos' : 'Ocultar datos'} onClick={() => setCompacto(!compacto)}>{compacto ? <ChevronDown size={14} /> : <ChevronUp size={14} />}</button>
              </span>
            </div>
            {conMesa && (
              <div className="ip-fila">
                <button className={`ip-mesa ${mesa ? 'elegida' : ''}`} onClick={() => setMesaAbierta(true)}><Armchair size={14} /> {mesa ? mesa.nombre : 'Asignar mesa'}</button>
                <div className="ip-stepper" aria-label="Cantidad de personas">
                  <Users size={14} aria-hidden="true" />
                  <button className="menos" aria-label="Una persona menos" onClick={() => setPax(Math.max(1, pax - 1))}><Minus size={12} /></button>
                  <strong>{pax}</strong>
                  <button className="mas" aria-label="Una persona más" onClick={() => setPax(Math.min(99, pax + 1))}><Plus size={12} /></button>
                </div>
              </div>
            )}
            {!compacto && <>
              <input className="ip-input" placeholder={conDelivery ? 'Escribe la dirección y detalles adicionales' : 'Escribe detalles adicionales'} maxLength={300} value={nota} onChange={(e) => setNota(e.target.value)} aria-label="Detalles adicionales" />
              <ClientePOS empresaId={empresaId} cliente={cliente} contacto={contacto} setContacto={setContacto}
                onCambio={(c) => { setCliente(c); setContacto({ celular: c?.celular || '', correo: c?.correo || '' }) }} />
            </>}
            <div className="ip-segmento" role="tablist">
              <button role="tab" aria-selected={tab === 'pedido'} className={tab === 'pedido' ? 'activo' : ''} onClick={() => setTab('pedido')}>Pedido</button>
              <button role="tab" aria-selected={tab === 'datos'} className={tab === 'datos' ? 'activo' : ''} onClick={() => setTab('datos')}>Datos</button>
              {cobra && <button role="tab" aria-selected={tab === 'pagos'} className={tab === 'pagos' ? 'activo' : ''} onClick={() => { setTab('pagos'); setPanelMovil(false) }}>Pagos</button>}
            </div>
          </div>

          {tab === 'pedido' && <>
            {!lineas.length ? (
              <div className="ip-vacio-carrito"><CarritoVacio /><p>Aún no hay productos agregados a la orden.</p></div>
            ) : (
              <div className="ip-pedido">
                <div className="ip-pedido-cab">
                  <span>Total <em><Lock size={10} /> {totales.unidades}</em></span>
                  <button className="ip-vaciar" onClick={() => setLineas([])}><Trash2 size={13} /> Vaciar canasta</button>
                </div>
                {lineas.map((l) => <LineaPedido key={l.linea} l={l} onCantidad={cambiarCantidad} onComentario={ponerComentario} />)}
              </div>
            )}
            <div className="ip-cupon">
              <span className="ip-input-icono"><Ticket size={15} aria-hidden="true" /><input placeholder="Ingresa un cupón" value={cupon} onChange={(e) => setCupon(e.target.value)} aria-label="Cupón" /></span>
              <button disabled={!cupon.trim()} onClick={() => setAviso('Los cupones se activarán en la siguiente etapa.')}>Aplicar</button>
            </div>
            <Interruptor icono={<Gift size={15} />} etiqueta="Marcar como cortesia" valor={cortesia} onCambio={(v) => { setCortesia(v); if (v && tab === 'pagos') setTab('pedido') }} />
          </>}

          {(tab === 'datos' || tab === 'pagos') && <>
            <Interruptor icono={<CircleDollarSign size={15} />} etiqueta="Pagar" valor={pagar && !cortesia} onCambio={setPagar} disabled={cortesia} />
            {tab === 'datos' && (
              <div className="ip-datos">
                <p className="ip-subtitulo">Datos adicionales</p>
                <div className="ip-vendedor"><span>Vendedor / Mesero</span><span className="ip-avatar" title={vendedor}>{(vendedor || '?').slice(0, 1).toUpperCase()}</span><span className="ip-vendedor-nombre">{vendedor}</span></div>
                {conDelivery && (
                  <label className="ip-cargo"><Bike size={15} /> <span>Precio del delivery</span>
                    <span className="ip-soles"><span>S/</span><input type="number" min={0} step="0.5" inputMode="decimal" value={delivery} onChange={(e) => setDelivery(e.target.value)} placeholder="0.00" /></span>
                  </label>
                )}
                <Interruptor icono={<Receipt size={15} />} etiqueta="Emitir comprobante" valor={comprobante} onCambio={setComprobante} />
                {comprobante && (
                  <div className="ip-radios" role="radiogroup" aria-label="Tipo de comprobante">
                    {[['boleta', 'Boleta'], ['factura', 'Factura']].map(([v, n]) => (
                      <button key={v} role="radio" aria-checked={tipoComprobante === v} className={tipoComprobante === v ? 'activo' : ''} onClick={() => setTipoComprobante(v)}><span className="ip-radio" />{n}</button>
                    ))}
                  </div>
                )}
                <div className="ip-fila">
                  <button className="ip-enlace" onClick={() => setMasDetalles(!masDetalles)}>Más detalles {masDetalles ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</button>
                  <label className="ip-check"><Printer size={14} /> Imprimir <input type="checkbox" checked={imprimir} onChange={(e) => setImprimir(e.target.checked)} /></label>
                </div>
                {masDetalles && (
                  <div className="ip-mas-detalles">
                    {tipoComprobante === 'factura' && comprobante && !(cliente?.dni?.length === 11) && <p>Para factura elige un cliente con RUC.</p>}
                    <p>La emisión electrónica a SUNAT se activa con el facturador; por ahora queda registrada en la orden.</p>
                  </div>
                )}
              </div>
            )}
          </>}

          <div className="ip-subtotal">
            {!cortesia && (totales.recargo > 0 || totales.icbper > 0 || totales.delivery > 0) && <p><span>Productos</span><span>{soles(totales.subtotal)}</span></p>}
            {totales.recargo > 0 && !cortesia && <p><span>Recargo al consumo</span><span>{soles(totales.recargo)}</span></p>}
            {totales.icbper > 0 && !cortesia && <p><span>ICBPER (bolsas)</span><span>{soles(totales.icbper)}</span></p>}
            {totales.delivery > 0 && !cortesia && <p><span>Delivery</span><span>{soles(totales.delivery)}</span></p>}
            {cortesia && lineas.length > 0 && <p><span>Cortesía</span><span>-{soles(totales.subtotal)}</span></p>}
            {(lineas.length > 0 || tab !== 'pedido') && <p className="fuerte"><span>Subtotal</span><span>S/{totales.total.toFixed(2)}</span></p>}
          </div>
        </div>

        <button className="ip-bajar" aria-label="Ir al final" onClick={() => scrollRef.current?.scrollTo({ top: 99999, behavior: 'smooth' })}><ChevronDown size={14} /></button>
        <footer className="ip-pie">
          {aviso && <div className="ip-aviso" role="alert">{aviso}</div>}
          <div className="ip-split">
            <button className="ip-split-principal" disabled={guardando || !lineas.length} onClick={accionPrincipal}>{guardando ? 'Creando…' : etiquetaPrincipal}</button>
            <button className="ip-split-flecha" disabled={guardando || !lineas.length} aria-label="Más opciones" aria-expanded={menuCrear} onClick={() => setMenuCrear(!menuCrear)}><ChevronDown size={18} /></button>
            {menuCrear && (
              <ul className="ip-split-menu" role="menu">
                <li><button role="menuitem" onClick={() => crear(false)}>Crear sin finalizar</button></li>
                <li><button role="menuitem" disabled={!finalizable} onClick={() => crear(true)}>Crear y finalizar</button></li>
              </ul>
            )}
          </div>
        </footer>
      </aside>

      {eligiendo && <OpcionesModal producto={eligiendo} grupos={gruposDe[eligiendo.id] || []} onClose={() => setEligiendo(null)}
        onAgregar={(ops, extra, n) => { sumarLinea(eligiendo, ops, extra, n); setEligiendo(null) }} />}
      {mesaAbierta && conMesa && (
        <MesaModal zonas={spots} mesas={mesas} ocupadas={ocupadas} zona={zona} mesa={mesa} pax={pax}
          onClose={() => setMesaAbierta(false)}
          onElegir={(m, p) => { setMesa(m); setZona(m.zona_id); setPax(p); setMesaAbierta(false) }} />
      )}
    </div>
  )
}

function CarritoVacio() {
  return (
    <svg width="44" height="44" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <path d="M6 8h5l5 22h20l4-14H14" stroke="#9a9ab0" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="18" y="12" width="7" height="8" rx="1" fill="#c9c9d8" /><rect x="27" y="10" width="6" height="10" rx="1" fill="#dcdce8" />
      <circle cx="19" cy="37" r="3" stroke="#9a9ab0" strokeWidth="2.4" /><circle cx="33" cy="37" r="3" stroke="#9a9ab0" strokeWidth="2.4" />
    </svg>
  )
}

function LineaPedido({ l, onCantidad, onComentario }) {
  const [abierto, setAbierto] = useState(false)
  return (
    <div className="ip-linea">
      <div className="ip-linea-top">
        <span className="ip-linea-img">{l.imagen_url ? <img src={l.imagen_url} alt="" /> : l.nombre.slice(0, 2).toUpperCase()}</span>
        <span className="ip-linea-info"><strong>{l.nombre}</strong>{l.opciones?.length > 0 && <small className="ip-linea-opciones">{textoOpciones(l.opciones)}</small>}<span>{soles(l.precio * l.cantidad)}</span></span>
        <button className="ip-linea-chevron" aria-label={abierto ? 'Ocultar detalle' : 'Ver detalle'} onClick={() => setAbierto(!abierto)}>{abierto ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</button>
      </div>
      {abierto && <p className="ip-linea-detalle">{l.sku} · {soles(l.precio)} c/u{l.opciones?.length > 0 && ` (producto ${soles(l.precioBase)} + opciones ${soles(l.precio - l.precioBase)})`}</p>}
      <input className="ip-linea-comentario" placeholder="Agrega algún comentario" maxLength={200} value={l.comentario} onChange={(e) => onComentario(l.linea, e.target.value)} aria-label={`Comentario para ${l.nombre}`} />
      <div className="ip-linea-acciones">
        <button className="ip-circulo borrar" aria-label={l.cantidad === 1 ? `Quitar ${l.nombre}` : `Uno menos de ${l.nombre}`} onClick={() => onCantidad(l.linea, -1)}>{l.cantidad === 1 ? <Trash2 size={13} /> : <Minus size={13} />}</button>
        <span>{l.cantidad} U</span>
        <button className="ip-circulo sumar" aria-label={`Uno más de ${l.nombre}`} onClick={() => onCantidad(l.linea, 1)}><Plus size={13} /></button>
      </div>
    </div>
  )
}

/** { producto_id: [grupo con opciones { id, nombre, precio }] } para Crear orden. */
export function armarGruposPorProducto(asignaciones, grupos, items, { porCategoria = [], productos = [], categorias = [] } = {}) {
  const porGrupo = Object.fromEntries(grupos.map((g) => [g.id, {
    ...g, opciones: items.filter((o) => o.grupo_id === g.id && (!o.producto_id || o.productos?.activo !== false))
      .map((o) => ({ id: o.id, nombre: o.nombre || o.productos?.nombre || 'Opción', precio: Number(o.precio ?? o.productos?.precio ?? 0), maximo: Number(o.maximo) || 1 })),
  }]))
  const out = {}
  const poner = (pid, gid) => { const g = porGrupo[gid]; if (g?.opciones.length && !(out[pid] ||= []).includes(g)) out[pid].push(g) }
  for (const a of asignaciones) poner(a.producto_id, a.grupo_id)
  if (porCategoria.length) {
    const padre = Object.fromEntries(categorias.map((c) => [c.id, c.padre_id]))
    for (const p of productos) {
      if (!p.categoria_id) continue
      for (const x of porCategoria) if (x.categoria_id === p.categoria_id || x.categoria_id === padre[p.categoria_id]) poner(p.id, x.grupo_id)
    }
  }
  // Toppings primero, luego modificadores
  for (const pid of Object.keys(out)) out[pid].sort((a, b) => (a.tipo === b.tipo ? 0 : a.tipo === 'topping' ? -1 : 1))
  return out
}

// Elección de toppings y modificadores al agregar un producto
function OpcionesModal({ producto, grupos, onClose, onAgregar }) {
  const [e, setE] = useState({})
  const [cant, setCant] = useState(1)
  const [intento, setIntento] = useState(false)
  const r = evaluarEleccion(grupos, e)
  const unitario = Number(producto.precio) + r.extra
  const faltan = Object.keys(r.errores).length > 0
  return (
    <div className="ip-modal-fondo" onClick={onClose}>
      <div className="idpos ip-modal ip-modal-opciones" role="dialog" aria-modal="true" aria-label={producto.nombre} onClick={(ev) => ev.stopPropagation()}>
        <header><h3>{producto.nombre}</h3><button className="ip-x" aria-label="Cerrar" onClick={onClose}><X size={16} /></button></header>
        <div className="ip-opciones-cuerpo">
          {grupos.map((g) => {
            const unica = esUnica(g)
            return (
              <section key={g.id} className={`ip-grupo ${intento && r.errores[g.id] ? 'con-error' : ''}`} aria-label={g.nombre}>
                <div className="ip-grupo-cab"><strong>{g.nombre}</strong><span className={g.minimo > 0 ? 'ip-obligatorio' : 'ip-opcional'}>{textoReglas(g)}</span></div>
                {g.descripcion && <small className="ip-grupo-desc">{g.descripcion}</small>}
                {intento && r.errores[g.id] && <small className="ip-grupo-error" role="alert">{r.errores[g.id]}</small>}
                {g.opciones.map((o) => {
                  const n = e[o.id] || 0
                  return (
                    <div key={o.id} className={`ip-opcion ${n ? 'elegida' : ''}`}>
                      <button className="ip-opcion-principal" role={unica ? 'radio' : 'checkbox'} aria-checked={n > 0} onClick={() => setE(alternarOpcion(g, e, o.id))}>
                        <span className={unica ? 'ip-radio' : 'ip-check-caja'} />
                        <span className="ip-opcion-nombre">{o.nombre}</span>
                        <span className="ip-opcion-precio">{o.precio > 0 ? `+ ${soles(o.precio)}` : ''}</span>
                      </button>
                      {o.maximo > 1 && n > 0 && (
                        <span className="ip-stepper ip-opcion-cant">
                          <button className="menos" aria-label={`Uno menos de ${o.nombre}`} onClick={() => setE(alternarOpcion(g, e, o.id, -1))}><Minus size={12} /></button>
                          <strong>{n}</strong>
                          <button className="mas" aria-label={`Uno más de ${o.nombre}`} onClick={() => setE(alternarOpcion(g, e, o.id))}><Plus size={12} /></button>
                        </span>
                      )}
                    </div>
                  )
                })}
              </section>
            )
          })}
        </div>
        <footer>
          <div className="ip-stepper"><span>Cantidad</span>
            <button className="menos" aria-label="Uno menos" onClick={() => setCant(Math.max(1, cant - 1))}><Minus size={12} /></button>
            <strong>{cant}</strong>
            <button className="mas" aria-label="Uno más" onClick={() => setCant(Math.min(99, cant + 1))}><Plus size={12} /></button>
          </div>
          <button className="ip-boton" onClick={() => { if (faltan) return setIntento(true); onAgregar(r.opciones, r.extra, cant) }}>
            Agregar {soles(unitario * cant)}</button>
        </footer>
      </div>
    </div>
  )
}

// "Asigna la mesa de tu cliente"
function MesaModal({ zonas, mesas, ocupadas, zona, mesa, pax, onClose, onElegir }) {
  const [z, setZ] = useState(() => mesa?.zona_id || (mesas.some((m) => m.zona_id === zona) ? zona : zonas.find((s) => mesas.some((m) => m.zona_id === s.id))?.id || zona || zonas[0]?.id))
  const [sel, setSel] = useState(mesa)
  const [p, setP] = useState(pax)
  const delSpot = mesas.filter((m) => m.zona_id === z)
  return (
    <div className="ip-modal-fondo" onClick={onClose}>
      <div className="idpos ip-modal ip-modal-mesas" role="dialog" aria-modal="true" aria-label="Asigna la mesa de tu cliente" onClick={(e) => e.stopPropagation()}>
        <header><h3>Asigna la mesa de tu cliente</h3><button className="ip-x" aria-label="Cerrar" onClick={onClose}><X size={16} /></button></header>
        <nav className="ip-tabs-linea" role="tablist">
          {zonas.map((s) => <button key={s.id} role="tab" aria-selected={z === s.id} className={z === s.id ? 'activo' : ''} onClick={() => setZ(s.id)}>{s.nombre}</button>)}
        </nav>
        {!delSpot.length ? <p className="ip-nota">Este spot no tiene mesas registradas.</p> : (
          <div className="ip-mesas">
            {delSpot.map((m) => {
              const oc = ocupadas[m.id]
              return (
                <button key={m.id} disabled={!!oc} className={`ip-mesa-card ${oc ? 'ocupada' : 'libre'} ${sel?.id === m.id ? 'elegida' : ''}`} aria-pressed={sel?.id === m.id}
                  onClick={() => setSel(m)} aria-label={`${m.nombre}, ${oc ? 'ocupada' : 'libre'}, ${oc ? oc.pax : m.capacidad} personas`}>
                  <strong>{m.nombre}</strong>
                  <span><Users size={12} aria-hidden="true" /> {oc ? oc.pax : 0}/{m.capacidad}</span>
                  <small>{oc ? 'Ocupada' : 'Libre'}</small>
                </button>
              )
            })}
          </div>
        )}
        <footer>
          <div className="ip-stepper"><span>Personas</span>
            <button className="menos" aria-label="Una persona menos" onClick={() => setP(Math.max(1, p - 1))}><Minus size={12} /></button>
            <strong>{p}</strong>
            <button className="mas" aria-label="Una persona más" onClick={() => setP(Math.min(99, p + 1))}><Plus size={12} /></button>
          </div>
          <button className="ip-boton" disabled={!sel} onClick={() => onElegir(sel, p)}>Asignar mesa</button>
        </footer>
      </div>
    </div>
  )
}

// "Registra pagos"
function RegistraPagos({ pagos, total, resumen, onNumero, onEditar }) {
  const [mas, setMas] = useState(null)
  const [extra, setExtra] = useState({})
  const visibles = (p) => ['tarjeta_izipay', 'efectivo', ...(['tarjeta_izipay', 'efectivo'].includes(p.metodo) ? [] : [p.metodo])].map(metodoPorId)
  return (
    <div className="ip-pagos">
      <header className="ip-pagos-cab">
        <h3>Registra pagos</h3>
        <div className="ip-stepper"><span>¿Cuántos pagos?</span>
          <button className="menos" aria-label="Un pago menos" onClick={() => onNumero(pagos.length - 1)}><Minus size={12} /></button>
          <strong>{pagos.length}</strong>
          <button className="mas" aria-label="Un pago más" onClick={() => onNumero(pagos.length + 1)}><Plus size={12} /></button>
        </div>
      </header>
      <div className="ip-pagos-lista">
        {pagos.map((p, i) => {
          const m = metodoPorId(p.metodo)
          const vuelto = m.medio === 'efectivo' && p.recibido !== '' ? Number(p.recibido) - Number(p.monto || 0) : null
          return (
            <section key={i} className="ip-pago">
              <div className="ip-pago-cab"><span className="ip-chip">Pago {i + 1}</span><button className="ip-enlace" onClick={() => setMas(mas === i ? null : i)}>Más métodos</button></div>
              <div className="ip-metodos">
                {visibles(p).map((x) => {
                  const Icono = ICONO_METODO[x.medio] || CircleDollarSign
                  return <button key={x.id} className={p.metodo === x.id ? 'activo' : ''} aria-pressed={p.metodo === x.id} onClick={() => onEditar(i, { metodo: x.id })}><Icono size={15} className={`ico-${x.medio}`} /> {x.nombre}</button>
                })}
              </div>
              {mas === i && (
                <div className="ip-metodos-mas">
                  {METODOS_POS.map((x) => <button key={x.id} className={p.metodo === x.id ? 'activo' : ''} onClick={() => { onEditar(i, { metodo: x.id }); setMas(null) }}>{x.nombre}</button>)}
                </div>
              )}
              <div className="ip-pago-campos">
                <label><span>Monto a cobrar</span><span className="ip-soles"><span>S/</span><input type="number" min={0} step="0.01" inputMode="decimal" value={p.monto} onChange={(e) => onEditar(i, { monto: e.target.value })} /></span></label>
                <label><span>Monto recibido</span><span className={`ip-soles ${m.medio !== 'efectivo' ? 'inactivo' : ''}`}><span>S/</span>
                  <input type="number" min={0} step="0.1" inputMode="decimal" disabled={m.medio !== 'efectivo'} placeholder={p.monto || '0'} value={m.medio === 'efectivo' ? p.recibido : ''} onChange={(e) => onEditar(i, { recibido: e.target.value })} /></span></label>
                {m.medio !== 'efectivo' && <label><span>Número de referencia {m.tarjeta && '(*)'}</span><input className="ip-input" maxLength={60} placeholder="0000" value={p.referencia} onChange={(e) => onEditar(i, { referencia: e.target.value })} /></label>}
                {m.tarjeta && <label><span>Últimos 4 digitos</span><input className="ip-input" inputMode="numeric" maxLength={4} placeholder="8888" value={p.ultimos4} onChange={(e) => onEditar(i, { ultimos4: e.target.value.replace(/\D/g, '') })} /></label>}
                <label><span>Propina</span><span className="ip-soles"><span>S/</span><input type="number" min={0} step="0.5" inputMode="decimal" placeholder="0" value={p.propina} onChange={(e) => onEditar(i, { propina: e.target.value })} /></span></label>
              </div>
              {vuelto !== null && vuelto > 0 && <p className="ip-vuelto">Vuelto: <strong>{soles(vuelto)}</strong></p>}
              {vuelto !== null && vuelto < 0 && <p className="ip-aviso">Lo recibido no alcanza.</p>}
              <button className="ip-enlace gris" onClick={() => setExtra({ ...extra, [i]: !extra[i] })}>Datos extra {extra[i] ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</button>
              {extra[i] && m.medio === 'efectivo' && (
                <div className="ip-pago-campos"><label><span>Referencia (opcional)</span><input className="ip-input" maxLength={60} value={p.referencia} onChange={(e) => onEditar(i, { referencia: e.target.value })} /></label></div>
              )}
              {extra[i] && m.medio !== 'efectivo' && <p className="ip-nota">Sin datos extra para este método.</p>}
            </section>
          )
        })}
      </div>
      <footer className="ip-pagos-pie">
        <div><span>Monto a cobrar</span><strong className="naranja">{soles(total)}</strong></div>
        <div><span>Monto cobrado</span><strong>{soles(resumen.cobrado)}</strong></div>
      </footer>
    </div>
  )
}
