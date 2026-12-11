// Ordenes abiertas del local (operacion diaria), como en IDPOS: tarjetas por zona de trabajo,
// filtro por tipo de orden, busqueda por cliente/mesa/instruccion y por vendedor. Abrir orden por zona.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { RefreshCw, Plus, Printer, Users, UtensilsCrossed, PersonStanding, Bike, Zap, Briefcase, BedDouble, Search, LayoutGrid } from 'lucide-react'
import { supabase } from '../lib/supabase'
import Modal from '../components/Modal'
import SelectorProductos from '../components/SelectorProductos'
import { useLocalesReservas, SelectorLocal } from './Agenda'
import { DetalleOrden, imprimirPrecuenta } from './OrdenesVenta'
import { haceTiempo, minutosAbierta, tituloOrden, filtrarOrdenes, totalCarrito, totalPagado, nuevaClave } from '../lib/ventas'
import { formatearSoles, mensajeErrorReservas } from '../lib/reservas'
import { TIPOS_ORDEN } from '../lib/estructuraLocal'

export const ICONO_TIPO = {
  en_mesa: UtensilsCrossed, recojo: PersonStanding, envio: Bike, delivery_express: Zap, backoffice: Briefcase, en_habitacion: BedDouble,
}
// Orden en que se muestran los tipos (como en IDPOS)
const ORDEN_TIPOS = ['envio', 'en_mesa', 'recojo', 'delivery_express', 'backoffice', 'en_habitacion']
const nombreCorto = { en_mesa: 'Mesa', recojo: 'Recojo', envio: 'Envío', delivery_express: 'Delivery Express', backoffice: 'Backoffice', en_habitacion: 'En habitación' }

