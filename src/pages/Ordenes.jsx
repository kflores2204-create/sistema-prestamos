// Ordenes abiertas del local (operacion diaria), como en IDPOS: tarjetas por zona de trabajo,
// filtro por tipo de orden, busqueda por cliente/mesa/instruccion y por vendedor. Abrir orden por zona.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { RefreshCw, Plus, Printer, Users, UtensilsCrossed, PersonStanding, Bike, Zap, Briefcase, BedDouble, Search, LayoutGrid } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useLocalesReservas, SelectorLocal } from './Agenda'
import { DetalleOrden, imprimirPrecuenta } from './OrdenesVenta'
import { haceTiempo, minutosAbierta, tituloOrden, filtrarOrdenes, totalPagado } from '../lib/ventas'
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
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [toast, setToast] = useState('')
  const [, setTick] = useState(0)

  const cargar = useCallback(async () => {
    if (!localId) return
    const [z, o] = await Promise.all([
      supabase.from('zonas_trabajo').select('id, nombre, orden, tipos_orden, canales_venta, caja_id, activo').eq('local_id', localId).eq('activo', true).order('orden').order('nombre'),
      supabase.from('ordenes_venta').select('id, numero, mesa, pax, nota, cliente_nombre, tipo_orden, zona_id, total, estado, cortesia, creado_en, vendedor_nombre, origen, pagos_orden(monto)')
        .eq('local_id', localId).eq('flujo', 'aceptada').neq('estado', 'anulada').order('creado_en', { ascending: false }).limit(300),
    ])
    if (z.error || o.error) { setError(mensajeErrorReservas(z.error || o.error, 'cargar las órdenes')); setOrdenes([]); return }
    setError('')
    setZonas(z.data)
    setOrdenes(o.data)
  }, [localId])

  useEffect(() => { setOrdenes(null); cargar() }, [cargar])
  // Vuelve de "Crear orden": aviso y, si no se finalizó, abre su detalle
  useEffect(() => {
    const creada = params.get('creada')
    if (!creada) return
    const fin = params.get('finalizada')
    setToast(fin ? 'Orden creada y finalizada ✓' : 'Orden creada ✓')
    if (!fin) setAbierta(creada)
    setParams({}, { replace: true })
    const t = setTimeout(() => setToast(''), 3500)
    return () => clearTimeout(t)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const nuevaOrden = () => navigate(`/ventas/ordenes/nueva?${new URLSearchParams({ ...(tipo && { tipo }), ...(zona && { zona }) })}`)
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
          <button className="btn" onClick={nuevaOrden} disabled={!zonas.length}><Plus size={16} strokeWidth={2.4} /> Nueva orden</button>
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

        {ordenes !== null && <p className="pagina-sub" style={{ marginTop: 0 }}>{lista.length} {lista.length === 1 ? 'orden en curso' : 'órdenes en curso'} · {formatearSoles(totalAbierto)}</p>}

        <div className="ordenes-grid">
          {ordenes === null && Array.from({ length: 6 }).map((_, i) => <div key={i} className="orden-card esqueleto" aria-hidden="true" />)}
          {ordenes?.length > 0 && !lista.length && <p className="pagina-sub">No hay órdenes con estos filtros.</p>}
          {ordenes?.length === 0 && <div className="agenda-vacia" style={{ gridColumn: '1 / -1' }}><p>No hay órdenes en curso.</p><p className="pagina-sub">Toca "Nueva orden" para abrir una mesa, un recojo o un envío.</p></div>}
          {lista.map((o) => {
            const Icono = ICONO_TIPO[o.tipo_orden] || Briefcase
            const pagado = totalPagado(o.pagos_orden)
            const demora = minutosAbierta(o.creado_en)
            return (
              <article key={o.id} className={`orden-card ${demora >= 60 ? 'demorada' : ''}`}>
                <button className="orden-card-cuerpo" onClick={() => setAbierta(o.id)} aria-label={`Abrir ${tituloOrden(o)}`}>
                  <span className="orden-estado"><Icono size={14} aria-hidden="true" /> {o.cortesia ? 'Cortesía' : o.estado === 'pagada' ? 'Pagada' : pagado > 0 ? 'Pago parcial' : 'Aceptada'} · {nombreCorto[o.tipo_orden]}</span>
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
      {zonas.length > 0 && <button className="fab-nueva" onClick={nuevaOrden} aria-label="Nueva orden" title="Nueva orden"><Plus size={24} strokeWidth={2.4} /></button>}
      {toast && <div className="toast-ok" role="status">{toast}</div>}
    </div>
  )
}
