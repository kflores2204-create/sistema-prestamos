// Ventas › Productos con la experiencia de IDPOS: pestañas por tipo, filtros (catálogo, categoría, subcategoría,
// sin imagen y avanzados), precio por catálogo, activar, editar y eliminar. Crear abre "¿Qué quieres crear?".
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Search, Pencil, Trash2, Settings, SlidersHorizontal, ChevronRight, History, Package, BookOpen, Layers, Boxes } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useEmpresa } from '../lib/EmpresaContext'
import Modal from '../components/Modal'
import { Interruptor, PanelLateral } from './config/comun'
import { formatearSoles, mensajeErrorReservas } from '../lib/reservas'
import { ubicacion } from '../lib/catalogoVentas'
import { PESTANAS, OPCIONES_CREAR, etiquetaTipo, filtrarListado, FILTROS_AVANZADOS_VACIOS, cuantosAvanzados, precioFinal } from '../lib/productosIdpos'
import MenuExcelProductos from '../components/MenuExcelProductos'
import Desplegable from '../components/Desplegable'

const ICONOS_CREAR = { simple: Package, receta: BookOpen, variantes: Layers, combo: Boxes }

export default function Productos() {
  const { empresaActual } = useEmpresa()
  const navegar = useNavigate()
  const [datos, setDatos] = useState(null)
  const [f, setF] = useState({ texto: '', pestana: 'todos', catalogo: '', categoria: '', subcategoria: '', sinImagen: false, avanzados: FILTROS_AVANZADOS_VACIOS })
  const [panel, setPanel] = useState(false)
  const [crear, setCrear] = useState(false)
  const [verCatalogos, setVerCatalogos] = useState(null)
  const [borrar, setBorrar] = useState(null)
  const [tuerca, setTuerca] = useState(false)
  const [error, setError] = useState(''); const [ok, setOk] = useState('')

  const cargar = useCallback(async () => {
    if (!empresaActual) return
    const id = empresaActual.id
    const [p, c, k, pr] = await Promise.all([
      supabase.from('productos').select('*').eq('empresa_id', id).is('eliminado_en', null).order('orden').order('nombre'),
      supabase.from('categorias').select('*').eq('empresa_id', id),
      supabase.from('catalogos').select('id, nombre, activo, creado_en').eq('empresa_id', id).order('creado_en'),
      supabase.from('producto_precios').select('*').eq('empresa_id', id),
    ])
    const e = p.error || c.error || k.error || pr.error
    if (e) { setError(mensajeErrorReservas(e, 'cargar los productos')); setDatos({ productos: [], cats: [], catalogos: [], precios: {} }); return }
    const precios = {}
    for (const x of pr.data) (precios[x.producto_id] ||= []).push(x)
    setError(''); setDatos({ productos: p.data, cats: c.data, catalogos: k.data, precios })
  }, [empresaActual])
  useEffect(() => { cargar() }, [cargar])

  const cats = datos?.cats || []
  const raices = useMemo(() => cats.filter((c) => !c.padre_id).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')), [cats])
  const subs = f.categoria ? cats.filter((c) => c.padre_id === f.categoria).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) : []
  const lista = datos ? filtrarListado(datos.productos, cats, datos.precios, f) : []
  const nAvanzados = cuantosAvanzados(f.avanzados)
  const principal = datos?.catalogos.find((k) => k.nombre === 'PRINCIPAL' && k.activo) || datos?.catalogos.find((k) => k.activo)

  function aviso(m) { setOk(m); setTimeout(() => setOk(''), 2500) }
  async function alternar(p, v) {
    setDatos((d) => ({ ...d, productos: d.productos.map((x) => (x.id === p.id ? { ...x, activo: v } : x)) }))
    const { error: e } = await supabase.from('productos').update({ activo: v }).eq('id', p.id)
    if (e) { setError(mensajeErrorReservas(e, 'cambiar el producto')); cargar() }
  }
  async function eliminar() {
    const { data, error: e } = await supabase.rpc('eliminar_producto', { p_producto: borrar.id })
    setBorrar(null)
    if (e) return setError(mensajeErrorReservas(e, 'eliminar el producto'))
    aviso(data === 'archivado' ? 'Producto eliminado. Sus ventas pasadas se conservan.' : 'Producto eliminado.'); cargar()
  }
  const precioDe = (p) => {
    const x = (datos.precios[p.id] || []).find((y) => y.catalogo_id === principal?.id && y.moneda === 'PEN')
    return x ? precioFinal(x) : Number(p.precio)
  }

  return (
    <div className="prod-pagina">
      <div className="pagina-cabecera">
        <div><h2>Productos</h2><p className="pagina-sub">Productos, toppings, servicios y combos de {empresaActual?.nombre || 'la empresa'}.</p></div>
        <span className="cfg-acciones">
          <MenuExcelProductos datos={datos} filtrados={lista} empresa={empresaActual} onImportado={(m) => { aviso(m); cargar() }} />
          <button className="btn" onClick={() => setCrear(true)}><Plus size={16} /> Crear</button>
          <span className="prod-menu-envoltura">
            <button className="icono-boton cfg-boton-borde" aria-label="Más opciones" aria-expanded={tuerca} onClick={() => setTuerca(!tuerca)}><Settings size={17} /></button>
            {tuerca && <Desplegable onCerrar={() => setTuerca(false)}>
              <button onClick={() => navegar('/ventas/productos/grupos/toppings')}><Layers size={15} /> Configurar grupos de toppings</button>
              <button onClick={() => navegar('/ventas/productos/grupos/modificadores')}><SlidersHorizontal size={15} /> Configurar grupos de modificadores</button>
              <button onClick={() => navegar('/ventas/productos/historial')}><History size={15} /> Historial de productos</button>
            </Desplegable>}
          </span>
        </span>
      </div>
      {error && <div className="aviso-error" role="alert">{error}</div>}
      {ok && <div className="aviso-ok" role="status">{ok}</div>}

      <div className="prod-filtros">
        <div className="search-box"><Search size={16} aria-hidden="true" /><input className="input" placeholder="Busca producto por nombre, código de SKU y etiqueta" value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} aria-label="Buscar producto" /></div>
        <select className="input" aria-label="Catálogo" value={f.catalogo} onChange={(e) => setF({ ...f, catalogo: e.target.value })}>
          <option value="">Catálogo</option>{(datos?.catalogos || []).map((k) => <option key={k.id} value={k.id}>{k.nombre}</option>)}</select>
        <select className="input" aria-label="Categoría" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value, subcategoria: '' })}>
          <option value="">Categoría</option>{raices.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>
        <select className="input" aria-label="Subcategoría" value={f.subcategoria} disabled={!subs.length} onChange={(e) => setF({ ...f, subcategoria: e.target.value })}>
          <option value="">Subcategoría</option>{subs.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>
        <button className={`icono-boton cfg-boton-borde prod-boton-filtro ${nAvanzados ? 'activo' : ''}`} aria-label="Más filtros" onClick={() => setPanel(true)}>
          <SlidersHorizontal size={17} />{nAvanzados > 0 && <span className="prod-contador">{nAvanzados}</span>}</button>
      </div>
      <label className="prod-sin-imagen"><Interruptor valor={f.sinImagen} onCambio={(v) => setF({ ...f, sinImagen: v })} etiqueta="Ver productos sin imagen" /> Ver productos sin imagen</label>

      <div className="tabs-simple prod-pestanas" role="tablist">
        {PESTANAS.map(([id, n]) => <button key={id} role="tab" aria-selected={f.pestana === id} className={f.pestana === id ? 'activo' : ''} onClick={() => setF({ ...f, pestana: id })}>{n}</button>)}
      </div>

      {datos === null ? <p className="pagina-sub">Cargando…</p> : (
        <div className="cfg-tabla-envoltura">
          <table className="cfg-tabla prod-tabla">
            <thead><tr><th>Producto</th><th>SKU</th><th>Categoría</th><th>Tipo</th><th>Precio</th><th>Activo</th><th aria-label="Acciones" /></tr></thead>
            <tbody>
              {!lista.length && <tr><td colSpan={7} className="cfg-tenue">{datos.productos.length ? 'Nada coincide con los filtros.' : 'Aún no hay productos. Usa «Crear» para agregar el primero.'}</td></tr>}
              {lista.map((p) => {
                const u = ubicacion(p.categoria_id, cats)
                const t = etiquetaTipo(p)
                const img = p.imagenes?.[0] || p.imagen_url
                return (
                  <tr key={p.id}>
                    <td data-label="Producto"><span className="prod-celda"><span className="prod-mini">{img ? <img src={img} alt="" /> : p.nombre.slice(0, 2).toUpperCase()}</span><strong>{p.nombre}</strong></span></td>
                    <td data-label="SKU"><code>{p.sku}</code></td>
                    <td data-label="Categoría">{u.categoria ? <>{u.categoria.nombre}{u.subcategoria && <> › {u.subcategoria.nombre}</>}</> : '—'}</td>
                    <td data-label="Tipo"><span className={`prod-tipo prod-tipo-${t.tono}`}>{t.texto}</span></td>
                    <td data-label="Precio"><span className="prod-precio">{formatearSoles(precioDe(p))}
                      <button className="enlace-boton" onClick={() => setVerCatalogos(p)}>Ver catálogos <ChevronRight size={13} /></button></span></td>
                    <td data-label="Activo"><Interruptor valor={p.activo} onCambio={(v) => alternar(p, v)} etiqueta={`Activar ${p.nombre}`} /></td>
                    <td className="cfg-acciones-fila">
                      <button className="icono-boton" aria-label={`Editar ${p.nombre}`} onClick={() => navegar(`/ventas/productos/${p.id}`)}><Pencil size={16} /></button>
                      <button className="icono-boton" aria-label={`Eliminar ${p.nombre}`} onClick={() => setBorrar(p)}><Trash2 size={16} /></button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {datos && <p className="cfg-tenue prod-total">{lista.length} de {datos.productos.length} productos</p>}

      {crear && (
        <Modal title="¿Qué quieres crear?" onClose={() => setCrear(false)} width={560}>
          <div className="prod-crear">
            {OPCIONES_CREAR.map((o) => {
              const Icono = ICONOS_CREAR[o.id]
              return (
                <button key={o.id} className="prod-crear-opcion" onClick={() => navegar(`/ventas/productos/nuevo?tipo=${o.tipo}`)}>
                  <span className="prod-crear-icono"><Icono size={22} /></span>
                  <span><strong>{o.titulo}</strong><small>{o.detalle}</small></span>
                </button>
              )
            })}
          </div>
        </Modal>
      )}
      {panel && <PanelFiltros valor={f.avanzados} onCerrar={() => setPanel(false)} onAplicar={(a) => { setF({ ...f, avanzados: a }); setPanel(false) }} />}
      {verCatalogos && (
        <Modal title={verCatalogos.nombre} subtitle="Precio por catálogo" onClose={() => setVerCatalogos(null)}>
          <table className="cfg-tabla-mini">
            <thead><tr><th>Catálogo</th><th>Precio</th><th>Desc.</th><th>P. final</th></tr></thead>
            <tbody>{datos.catalogos.map((k) => {
              const x = (datos.precios[verCatalogos.id] || []).find((y) => y.catalogo_id === k.id && y.moneda === 'PEN')
              return <tr key={k.id}><td>{k.nombre}</td>{x?.activo
                ? <><td>{formatearSoles(x.precio)}</td><td>{formatearSoles(x.descuento)}</td><td><strong>{formatearSoles(precioFinal(x))}</strong></td></>
                : <td colSpan={3} className="cfg-tenue">No se vende en este catálogo</td>}</tr>
            })}</tbody>
          </table>
        </Modal>
      )}
      {borrar && (
        <Modal title="Eliminar producto" onClose={() => setBorrar(null)}>
          <p>¿Eliminar <strong>{borrar.nombre}</strong>? Dejará de aparecer en el listado y en la venta. Si ya tuvo ventas, el historial se conserva.</p>
          <div className="cfg-acciones"><button className="btn secondary" onClick={() => setBorrar(null)}>Cancelar</button><button className="btn cita-btn-peligro" onClick={eliminar}>Eliminar</button></div>
        </Modal>
      )}
    </div>
  )
}

const OPCIONES_AVANZADAS = [
  ['impuestos', 'Impuestos personalizados'], ['disponible', 'Disponibilidad', 'Disponible', 'No disponible'],
  ['sinStock', 'Vende sin stock'], ['precioEditable', 'Precio editable'], ['detraccion', 'Detracción', 'Con detracción', 'Sin detracción'],
]
function PanelFiltros({ valor, onCerrar, onAplicar }) {
  const [a, setA] = useState(valor)
  return (
    <PanelLateral titulo="Filtros" onClose={onCerrar}>
        <h3 className="prod-panel-titulo">Filtros</h3>
        <div className="prod-panel-cuerpo">
          {OPCIONES_AVANZADAS.map(([k, n, si = 'Sí', no = 'No']) => (
            <label key={k}>{n}<select className="input" value={a[k]} onChange={(e) => setA({ ...a, [k]: e.target.value })}>
              <option value="">Todos</option><option value="si">{si}</option><option value="no">{no}</option></select></label>
          ))}
        </div>
        <div className="prod-panel-pie">
          <button className="btn secondary" onClick={() => setA(FILTROS_AVANZADOS_VACIOS)}>Restablecer</button>
          <button className="btn" onClick={() => onAplicar(a)}>Aplicar filtros</button>
        </div>
    </PanelLateral>
  )
}