export default function Ordenes() {
  const { empresaActual, locales, localId, setLocalId, local } = useLocalesReservas()
  const [zonas, setZonas] = useState([])
  const [ordenes, setOrdenes] = useState(null)
  const [error, setError] = useState('')
  const [tipo, setTipo] = useState('')
  const [zona, setZona] = useState('')
  const [texto, setTexto] = useState('')
  const [vendedor, setVendedor] = useState('')
  const [abierta, setAbierta] = useState(null)
  const [nueva, setNueva] = useState(false)
  const [, setTick] = useState(0)

  const cargar = useCallback(async () => {
    if (!localId) return
    const [z, o] = await Promise.all([
      supabase.from('zonas_trabajo').select('id, nombre, orden, tipos_orden, canales_venta, caja_id, activo').eq('local_id', localId).eq('activo', true).order('orden').order('nombre'),
      supabase.from('ordenes_venta').select('id, numero, mesa, pax, nota, cliente_nombre, tipo_orden, zona_id, total, estado, creado_en, vendedor_nombre, origen, pagos_orden(monto)')
        .eq('local_id', localId).eq('estado', 'abierta').order('creado_en', { ascending: false }).limit(300),
    ])
    if (z.error || o.error) { setError(mensajeErrorReservas(z.error || o.error, 'cargar las órdenes')); setOrdenes([]); return }
    setError('')
    setZonas(z.data)
    setOrdenes(o.data)
  }, [localId])

  useEffect(() => { setOrdenes(null); cargar() }, [cargar])
  // Se actualiza sola cada 20 s y refresca los "hace X minutos"
  useEffect(() => {
    const t = setInterval(() => { cargar(); setTick((n) => n + 1) }, 20000)
    return () => clearInterval(t)
  }, [cargar])

  const tiposDisponibles = useMemo(() => {
    const set = new Set(zonas.flatMap((z) => (z.tipos_orden?.length ? z.tipos_orden : TIPOS_ORDEN.map((t) => t.id))))
    return ORDEN_TIPOS.filter((t) => set.has(t))
  }, [zonas])
  const zonasDelTipo = zonas.filter((z) => !tipo || !z.tipos_orden?.length || z.tipos_orden.includes(tipo))
  useEffect(() => { if (zona && !zonasDelTipo.some((z) => z.id === zona)) setZona('') }, [tipo]) // eslint-disable-line react-hooks/exhaustive-deps
  const vendedores = [...new Set((ordenes || []).map((o) => o.vendedor_nombre).filter(Boolean))].sort()
  const lista = filtrarOrdenes(ordenes, { texto, vendedor, zona, tipo })
  const nombreZona = (id) => zonas.find((z) => z.id === id)?.nombre || '—'
  const totalAbierto = lista.reduce((a, o) => a + Number(o.total), 0)

  if (locales && !locales.length) return <div><h2>Órdenes</h2><p className="pagina-sub">Primero crea un local.</p></div>

  return (
    <div className="ordenes">
      <div className="pagina-cabecera">
        <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          Órdenes
          <button className="icono-boton" aria-label="Actualizar" title="Actualizar" onClick={cargar}><RefreshCw size={18} /></button>
        </h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <SelectorLocal locales={locales} localId={localId} setLocalId={setLocalId} />
          <button className="btn" onClick={() => setNueva(true)} disabled={!zonas.length}><Plus size={16} strokeWidth={2.4} /> Nueva orden</button>
        </div>
      </div>
      {local?.modo === 'demo' && <p className="config-nota" style={{ marginTop: 0 }}>Local en modo demo: las órdenes son de prueba.</p>}
      {error && <div className="aviso-error" role="alert">{error}</div>}

      {zonas.length === 0 && ordenes !== null ? (
        <div className="agenda-vacia">
          <LayoutGrid size={28} />
          <p>Este local aún no tiene zonas de trabajo.</p>
          <p className="pagina-sub">Las órdenes se atienden por zona (Salón, Terraza, Barra, Delivery…). Créalas en Configuración › Locales › Estructura, con sus tipos de orden.</p>
        </div>
      ) : <>
        {tiposDisponibles.length > 1 && (
          <div className="tipos-orden" role="radiogroup" aria-label="Tipo de orden">
            <button role="radio" aria-checked={!tipo} className={!tipo ? 'sel' : ''} onClick={() => setTipo('')}>Todos</button>
            {tiposDisponibles.map((t) => {
              const Icono = ICONO_TIPO[t]
              const n = (ordenes || []).filter((o) => o.tipo_orden === t).length
              return (
                <button key={t} role="radio" aria-checked={tipo === t} className={tipo === t ? 'sel' : ''} onClick={() => setTipo(t)} title={nombreCorto[t]}>
                  <Icono size={18} /> <span>{nombreCorto[t]}</span>{n > 0 && <em>{n}</em>}
                </button>
              )
            })}
          </div>
        )}

        <div className="zonas-tabs" role="tablist" aria-label="Zonas de trabajo">
          <button role="tab" aria-selected={!zona} className={!zona ? 'activo' : ''} onClick={() => setZona('')}>Todos</button>
          {zonasDelTipo.map((z) => (
            <button key={z.id} role="tab" aria-selected={zona === z.id} className={zona === z.id ? 'activo' : ''} onClick={() => setZona(z.id)}>{z.nombre}</button>
          ))}
        </div>

        <div className="filtros-fila" style={{ alignItems: 'flex-end' }}>
          <div className="search-box" style={{ flex: 2, minWidth: 220, maxWidth: 'none', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Search size={16} aria-hidden="true" />
            <input className="input" placeholder="Buscar por cliente, número de mesa o instrucción de la orden" value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Buscar orden" />
          </div>
          <label className="filtro-fecha" style={{ flex: 1, minWidth: 160 }}>Vendedor
            <select className="input" style={{ width: '100%' }} value={vendedor} onChange={(e) => setVendedor(e.target.value)}>
              <option value="">Todos</option>
              {vendedores.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </label>
        </div>

        {ordenes !== null && <p className="pagina-sub" style={{ marginTop: 0 }}>{lista.length} {lista.length === 1 ? 'orden abierta' : 'órdenes abiertas'} · {formatearSoles(totalAbierto)}</p>}

        <div className="ordenes-grid">
          {ordenes === null && Array.from({ length: 6 }).map((_, i) => <div key={i} className="orden-card esqueleto" aria-hidden="true" />)}
          {ordenes?.length > 0 && !lista.length && <p className="pagina-sub">No hay órdenes con estos filtros.</p>}
          {ordenes?.length === 0 && <div className="agenda-vacia" style={{ gridColumn: '1 / -1' }}><p>No hay órdenes abiertas.</p><p className="pagina-sub">Toca "Nueva orden" para abrir una mesa, un recojo o un envío.</p></div>}
          {lista.map((o) => {
            const Icono = ICONO_TIPO[o.tipo_orden] || Briefcase
            const pagado = totalPagado(o.pagos_orden)
            const demora = minutosAbierta(o.creado_en)
            return (
              <article key={o.id} className={`orden-card ${demora >= 60 ? 'demorada' : ''}`}>
                <button className="orden-card-cuerpo" onClick={() => setAbierta(o.id)} aria-label={`Abrir ${tituloOrden(o)}`}>
                  <span className="orden-estado"><Icono size={14} aria-hidden="true" /> {pagado > 0 ? 'Pago parcial' : 'Abierta'} · {nombreCorto[o.tipo_orden]}</span>
                  <strong className="orden-titulo">{tituloOrden(o)}</strong>
                  <span className="orden-zona">{nombreZona(o.zona_id)}</span>
                  <span className="orden-tiempo">{haceTiempo(o.creado_en)}</span>
                  {o.nota && <span className="orden-nota">{o.nota}</span>}
                  {o.vendedor_nombre && <span className="orden-vendedor">{o.vendedor_nombre}</span>}
                </button>
                <button className="orden-imprimir" aria-label={`Imprimir precuenta de ${tituloOrden(o)}`} title="Imprimir precuenta"
                  onClick={() => imprimirPrecuenta(o.id, local?.nombre)}><Printer size={16} /></button>
                <footer>
                  <span><Users size={15} aria-hidden="true" /> {o.pax}</span>
                  <strong>{formatearSoles(o.total)}</strong>
                </footer>
              </article>
            )
          })}
        </div>
      </>}

      {abierta && <DetalleOrden id={abierta} empresaId={empresaActual.id} nombreLocal={local?.nombre} onClose={() => setAbierta(null)} onCambio={cargar} />}
      {nueva && (
        <NuevaOrden empresaId={empresaActual.id} localId={localId} zonas={zonas} tipoInicial={tipo} zonaInicial={zona}
          onClose={() => setNueva(false)} onCreada={(id) => { setNueva(false); cargar(); setAbierta(id) }} />
      )}
    </div>
  )
}

function NuevaOrden({ empresaId, localId, zonas, tipoInicial, zonaInicial, onClose, onCreada }) {
  const tipos = ORDEN_TIPOS.filter((t) => zonas.some((z) => !z.tipos_orden?.length || z.tipos_orden.includes(t)))
  const [f, setF] = useState(() => {
    const t = tipoInicial && tipos.includes(tipoInicial) ? tipoInicial : tipos[0]
    const zs = zonas.filter((z) => !z.tipos_orden?.length || z.tipos_orden.includes(t))
    return { tipo: t, zona: zs.some((z) => z.id === zonaInicial) ? zonaInicial : zs[0]?.id || '', mesa: '', pax: 1, cliente: '', documento: '', nota: '' }
  })
  const [lineas, setLineas] = useState([])
  const [clave] = useState(nuevaClave)
  const [aviso, setAviso] = useState('')
  const [guardando, setGuardando] = useState(false)
  const zonasTipo = zonas.filter((z) => !z.tipos_orden?.length || z.tipos_orden.includes(f.tipo))
  const conMesa = f.tipo === 'en_mesa' || f.tipo === 'en_habitacion'
  const conEntrega = f.tipo === 'envio' || f.tipo === 'delivery_express'

  function elegirTipo(t) {
    const zs = zonas.filter((z) => !z.tipos_orden?.length || z.tipos_orden.includes(t))
    setF({ ...f, tipo: t, zona: zs.some((z) => z.id === f.zona) ? f.zona : zs[0]?.id || '' })
  }

  async function abrir() {
    if (!f.zona) return setAviso('Elige la zona de trabajo.')
    if (conMesa && !f.mesa.trim()) return setAviso(f.tipo === 'en_habitacion' ? 'Escribe el número de habitación.' : 'Escribe la mesa.')
    if (conEntrega && !f.nota.trim()) return setAviso('Escribe la dirección de entrega.')
    if (!conMesa && !f.cliente.trim()) return setAviso('Escribe el nombre del cliente.')
    setAviso(''); setGuardando(true)
    const { data, error } = await supabase.rpc('abrir_orden', {
      p_local: localId, p_zona: f.zona, p_tipo_orden: f.tipo, p_mesa: f.mesa || null, p_pax: Number(f.pax) || 1, p_nota: f.nota || null,
      p_items: lineas.map((l) => ({ producto_id: l.id, cantidad: l.cantidad })), p_clave: clave,
      p_cliente: { nombre: f.cliente.trim(), documento: f.documento.trim() },
    })
    setGuardando(false)
    if (error) setAviso(mensajeErrorReservas(error, 'abrir la orden'))
    else onCreada(data)
  }

  return (
    <Modal title="Nueva orden" subtitle="Elige el tipo, la zona y agrega productos (puedes agregarlos después)." onClose={onClose} width={680}>
      <div className="tipos-orden compacto" role="radiogroup" aria-label="Tipo de orden">
        {tipos.map((t) => {
          const Icono = ICONO_TIPO[t]
          return <button key={t} type="button" role="radio" aria-checked={f.tipo === t} className={f.tipo === t ? 'sel' : ''} onClick={() => elegirTipo(t)}><Icono size={18} /> <span>{nombreCorto[t]}</span></button>
        })}
      </div>
      <div className="cuenta-form">
        <div className="grid-2">
          <label>Zona de trabajo
            <select className="input" value={f.zona} onChange={(e) => setF({ ...f, zona: e.target.value })}>
              {zonasTipo.map((z) => <option key={z.id} value={z.id}>{z.nombre}</option>)}
            </select>
          </label>
          {conMesa
            ? <label>{f.tipo === 'en_habitacion' ? 'Habitación' : 'Mesa'}<input className="input" autoFocus maxLength={20} placeholder={f.tipo === 'en_habitacion' ? 'Ej. 204' : 'Ej. SP 03'} value={f.mesa} onChange={(e) => setF({ ...f, mesa: e.target.value.toUpperCase() })} /></label>
            : <label>Cliente<input className="input" autoFocus maxLength={120} value={f.cliente} onChange={(e) => setF({ ...f, cliente: e.target.value })} /></label>}
          {conMesa && <label>Comensales<input className="input" type="number" min={1} max={999} value={f.pax} onChange={(e) => setF({ ...f, pax: e.target.value })} /></label>}
          {conMesa && <label>Cliente (opcional)<input className="input" maxLength={120} value={f.cliente} onChange={(e) => setF({ ...f, cliente: e.target.value })} /></label>}
          {!conMesa && <label>Celular / DNI (opcional)<input className="input" inputMode="numeric" maxLength={11} value={f.documento} onChange={(e) => setF({ ...f, documento: e.target.value.replace(/\D/g, '') })} /></label>}
        </div>
        <label>{conEntrega ? 'Dirección de entrega' : 'Instrucción (opcional)'}<input className="input" maxLength={300} placeholder={conEntrega ? 'Av., número, referencia' : 'Ej. sin ají, cumpleaños'} value={f.nota} onChange={(e) => setF({ ...f, nota: e.target.value })} /></label>
      </div>
      <h4 className="detalle-subtitulo">Productos</h4>
      <SelectorProductos empresaId={empresaId} lineas={lineas} setLineas={setLineas} />
      <div className="pos-total"><span>{lineas.length ? `${lineas.reduce((a, l) => a + l.cantidad, 0)} productos` : 'Sin productos todavía'}</span><strong>{formatearSoles(totalCarrito(lineas))}</strong></div>
      {aviso && <div className="aviso-error" role="alert">{aviso}</div>}
      <button className="btn" style={{ width: '100%' }} onClick={abrir} disabled={guardando}>{guardando ? 'Abriendo…' : lineas.length ? 'Abrir orden' : `Abrir ${conMesa ? 'mesa' : 'orden'} sin productos`}</button>
    </Modal>
  )
}

