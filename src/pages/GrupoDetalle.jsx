// Detalle de un grupo de toppings / modificadores, como IDPOS: a la izquierda el grupo (editar, eliminar) y las
// secciones Toppings y Productos asociados; a la derecha la sección elegida o «Asociar productos».
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, Navigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight, ChevronDown, ChevronsLeft, ChevronsRight, Pencil, Trash2, Search, GripVertical, Package, Unlink, Plus, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useEmpresa } from '../lib/EmpresaContext'
import Modal from '../components/Modal'
import FormGrupoOpciones from '../components/FormGrupoOpciones'
import { Interruptor } from './config/comun'
import { mensajeErrorReservas, formatearSoles } from '../lib/reservas'
import { skuSugerido } from '../lib/ventas'
import { TIPOS_GRUPO, tipoDeRuta, reglasCortas, validarOpciones, payloadOpciones, productosAsociados, origenAsociacion, pagina, totalPaginas } from '../lib/gruposOpciones'

export default function GrupoDetalle() {
  const { tipo: ruta, id } = useParams()
  const tipo = tipoDeRuta(ruta)
  const navegar = useNavigate()
  const { empresaActual } = useEmpresa()
  const [d, setD] = useState(null)
  const [vista, setVista] = useState('opciones')
  const [enSeccion, setEnSeccion] = useState(false) // en celular: lateral o sección, no ambos
  const [editar, setEditar] = useState(false)
  const [borrar, setBorrar] = useState(false)
  const [aviso, setAviso] = useState(''); const [ok, setOk] = useState('')

  const cargar = useCallback(async () => {
    if (!empresaActual || !tipo) return
    const e = empresaActual.id
    const [g, o, pg, gc, p, c, k] = await Promise.all([
      supabase.from('grupos_opciones').select('*').eq('id', id).maybeSingle(),
      supabase.from('grupo_opcion_items').select('*').eq('grupo_id', id).order('orden'),
      supabase.from('producto_grupos').select('producto_id').eq('grupo_id', id),
      supabase.from('grupo_categorias').select('categoria_id').eq('grupo_id', id),
      supabase.from('productos').select('id, nombre, sku, precio, categoria_id, clase, activo, imagenes, imagen_url').eq('empresa_id', e).is('eliminado_en', null).order('nombre'),
      supabase.from('categorias').select('id, nombre, padre_id, orden').eq('empresa_id', e).order('orden').order('nombre'),
      supabase.from('catalogos').select('id, nombre, activo, creado_en').eq('empresa_id', e).eq('activo', true).order('creado_en'),
    ])
    const err = g.error || o.error || pg.error || gc.error || p.error || c.error
    if (err) { setAviso(mensajeErrorReservas(err, 'cargar el grupo')); setD({ grupo: null }); return }
    setD({ grupo: g.data, opciones: o.data, productoIds: pg.data.map((x) => x.producto_id), categoriaIds: gc.data.map((x) => x.categoria_id), productos: p.data, categorias: c.data,
      catalogoPrincipal: ((k.data || []).find((x) => x.nombre === 'PRINCIPAL') || (k.data || [])[0])?.id || null })
  }, [empresaActual, id, tipo])
  useEffect(() => { cargar() }, [cargar])

  if (!tipo) return <Navigate to="/ventas/productos" replace />
  const t = TIPOS_GRUPO[tipo]
  const volver = `/ventas/productos/grupos/${t.ruta}`
  if (!d) return <div className="prod-pagina"><p className="pagina-sub">Cargando…</p></div>
  if (!d.grupo) return <div className="prod-pagina"><Link to={volver} className="enlace-volver"><ChevronLeft size={15} /> {t.titulo}</Link><p className="pagina-sub">{aviso || 'No encontramos este grupo.'}</p></div>

  const vendibles = d.productos.filter((p) => !['topping', 'combo'].includes(p.clase))
  const asociados = productosAsociados(vendibles, d.categorias, d.productoIds, d.categoriaIds)
  const avisar = (m) => { setOk(m); setTimeout(() => setOk(''), 2500) }

  async function guardarOpciones(opciones, mensaje) {
    const err = validarOpciones(opciones, tipo, d.grupo)
    if (err) { setAviso(err); return false }
    setAviso('')
    const { error } = await supabase.rpc('guardar_grupo_opciones', { p_empresa: empresaActual.id, p: payloadOpciones(d.grupo.id, opciones, tipo) })
    if (error) { setAviso(mensajeErrorReservas(error, 'guardar las opciones')); cargar(); return false }
    if (mensaje) avisar(mensaje)
    cargar(); return true
  }
  async function asociar(productoIds, categoriaIds, mensaje) {
    const { error } = await supabase.rpc('asociar_grupo', { p_grupo: d.grupo.id, p_productos: productoIds, p_categorias: categoriaIds })
    if (error) { setAviso(mensajeErrorReservas(error, 'asociar productos')); return false }
    avisar(mensaje); await cargar(); return true
  }
  async function eliminar() {
    const { error } = await supabase.from('grupos_opciones').delete().eq('id', d.grupo.id)
    if (error) { setBorrar(false); return setAviso(mensajeErrorReservas(error, 'eliminar el grupo')) }
    navegar(volver, { replace: true })
  }

  const nOpc = d.opciones.length
  return (
    <div className={`prod-pagina grupo-detalle ${enSeccion ? 'con-seccion' : ''}`}>
      <aside className="grupo-lateral">
        <div className="grupo-lateral-cab">
          <Link to={volver} className="enlace-volver grupo-volver"><ChevronLeft size={16} /> {tipo === 'modificador' ? 'Grupo de modificadores' : 'Grupo de toppings'}</Link>
          <span>
            <button className="icono-boton" aria-label="Editar grupo" onClick={() => setEditar(true)}><Pencil size={16} /></button>
            <button className="icono-boton" aria-label="Eliminar grupo" onClick={() => setBorrar(true)}><Trash2 size={16} /></button>
          </span>
        </div>
        <h2>{d.grupo.nombre}</h2>
        <p className="grupo-reglas">{reglasCortas(d.grupo)}{!d.grupo.activo && ' · Inactivo'}</p>
        {d.grupo.descripcion && <p className="cfg-tenue grupo-desc">{d.grupo.descripcion}</p>}
        <button className={`grupo-seccion ${vista === 'opciones' ? 'activa' : ''}`} onClick={() => { setVista('opciones'); setEnSeccion(true) }}>
          <span><strong>{tipo === 'modificador' ? 'Modificadores' : 'Toppings'}</strong><small>{nOpc} {tipo === 'modificador' ? (nOpc === 1 ? 'modificador' : 'modificadores') : (nOpc === 1 ? 'topping' : 'toppings')}</small></span><ChevronRight size={18} /></button>
        <button className={`grupo-seccion ${vista !== 'opciones' ? 'activa' : ''}`} onClick={() => { setVista('asociados'); setEnSeccion(true) }}>
          <span><strong>Productos asociados</strong><small>{asociados.length} {asociados.length === 1 ? 'producto' : 'productos'}</small></span><ChevronRight size={18} /></button>
      </aside>
      <section className="grupo-principal">
        <button className="enlace-volver grupo-volver-movil" onClick={() => setEnSeccion(false)}><ChevronLeft size={16} /> {d.grupo.nombre}</button>
        {aviso && <div className="aviso-error" role="alert">{aviso}</div>}
        {ok && <div className="aviso-ok" role="status">{ok}</div>}
        {vista === 'opciones' && <VistaOpciones tipo={tipo} d={d} guardar={guardarOpciones} empresaId={empresaActual.id} setAviso={setAviso} />}
        {vista === 'asociados' && <VistaAsociados d={d} vendibles={vendibles} asociados={asociados} onAsociar={() => setVista('asociar')}
          onDesasociar={(prods, cats) => asociar(d.productoIds.filter((x) => !prods.includes(x)), d.categoriaIds.filter((x) => !cats.includes(x)), 'Productos desasociados.')} />}
        {vista === 'asociar' && <VistaAsociar d={d} vendibles={vendibles} asociados={asociados} onCancelar={() => setVista('asociados')}
          onAsociar={async (prods, cats) => { if (await asociar([...new Set([...d.productoIds, ...prods])], [...new Set([...d.categoriaIds, ...cats])], 'Productos asociados.')) setVista('asociados') }} />}
      </section>
      {editar && <FormGrupoOpciones tipo={tipo} empresaId={empresaActual.id} grupo={d.grupo} onClose={() => setEditar(false)} onGuardado={() => { setEditar(false); avisar('Grupo guardado.'); cargar() }} />}
      {borrar && (
        <Modal title="Eliminar grupo" onClose={() => setBorrar(false)}>
          <p>¿Eliminar <strong>{d.grupo.nombre}</strong>?{asociados.length > 0 && ` Se quitará de ${asociados.length} producto(s).`} Las órdenes ya vendidas conservan lo elegido.</p>
          <div className="cfg-acciones"><button className="btn secondary" onClick={() => setBorrar(false)}>Cancelar</button><button className="btn cita-btn-peligro" onClick={eliminar}>Eliminar</button></div>
        </Modal>
      )}
    </div>
  )
}

