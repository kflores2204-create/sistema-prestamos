// Órdenes: réplica de la vista operativa de IDPOS (pos.idbi.pe › Ventas › Órdenes).
// Íconos de tipo de orden al centro, pestañas por spot, buscador + vendedor, tarjetas y botón flotante "+".
// El detalle se abre como panel lateral derecho con Pedido / Datos / Pagos y "Finalizar".
import '@fontsource/poppins/400.css'
import '@fontsource/poppins/500.css'
import '@fontsource/poppins/600.css'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  RefreshCw, Plus, Printer, UserRound, Search, LayoutGrid, CircleCheck,
  Combine, ChevronDown,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useLocalesReservas, SelectorLocal } from './Agenda'
import { imprimirPrecuenta } from './OrdenesVenta'
import DrawerOrden from '../components/DrawerOrden'
import { haceTiempo, tituloOrden, filtrarOrdenes } from '../lib/ventas'
import { mensajeErrorReservas } from '../lib/reservas'
import { TIPOS_ORDEN } from '../lib/estructuraLocal'
import { ICONO_TIPO, NOMBRE_TIPO } from '../lib/tiposOrden'

export { ICONO_TIPO, NOMBRE_TIPO }
const ORDEN_TIPOS = ['backoffice', 'envio', 'delivery_express', 'recojo', 'en_mesa', 'en_habitacion']
const soles = (n) => `S/ ${(Number(n) || 0).toFixed(2)}`