function Miniatura({ p }) {
  const img = p?.imagenes?.[0] || p?.imagen_url
  return <span className="grupo-mini">{img ? <img src={img} alt="" /> : (p?.nombre || '?').slice(0, 2).toUpperCase()}</span>
}

function Paginacion({ n, total, setN }) {
  if (total <= 1) return null
  return (
    <nav className="grupo-paginacion" aria-label="Páginas">
      <button className="icono-boton cfg-boton-borde" aria-label="Primera página" disabled={n === 1} onClick={() => setN(1)}><ChevronsLeft size={15} /></button>
      <button className="icono-boton cfg-boton-borde" aria-label="Página anterior" disabled={n === 1} onClick={() => setN(n - 1)}><ChevronLeft size={15} /></button>
      <span><strong>{n}</strong> de {total}</span>
      <button className="icono-boton cfg-boton-borde" aria-label="Página siguiente" disabled={n === total} onClick={() => setN(n + 1)}><ChevronRight size={15} /></button>
      <button className="icono-boton cfg-boton-borde" aria-label="Última página" disabled={n === total} onClick={() => setN(total)}><ChevronsRight size={15} /></button>
    </nav>
  )
}

// ---------- Toppings / Modificadores del grupo ----------
function VistaOpciones({ tipo, d, guardar, empresaId, setAviso }) {
  const [q, setQ] = useState('')
  const [agregar, setAgregar] = useState(false)
  const [editando, setEditando] = useState(null)
  const [arrastrando, setArrastrando] = useState(null)
  const prod = (pid) => d.productos.find((p) => p.id === pid)
  const ops = d.opciones.map((o) => ({ ...o, precio: o.precio == null ? '' : String(o.precio) }))
  const nombre = (o) => o.nombre || prod(o.producto_id)?.nombre || ''
  const sku = (o) => prod(o.producto_id)?.sku
  const s = q.trim().toLowerCase()
  const lista = ops.filter((o) => !s || nombre(o).toLowerCase().includes(s) || (sku(o) || '').toLowerCase().includes(s))
  const singular = tipo === 'modificador' ? 'modificador' : 'topping'

  function soltar(destino) {
    if (arrastrando == null || arrastrando === destino) return setArrastrando(null)
    const a = [...ops]; const [x] = a.splice(arrastrando, 1); a.splice(destino, 0, x)
    setArrastrando(null); guardar(a)
  }
  const mover = (i, delta) => { const j = i + delta; if (j < 0 || j >= ops.length) return; const a = [...ops]; [a[i], a[j]] = [a[j], a[i]]; guardar(a) }

  return (
    <>
      <div className="grupo-principal-cab"><h3>{tipo === 'modificador' ? 'Modificadores' : 'Toppings'}</h3>
        <button className="btn" onClick={() => setAgregar(true)}>Agregar {singular}</button></div>
      <div className="search-box grupo-buscar-ancho"><Search size={16} aria-hidden="true" />
        <input className="input" placeholder={`Buscar ${singular}s por nombre${tipo === 'topping' ? ', sku' : ''}`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar opciones" /></div>
      {!ops.length && <p className="cfg-tenue">Aún no hay {singular}s en este grupo. Usa «Agregar {singular}».</p>}
      <ul className="grupo-filas">
        {lista.map((o) => {
          const i = ops.indexOf(o)
          return (
            <li key={o.id} className={`grupo-fila ${arrastrando === i ? 'arrastrando' : ''}`} draggable={!s}
              onDragStart={() => setArrastrando(i)} onDragOver={(e) => e.preventDefault()} onDrop={() => soltar(i)} onDragEnd={() => setArrastrando(null)}>
              <button className="grupo-asa" aria-label={`Mover ${nombre(o)} (flechas arriba y abajo)`} title="Arrastra para ordenar"
                onKeyDown={(e) => { if (e.key === 'ArrowUp') { e.preventDefault(); mover(i, -1) } if (e.key === 'ArrowDown') { e.preventDefault(); mover(i, 1) } }}><GripVertical size={16} /></button>
              {tipo === 'topping' && <Miniatura p={prod(o.producto_id)} />}
              <span className="grupo-fila-info">
                {sku(o) && <small><b>SKU</b> {sku(o)}</small>}
                <strong>{nombre(o)}</strong>
                <small>Límite máx. {o.maximo} · {formatearSoles(o.precio !== '' ? o.precio : prod(o.producto_id)?.precio ?? 0)}{tipo === 'topping' && o.precio !== '' ? ' (precio en este grupo)' : ''}</small>
              </span>
              <Interruptor valor={o.activo} onCambio={(v) => guardar(ops.map((x) => (x.id === o.id ? { ...x, activo: v } : x)))} etiqueta={`Activar ${nombre(o)}`} />
              <button className="icono-boton cfg-boton-borde" aria-label={`Editar ${nombre(o)}`} onClick={() => setEditando(o)}><Pencil size={15} /></button>
              <button className="icono-boton cfg-boton-borde" aria-label={`Quitar ${nombre(o)}`} onClick={() => guardar(ops.filter((x) => x.id !== o.id), `${nombre(o)} quitado del grupo.`)}><Trash2 size={15} /></button>
            </li>
          )
        })}
      </ul>
      {agregar && (tipo === 'topping'
        ? <AgregarToppings d={d} empresaId={empresaId} setAvisoPadre={setAviso} onClose={() => setAgregar(false)}
            onAgregar={async (nuevos) => { if (await guardar([...ops, ...nuevos.map((pid) => ({ producto_id: pid, precio: '', maximo: 1, activo: true }))], 'Toppings agregados.')) setAgregar(false) }} />
        : <EditarOpcion tipo={tipo} titulo="Agregar modificador" o={{ nombre: '', precio: '0', maximo: 1, activo: true }} onClose={() => setAgregar(false)}
            onGuardar={async (x) => { if (await guardar([...ops, x], 'Modificador agregado.')) setAgregar(false) }} />)}
      {editando && <EditarOpcion tipo={tipo} titulo={`Editar ${nombre(editando)}`} o={editando} producto={prod(editando.producto_id)} onClose={() => setEditando(null)}
        onGuardar={async (x) => { if (await guardar(ops.map((y) => (y.id === x.id ? x : y)), 'Cambios guardados.')) setEditando(null) }} />}
    </>
  )
}

function EditarOpcion({ tipo, titulo, o, producto, onClose, onGuardar }) {
  const [f, setF] = useState({ ...o })
  return (
    <Modal title={titulo} onClose={onClose} width={420}>
      <div className="grupo-form">
        {tipo === 'modificador' && <label>Nombre<input className="input" maxLength={60} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} autoFocus /></label>}
        <label>Límite máximo<input className="input" type="number" min={1} max={50} value={f.maximo} onChange={(e) => setF({ ...f, maximo: e.target.value })} /></label>
        <small className="cfg-ayuda-texto">Cuántas veces se puede elegir este {tipo === 'modificador' ? 'modificador' : 'topping'} en un producto.</small>
        <label>{tipo === 'modificador' ? 'Precio' : 'Precio en este grupo (opcional)'}
          <input className="input" type="number" min={0} step="0.1" value={f.precio} placeholder={producto ? `Precio del topping: ${Number(producto.precio).toFixed(2)}` : '0.00'}
            onChange={(e) => setF({ ...f, precio: e.target.value })} /></label>
        <div className="cfg-acciones"><button className="btn secondary" onClick={onClose}>Cancelar</button><button className="btn" onClick={() => onGuardar(f)}>Guardar</button></div>
      </div>
    </Modal>
  )
}

function AgregarToppings({ d, empresaId, onClose, onAgregar }) {
  const [q, setQ] = useState('')
  const [sel, setSel] = useState([])
  const [nuevo, setNuevo] = useState(null)
  const [aviso, setAviso] = useState('')
  const [toppings, setToppings] = useState(() => d.productos.filter((p) => p.clase === 'topping'))
  const usados = new Set(d.opciones.map((o) => o.producto_id))
  const s = q.trim().toLowerCase()
  const lista = toppings.filter((p) => !usados.has(p.id) && (!s || p.nombre.toLowerCase().includes(s) || p.sku.toLowerCase().includes(s)))

  async function crear() {
    if (!nuevo.nombre.trim()) return setAviso('Escribe el nombre del topping.')
    if (nuevo.precio === '' || !(Number(nuevo.precio) >= 0)) return setAviso('Revisa el precio.')
    const sku = (nuevo.sku.trim() || skuSugerido(nuevo.nombre)).toUpperCase()
    const { data, error } = await supabase.from('productos').insert({ empresa_id: empresaId, nombre: nuevo.nombre.trim(), sku, precio: Number(nuevo.precio), clase: 'topping', tipo: 'simple' })
      .select('id, nombre, sku, precio, clase, categoria_id, imagenes, imagen_url').single()
    if (error) return setAviso(/duplicate|unique/i.test(error.message) ? 'Ese SKU ya existe.' : mensajeErrorReservas(error, 'crear el topping'))
    const cat = d.catalogoPrincipal
    if (cat) await supabase.from('producto_precios').upsert({ empresa_id: empresaId, producto_id: data.id, catalogo_id: cat, moneda: 'PEN', precio: Number(nuevo.precio), activo: true }, { onConflict: 'producto_id,catalogo_id,moneda' })
    setToppings((t) => [...t, data]); setSel((x) => [...x, data.id]); setNuevo(null); setAviso('')
  }

  return (
    <Modal title="Agregar topping" onClose={onClose} width={560}>
      <div className="grupo-modal">
      <div className="search-box grupo-buscar-ancho"><Search size={16} aria-hidden="true" /><input className="input" placeholder="Buscar toppings por nombre, sku" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar toppings" /></div>
      <div className="grupo-usar">
        {lista.map((p) => (
          <label key={p.id} className="reservas-check grupo-usar-item"><input type="checkbox" checked={sel.includes(p.id)} onChange={(e) => setSel(e.target.checked ? [...sel, p.id] : sel.filter((x) => x !== p.id))} />
            <Miniatura p={p} /><span><small><b>SKU</b> {p.sku}</small><strong>{p.nombre}</strong><small>{formatearSoles(p.precio)}</small></span></label>
        ))}
        {!lista.length && <p className="cfg-tenue">{toppings.length ? 'No hay más toppings para agregar.' : 'Aún no hay productos de tipo Topping.'}</p>}
      </div>
      {nuevo ? (
        <fieldset className="reservas-fieldset"><legend>Nuevo topping</legend>
          <div className="grid-3">
            <label>Nombre<input className="input" maxLength={70} value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} autoFocus /></label>
            <label>SKU<input className="input" maxLength={60} value={nuevo.sku} placeholder={skuSugerido(nuevo.nombre || 'topping')} onChange={(e) => setNuevo({ ...nuevo, sku: e.target.value })} /></label>
            <label>Precio<input className="input" type="number" min={0} step="0.1" value={nuevo.precio} onChange={(e) => setNuevo({ ...nuevo, precio: e.target.value })} /></label>
          </div>
          <div className="cfg-acciones"><button className="btn secondary" onClick={() => { setNuevo(null); setAviso('') }}>Cancelar</button><button className="btn" onClick={crear}>Crear topping</button></div>
        </fieldset>
      ) : <button className="btn secondary grupo-crear-nuevo" onClick={() => setNuevo({ nombre: '', sku: '', precio: '' })}><Plus size={15} /> Crear topping nuevo</button>}
      {aviso && <div className="aviso-error" role="alert">{aviso}</div>}
      <div className="grupo-modal-pie"><button className="btn secondary" onClick={onClose}>Cancelar</button>
        <button className="btn" disabled={!sel.length} onClick={() => onAgregar(sel)}>Agregar {sel.length || ''}</button></div>
      </div>
    </Modal>
  )
}