export default function Ordenes() {
  const { empresaActual, locales, localId, setLocalId, local } = useLocalesReservas()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [zonas, setZonas] = useState([])
  const [ordenes, setOrdenes] = useState(null)
  const [error, setError] = useState('')
  const [tipo, setTipo] = useState('')
  const [zona, setZona] = useState('')
  const [texto, setTexto] = useState('')
  const [vendedor, setVendedor] = useState('')
  const [abierta, setAbierta] = useState(null)
  const [toast, setToast] = useState('')
  const [cargando, setCargando] = useState(false)
  const [, setTick] = useState(0)

  const cargar = useCallback(async () => {
    if (!localId) return
    setCargando(true)
    const [z, o] = await Promise.all([
      supabase.from('zonas_trabajo').select('id, nombre, orden, tipos_orden, canales_venta, caja_id, activo').eq('local_id', localId).eq('activo', true).order('orden').order('nombre'),
      supabase.from('ordenes_venta').select('id, numero, mesa, pax, nota, cliente_nombre, tipo_orden, zona_id, total, estado, cortesia, creado_en, vendedor_nombre, origen')
        .eq('local_id', localId).eq('flujo', 'aceptada').neq('estado', 'anulada').order('creado_en', { ascending: false }).limit(300),
    ])
    setCargando(false)
    if (z.error || o.error) { setError(mensajeErrorReservas(z.error || o.error, 'cargar las órdenes')); setOrdenes([]); return }
    setError('')
    setZonas(z.data)
    setOrdenes(o.data)
  }, [localId])

  useEffect(() => { setOrdenes(null); cargar() }, [cargar])
  useEffect(() => {
    const t = setInterval(() => { cargar(); setTick((n) => n + 1) }, 20000)
    return () => clearInterval(t)
  }, [cargar])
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

  const tiposDisponibles = useMemo(() => {
    const set = new Set(zonas.flatMap((z) => (z.tipos_orden?.length ? z.tipos_orden : TIPOS_ORDEN.map((t) => t.id))))
    return ORDEN_TIPOS.filter((t) => set.has(t))
  }, [zonas])
  const zonasDelTipo = zonas.filter((z) => !tipo || !z.tipos_orden?.length || z.tipos_orden.includes(tipo))
  useEffect(() => { if (zona && !zonasDelTipo.some((z) => z.id === zona)) setZona('') }, [tipo]) // eslint-disable-line react-hooks/exhaustive-deps
  const vendedores = [...new Set((ordenes || []).map((o) => o.vendedor_nombre).filter(Boolean))].sort()
  const lista = filtrarOrdenes(ordenes, { texto, vendedor, zona, tipo })
  const nombreZona = (id) => zonas.find((z) => z.id === id)?.nombre || '—'
  const nuevaOrden = () => navigate(`/ventas/ordenes/nueva?${new URLSearchParams({ ...(tipo && { tipo }), ...(zona && { zona }) })}`)

  if (locales && !locales.length) return <div><h2>Órdenes</h2><p className="pagina-sub">Primero crea un local.</p></div>

  return (
    <div className="idpos ip-ordenes">
      <header className="ip-ordenes-cab">
        <h2>Órdenes
          <button className="ip-icono" aria-label="Actualizar" title="Actualizar" onClick={cargar}>
            {cargando ? <RefreshCw size={16} className="girando" /> : <CircleCheck size={16} className="verde" />}
          </button>
        </h2>
        <div className="ip-ordenes-acciones">
          {locales?.length > 1 && <SelectorLocal locales={locales} localId={localId} setLocalId={setLocalId} />}
          <button className="ip-enlace" onClick={() => setToast('Juntar órdenes estará disponible en la siguiente etapa.')}><Combine size={15} /> Juntar órdenes</button>
        </div>
      </header>
      {local?.modo === 'demo' && <p className="ip-demo">Local en modo demo: las órdenes son de prueba.</p>}
      {error && <div className="aviso-error" role="alert">{error}</div>}

      {zonas.length === 0 && ordenes !== null ? (
        <div className="ip-vacio-ordenes">
          <LayoutGrid size={28} />
          <p>Este local aún no tiene spots.</p>
          <p className="ip-nota">Las órdenes se atienden por spot (Salón, Terraza, Barra, Delivery…). Créalos en Configuración › Locales.</p>
        </div>
      ) : <>
        <div className="ip-tipos-centro" role="radiogroup" aria-label="Tipo de orden">
          {tiposDisponibles.map((t) => {
            const Icono = ICONO_TIPO[t]
            const n = (ordenes || []).filter((o) => o.tipo_orden === t).length
            return (
              <button key={t} role="radio" aria-checked={tipo === t} className={tipo === t ? 'activo' : ''} title={NOMBRE_TIPO[t]} aria-label={NOMBRE_TIPO[t]}
                onClick={() => setTipo(tipo === t ? '' : t)}>
                <Icono size={18} />{n > 0 && <em>{n}</em>}
              </button>
            )
          })}
        </div>

        <nav className="ip-tabs-spots" role="tablist" aria-label="Spots">
          <button role="tab" aria-selected={!zona} className={!zona ? 'activo' : ''} onClick={() => setZona('')}>Todos</button>
          {zonasDelTipo.map((z) => (
            <button key={z.id} role="tab" aria-selected={zona === z.id} className={zona === z.id ? 'activo' : ''} onClick={() => setZona(z.id)}>{z.nombre.toUpperCase()}</button>
          ))}
        </nav>

        <div className="ip-filtros">
          <label className="ip-buscador ancho">
            <Search size={15} aria-hidden="true" />
            <input placeholder="Buscar por cliente o instrucción de la orden" value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Buscar orden" />
          </label>
          <label className="ip-select-vendedor"><span>Vendedor</span>
            <span className="ip-select"><select value={vendedor} onChange={(e) => setVendedor(e.target.value)}>
              <option value="">Todos</option>
              {vendedores.map((v) => <option key={v} value={v}>{v}</option>)}
            </select><ChevronDown size={14} aria-hidden="true" /></span>
          </label>
        </div>

        <div className="ip-cards">
          {ordenes === null && Array.from({ length: 6 }).map((_, i) => <div key={i} className="ip-card esqueleto" aria-hidden="true" />)}
          {ordenes?.length > 0 && !lista.length && <p className="ip-nota">No hay órdenes con estos filtros.</p>}
          {ordenes?.length === 0 && <p className="ip-nota">No hay órdenes en curso. Toca “+” para crear una.</p>}
          {lista.map((o) => (
            <article key={o.id} className="ip-card">
              <button className="ip-card-cuerpo" onClick={() => setAbierta(o.id)} aria-label={`Abrir ${tituloOrden(o)}`}>
                <span className="ip-card-estado">{o.cortesia ? 'Cortesía' : 'Aceptada'}</span>
                <strong className="ip-card-titulo">{tituloOrden(o).toUpperCase()}</strong>
                <span className="ip-card-spot">{nombreZona(o.zona_id).toUpperCase()}</span>
                <span className="ip-card-tiempo">{haceTiempo(o.creado_en)}</span>
                {o.nota && <span className="ip-card-nota">{o.nota}</span>}
                {o.vendedor_nombre && <span className="ip-card-vendedor">{o.vendedor_nombre.toUpperCase()}</span>}
              </button>
              <button className="ip-card-imprimir" aria-label={`Imprimir ${tituloOrden(o)}`} title="Imprimir" onClick={() => imprimirPrecuenta(o.id, local?.nombre)}><Printer size={14} /></button>
              <footer><span><UserRound size={14} aria-hidden="true" /> {o.pax}</span><strong>{soles(o.total)}</strong></footer>
            </article>
          ))}
        </div>
      </>}

      {zonas.length > 0 && <button className="ip-fab" onClick={nuevaOrden} aria-label="Crear orden" title="Crear orden"><Plus size={22} strokeWidth={2.4} /></button>}
      {abierta && <DrawerOrden id={abierta} empresaId={empresaActual.id} nombreLocal={local?.nombre} onClose={() => setAbierta(null)} onCambio={cargar} />}
      {toast && <div className="ip-toast" role="status">{toast}<button aria-label="Cerrar aviso" onClick={() => setToast('')}>×</button></div>}
    </div>
  )
}