// ---------- Productos asociados ----------
function FiltroCategorias({ d, cat, sub, setCat, setSub }) {
  const raices = d.categorias.filter((c) => !c.padre_id)
  const subs = cat ? d.categorias.filter((c) => c.padre_id === cat) : []
  return <>
    <label className="grupo-filtro">Categoría<select className="input" value={cat} onChange={(e) => { setCat(e.target.value); setSub('') }}>
      <option value="">Todos</option>{raices.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
    <label className="grupo-filtro">Subcategoría<select className="input" value={sub} disabled={!subs.length} onChange={(e) => setSub(e.target.value)}>
      <option value="">Todos</option>{subs.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
  </>
}

function filtrar(productos, categorias, { q, cat, sub }) {
  const padre = Object.fromEntries(categorias.map((c) => [c.id, c.padre_id]))
  const s = q.trim().toLowerCase()
  return productos.filter((p) => (!s || p.nombre.toLowerCase().includes(s) || p.sku.toLowerCase().includes(s))
    && (!cat || p.categoria_id === cat || padre[p.categoria_id] === cat) && (!sub || p.categoria_id === sub))
}

function VistaAsociados({ d, vendibles, asociados, onAsociar, onDesasociar }) {
  const [q, setQ] = useState(''); const [cat, setCat] = useState(''); const [sub, setSub] = useState('')
  const [n, setN] = useState(1)
  const [quitar, setQuitar] = useState(null) // modo desasociar: { productos: [], categorias: [] }
  const lista = filtrar(vendibles.filter((p) => asociados.includes(p.id)), d.categorias, { q, cat, sub })
  const total = totalPaginas(lista)
  const nombreCat = (cid) => { const c = d.categorias.find((x) => x.id === cid); const p = c?.padre_id && d.categorias.find((x) => x.id === c.padre_id); return p ? `${p.nombre} › ${c.nombre}` : c?.nombre }
  useEffect(() => { setN(1) }, [q, cat, sub])
  const alternar = (k, v) => setQuitar((x) => ({ ...x, [k]: x[k].includes(v) ? x[k].filter((y) => y !== v) : [...x[k], v] }))
  const nQuitar = quitar ? quitar.productos.length + quitar.categorias.length : 0

  return (
    <>
      <div className="grupo-principal-cab"><h3>Productos asociados <span className="grupo-contador"><Package size={15} /> {asociados.length}</span></h3>
        <span className="cfg-acciones">
          {quitar ? <>
            <button className="btn secondary" onClick={() => setQuitar(null)}>Cancelar</button>
            <button className="btn cita-btn-peligro" disabled={!nQuitar} onClick={async () => { await onDesasociar(quitar.productos, quitar.categorias); setQuitar(null) }}>Desasociar {nQuitar || ''}</button>
          </> : <>
            <button className="icono-boton cfg-boton-borde grupo-desasociar" aria-label="Desasociar productos" title="Desasociar productos" disabled={!asociados.length} onClick={() => setQuitar({ productos: [], categorias: [] })}><Unlink size={17} /></button>
            <button className="btn" onClick={onAsociar}>Asociar productos</button>
          </>}
        </span>
      </div>
      {quitar && <p className="cfg-ayuda-texto">Elige los productos o categorías que quieres desasociar.</p>}
      {d.categoriaIds.length > 0 && (
        <div className="grupo-chips"><small>Asociado por categoría (incluye productos nuevos):</small>
          {d.categoriaIds.map((cid) => (
            <button key={cid} className={`chip ${quitar?.categorias.includes(cid) ? 'chip-quitar' : ''}`} disabled={!quitar} aria-pressed={quitar ? quitar.categorias.includes(cid) : undefined}
              onClick={() => alternar('categorias', cid)}>{nombreCat(cid)}{quitar && <X size={12} />}</button>
          ))}
        </div>
      )}
      <div className="grupo-filtros">
        <div className="search-box"><Search size={16} aria-hidden="true" /><input className="input" placeholder="Buscar el producto por nombre o SKU" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar producto" /></div>
        <FiltroCategorias d={d} cat={cat} sub={sub} setCat={setCat} setSub={setSub} />
      </div>
      {!lista.length && <p className="cfg-tenue">{asociados.length ? 'Ningún producto coincide.' : 'Este grupo aún no tiene productos. Usa «Asociar productos».'}</p>}
      <div className="grupo-productos">
        {pagina(lista, n).map((p) => {
          const origen = origenAsociacion(p, d.categorias, d.productoIds, d.categoriaIds)
          const porCategoria = origen !== 'producto'
          const marcado = quitar?.productos.includes(p.id)
          return (
            <label key={p.id} className={`grupo-producto ${marcado ? 'marcado' : ''}`} title={porCategoria && quitar ? `Asociado por la categoría ${origen}: desasocia la categoría` : undefined}>
              {quitar && <input type="checkbox" checked={!!marcado} disabled={porCategoria} onChange={() => alternar('productos', p.id)} />}
              <Miniatura p={p} />
              <span><small><b>SKU</b> {p.sku}</small><strong>{p.nombre}</strong>{porCategoria && <small>Por categoría: {origen}</small>}</span>
            </label>
          )
        })}
      </div>
      <Paginacion n={n} total={total} setN={setN} />
    </>
  )
}

function VistaAsociar({ d, vendibles, asociados, onCancelar, onAsociar }) {
  const [tab, setTab] = useState('categorias')
  const [q, setQ] = useState('')
  const [abiertas, setAbiertas] = useState({})
  const [cats, setCats] = useState([])
  const [prods, setProds] = useState([])
  const [n, setN] = useState(1)
  const [ocupado, setOcupado] = useState(false)
  const yaCats = new Set(d.categoriaIds)
  const raices = d.categorias.filter((c) => !c.padre_id)
  const hijos = (cid) => d.categorias.filter((c) => c.padre_id === cid)
  const contar = useMemo(() => {
    const m = {}
    for (const p of vendibles) {
      if (!p.categoria_id) continue
      m[p.categoria_id] = (m[p.categoria_id] || 0) + 1
      const padre = d.categorias.find((c) => c.id === p.categoria_id)?.padre_id
      if (padre) m[padre] = (m[padre] || 0) + 1
    }
    return m
  }, [vendibles, d.categorias])
  const nuevos = productosAsociados(vendibles, d.categorias, prods, cats).filter((pid) => !asociados.includes(pid))
  const s = q.trim().toLowerCase()
  const visiblesCat = raices.filter((c) => !s || c.nombre.toLowerCase().includes(s) || hijos(c.id).some((h) => h.nombre.toLowerCase().includes(s)))
  const listaProd = filtrar(vendibles.filter((p) => !asociados.includes(p.id)), d.categorias, { q, cat: '', sub: '' })
  useEffect(() => { setN(1) }, [q, tab])
  const alternarCat = (cid) => setCats((x) => {
    if (x.includes(cid)) return x.filter((y) => y !== cid)
    const sinHijos = x.filter((y) => !hijos(cid).some((h) => h.id === y))
    return [...sinHijos, cid]
  })
  const padreElegido = (c) => c.padre_id && (cats.includes(c.padre_id) || yaCats.has(c.padre_id))

  return (
    <>
      <div className="grupo-principal-cab"><h3>Asociar productos <span className="grupo-contador"><Package size={15} /> {nuevos.length}</span></h3>
        <span className="cfg-acciones"><button className="btn secondary" onClick={onCancelar}>Cancelar</button>
          <button className="btn" disabled={(!cats.length && !prods.length) || ocupado} onClick={async () => { setOcupado(true); await onAsociar(prods, cats); setOcupado(false) }}>{ocupado ? 'Asociando…' : 'Asociar productos'}</button></span>
      </div>
      <div className="tabs-simple grupo-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'categorias'} className={tab === 'categorias' ? 'activo' : ''} onClick={() => setTab('categorias')}>Categorías</button>
        <button role="tab" aria-selected={tab === 'productos'} className={tab === 'productos' ? 'activo' : ''} onClick={() => setTab('productos')}>Productos</button>
      </div>
      <div className="search-box grupo-buscar-ancho"><Search size={16} aria-hidden="true" />
        <input className="input" placeholder={tab === 'categorias' ? 'Buscar por nombre de categoría o subcategoría' : 'Buscar producto por nombre o SKU'} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar" /></div>
      {tab === 'categorias' ? (
        <div className="grupo-categorias">
          {visiblesCat.map((c) => {
            const ya = yaCats.has(c.id)
            const abierta = abiertas[c.id] || (s && hijos(c.id).some((h) => h.nombre.toLowerCase().includes(s)))
            return (
              <div key={c.id} className={`grupo-categoria ${cats.includes(c.id) ? 'marcada' : ''}`}>
                <div className="grupo-categoria-cab">
                  <label className="reservas-check"><input type="checkbox" checked={ya || cats.includes(c.id)} disabled={ya} onChange={() => alternarCat(c.id)} />
                    <span><strong>{c.nombre}</strong><small>{contar[c.id] || 0} productos{ya ? ' · ya asociada' : ''}</small></span></label>
                  {hijos(c.id).length > 0 && <button className="icono-boton" aria-label={abierta ? 'Ocultar subcategorías' : 'Ver subcategorías'} aria-expanded={!!abierta}
                    onClick={() => setAbiertas({ ...abiertas, [c.id]: !abiertas[c.id] })}>{abierta ? <ChevronDown size={18} /> : <ChevronRight size={18} />}</button>}
                </div>
                {abierta && <div className="grupo-subcats">{hijos(c.id).map((h) => {
                  const marcada = cats.includes(h.id) || yaCats.has(h.id) || padreElegido(h)
                  return <button key={h.id} className={`chip ${marcada ? 'chip-active' : ''}`} aria-pressed={marcada} disabled={yaCats.has(h.id) || padreElegido(h)}
                    onClick={() => alternarCat(h.id)}>{h.nombre}({contar[h.id] || 0})</button>
                })}</div>}
              </div>
            )
          })}
          {!visiblesCat.length && <p className="cfg-tenue">No hay categorías que coincidan.</p>}
        </div>
      ) : (
        <>
          <div className="grupo-productos">
            {pagina(listaProd, n).map((p) => {
              const porCat = productosAsociados([p], d.categorias, [], cats).length > 0
              return (
                <label key={p.id} className={`grupo-producto ${prods.includes(p.id) || porCat ? 'marcado' : ''}`}>
                  <input type="checkbox" checked={prods.includes(p.id) || porCat} disabled={porCat} onChange={(e) => setProds(e.target.checked ? [...prods, p.id] : prods.filter((x) => x !== p.id))} />
                  <Miniatura p={p} /><span><small><b>SKU</b> {p.sku}</small><strong>{p.nombre}</strong></span>
                </label>
              )
            })}
          </div>
          {!listaProd.length && <p className="cfg-tenue">No hay productos por asociar.</p>}
          <Paginacion n={n} total={totalPaginas(listaProd)} setN={setN} />
        </>
      )}
    </>
  )
}
