// Crear / editar producto a pantalla completa, como IDPOS ("Agrega tu producto"): pasos a la izquierda,
// Descartar y Guardar arriba. Pasos disponibles: General (con opciones avanzadas) y Precio por catálogo.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ImagePlus, X, Minus, Plus, ChevronDown, ChevronUp, Trash2, ExternalLink } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useEmpresa } from '../lib/EmpresaContext'
import { Interruptor } from './config/comun'
import { formatearSoles, mensajeErrorReservas, textoDuracion } from '../lib/reservas'
import { skuSugerido } from '../lib/ventas'
import { ubicacion } from '../lib/catalogoVentas'
import { impuestosPorDefecto, tasasDe, desgloseLinea } from '../lib/impuestosVenta'
import { valorImpuesto } from '../lib/configuracion'
import Modal from '../components/Modal'
import FormGrupoOpciones from '../components/FormGrupoOpciones'
import { TIPOS_GRUPO, reglasCortas, nombreOpcion, precioOpcion } from '../lib/gruposOpciones'
import { CLASES, LIMITES, DETRACCIONES, validarEditor, filaProducto, precioFinal, OPCIONES_CREAR } from '../lib/productosIdpos'

const PASOS = [['general', 'General'], ['precio', 'Precio'], ['toppings', 'Toppings', 'topping'], ['modificadores', 'Modificadores', 'modificador']]
// Toppings y combos no llevan grupos de opciones
const pasosDe = (f) => PASOS.filter(([, , g]) => !g || !['topping', 'combo'].includes(f.clase))
const MAX_IMAGEN = 8 * 1024 * 1024

const VACIO = {
  nombre: '', sku: '', alias: '', marca: '', descripcion: '', tipo: 'simple', clase: 'producto', activo: true, categoria: '', subcategoria: '',
  codigo_barras: '', codigo_sunat: '', detraccion: '', tags: [], impuestos_personalizados: false, afecto_igv: true, igv_id: '', impuestos: [],
  id_externo: '', costo: '', max_por_orden: 100, politica_inventario: 'continue', precio_editable: false, capacidad: 1, unidad_codigo: 'NIU',
  exportacion_servicio: false, tiempo_preparacion: 10, imagenes: [], descripciones_extra: [], duracion_min: '', reservable: false, precios: [],
}

export default function ProductoEditor() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const navegar = useNavigate()
  const { empresaActual } = useEmpresa()
  const [ctx, setCtx] = useState(null)
  const [f, setF] = useState(null)
  const [paso, setPaso] = useState('general')
  const [avanzadas, setAvanzadas] = useState(false)
  const [aviso, setAviso] = useState(''); const [ocupado, setOcupado] = useState(false)
  const inicial = useRef('')
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))

  useEffect(() => {
    if (!empresaActual) return
    const e = empresaActual.id
    ;(async () => {
      const [c, i, u, k, s, p, pr, gr, go, pg, tp, gc] = await Promise.all([
        supabase.from('categorias').select('*').eq('empresa_id', e),
        supabase.from('impuestos').select('*').eq('empresa_id', e).order('orden'),
        supabase.from('empresa_unidades').select('codigo, activa, unidades_medida(nombre, simbolo, orden)').eq('empresa_id', e),
        supabase.from('catalogos').select('id, nombre, activo, creado_en').eq('empresa_id', e).order('creado_en'),
        supabase.from('codigos_producto_sunat').select('*').order('descripcion'),
        id ? supabase.from('productos').select('*').eq('id', id).maybeSingle() : Promise.resolve({ data: null }),
        id ? supabase.from('producto_precios').select('*').eq('producto_id', id) : Promise.resolve({ data: [] }),
        supabase.from('grupos_opciones').select('*').eq('empresa_id', e).in('tipo', ['topping', 'modificador']).order('nombre'),
        supabase.from('grupo_opcion_items').select('*').eq('empresa_id', e).order('orden'),
        id ? supabase.from('producto_grupos').select('grupo_id, orden').eq('producto_id', id).order('orden') : Promise.resolve({ data: [] }),
        supabase.from('productos').select('id, nombre, sku, precio').eq('empresa_id', e).eq('clase', 'topping').is('eliminado_en', null).order('nombre'),
        supabase.from('grupo_categorias').select('grupo_id, categoria_id').eq('empresa_id', e),
      ])
      const err = c.error || i.error || k.error || p.error
      if (err) { setAviso(mensajeErrorReservas(err, 'cargar el producto')); setCtx({ cats: [], impuestos: [], unidades: [], catalogos: [], sunat: [] }); return }
      if (id && !p.data) { setAviso('No encontramos este producto.'); setCtx({ cats: [], impuestos: [], unidades: [], catalogos: [], sunat: [] }); return }
      const unidades = (u.data || []).map((x) => ({ codigo: x.codigo, activa: x.activa, ...x.unidades_medida })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
      const grupos = (gr.data || []).map((g) => ({ ...g, opciones: (go.data || []).filter((o) => o.grupo_id === g.id) }))
      const nuevo = { cats: c.data, impuestos: i.data, unidades, catalogos: k.data, sunat: s.data || [], grupos, toppings: tp.data || [], grupoCategorias: gc.data || [] }
      setCtx(nuevo)
      const prod = p.data
      const precios = k.data.filter((x) => x.activo || pr.data.some((y) => y.catalogo_id === x.id)).map((cat, n) => {
        const x = pr.data.find((y) => y.catalogo_id === cat.id && y.moneda === 'PEN')
        return { catalogo_id: cat.id, nombre: cat.nombre, activo: x ? x.activo : !prod && n === 0, precio: x ? String(x.precio) : '', descuento: x ? String(x.descuento) : '0', existe: Boolean(x) }
      })
      let base
      if (prod) {
        const ub = ubicacion(prod.categoria_id, c.data)
        base = { ...VACIO, ...prod, categoria: ub.categoria?.id || '', subcategoria: ub.subcategoria?.id || '',
          alias: prod.alias || '', marca: prod.marca || '', descripcion: prod.descripcion || '', codigo_barras: prod.codigo_barras || '',
          codigo_sunat: prod.codigo_sunat || '', detraccion: prod.detraccion || '', id_externo: prod.id_externo || '', igv_id: prod.igv_id || '',
          costo: prod.costo ?? '', duracion_min: prod.duracion_min || '', imagenes: prod.imagenes?.length ? prod.imagenes : prod.imagen_url ? [prod.imagen_url] : [], precios }
      } else {
        const tipo = OPCIONES_CREAR.some((o) => o.tipo === params.get('tipo')) ? params.get('tipo') : 'simple'
        base = { ...VACIO, tipo, clase: tipo === 'combo' ? 'combo' : 'producto', impuestos: impuestosPorDefecto(i.data || []), precios }
      }
      base.impuestosPorDefecto = impuestosPorDefecto(i.data || [])
      const asignados = (pg.data || []).map((x) => grupos.find((g) => g.id === x.grupo_id)).filter(Boolean)
      base.grupos = { topping: asignados.filter((g) => g.tipo === 'topping').map((g) => g.id), modificador: asignados.filter((g) => g.tipo === 'modificador').map((g) => g.id) }
      inicial.current = JSON.stringify(base)
      setF(base)
    })()
  }, [empresaActual, id, params])

  const raices = useMemo(() => (ctx?.cats || []).filter((c) => !c.padre_id).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')), [ctx])
  const subsDe = (pid) => (ctx?.cats || []).filter((c) => c.padre_id === pid).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))

  if (!ctx || !f) return <div className="prod-pagina"><p className="pagina-sub">{aviso || 'Cargando…'}</p></div>

  const cambiado = JSON.stringify(f) !== inicial.current
  function descartar() {
    if (cambiado && !window.confirm('¿Descartar los cambios sin guardar?')) return
    navegar('/ventas/productos')
  }

  async function guardar() {
    const err = validarEditor(f)
    if (err) { setAviso(err.mensaje); setPaso(err.paso); if (err.paso === 'general' && /máxima|unidad|preparación|costo|servicio|descripción/i.test(err.mensaje)) setAvanzadas(true); return }
    setOcupado(true); setAviso('')
    const fila = filaProducto(f)
    const principal = f.precios.find((x) => x.activo)
    fila.precio = precioFinal(principal)
    let productoId = f.id
    const r = productoId ? await supabase.from('productos').update(fila).eq('id', productoId)
      : await supabase.from('productos').insert({ ...fila, empresa_id: empresaActual.id }).select('id').single()
    if (r.error) { setOcupado(false); return setAviso(/sku/i.test(r.error.message) && /duplicate|unique/i.test(r.error.message) ? 'Ese SKU ya existe en otro producto.' : mensajeErrorReservas(r.error, 'guardar el producto')) }
    if (!productoId) productoId = r.data.id
    const precios = f.precios.filter((x) => x.activo || x.existe).map((x) => ({
      empresa_id: empresaActual.id, producto_id: productoId, catalogo_id: x.catalogo_id, moneda: 'PEN',
      precio: Number(x.precio) || 0, descuento: Number(x.descuento) || 0, activo: x.activo,
    }))
    const rp = await supabase.from('producto_precios').upsert(precios, { onConflict: 'producto_id,catalogo_id,moneda' })
    if (rp.error) { setOcupado(false); return setAviso(mensajeErrorReservas(rp.error, 'guardar los precios')) }
    const original = JSON.parse(inicial.current).grupos
    for (const t of ['topping', 'modificador']) {
      const lista = ['topping', 'combo'].includes(f.clase) ? [] : f.grupos[t]
      if (JSON.stringify(lista) === JSON.stringify(original[t]) && f.id) continue
      if (!lista.length && !original[t].length) continue
      const rg = await supabase.rpc('asignar_grupos_producto', { p_producto: productoId, p_tipo: t, p_grupos: lista })
      if (rg.error) { setOcupado(false); setPaso(t === 'topping' ? 'toppings' : 'modificadores'); return setAviso(mensajeErrorReservas(rg.error, 'guardar los grupos')) }
    }
    setOcupado(false)
    navegar('/ventas/productos', { replace: true })
  }

  const etiquetaTipo = OPCIONES_CREAR.find((o) => o.tipo === f.tipo)?.titulo || 'Producto'
  return (
    <div className="prod-pagina prod-editor">
      <header className="prod-editor-cabecera">
        <button className="icono-boton" aria-label="Volver a productos" onClick={descartar}><ArrowLeft size={18} /></button>
        <div><small>{etiquetaTipo}</small><h2>{f.nombre.trim() || (f.id ? 'Producto' : 'Agrega tu producto')}</h2></div>
        <span className="cfg-acciones">
          <button className="btn secondary" onClick={descartar} disabled={ocupado}>Descartar</button>
          <button className="btn" onClick={guardar} disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar'}</button>
        </span>
      </header>
      {aviso && <div className="aviso-error" role="alert">{aviso}</div>}
      <div className="prod-editor-cuerpo">
        <nav className="prod-pasos" aria-label="Pasos">
          {pasosDe(f).map(([pid, n], i) => (
            <button key={pid} className={paso === pid ? 'activo' : ''} aria-current={paso === pid ? 'step' : undefined} onClick={() => setPaso(pid)}>
              <span className="prod-paso-num">{i + 1}</span>{n}</button>
          ))}
        </nav>
        <div className="prod-editor-contenido">
          {paso === 'general' && <PasoGeneral f={f} set={set} setF={setF} ctx={ctx} raices={raices} subsDe={subsDe} avanzadas={avanzadas} setAvanzadas={setAvanzadas} empresaId={empresaActual.id} setAviso={setAviso} />}
          {paso === 'precio' && <PasoPrecio f={f} setF={setF} ctx={ctx} />}
          {(paso === 'toppings' || paso === 'modificadores') && pasosDe(f).some(([x]) => x === paso) && <PasoGrupos tipo={paso === 'toppings' ? 'topping' : 'modificador'} f={f} setF={setF} ctx={ctx} setCtx={setCtx} empresaId={empresaActual.id} />}
          <NavegacionPasos pasos={pasosDe(f)} paso={paso} setPaso={setPaso} />
        </div>
      </div>
    </div>
  )
}

function NavegacionPasos({ pasos, paso, setPaso }) {
  const i = Math.max(0, pasos.findIndex(([p]) => p === paso))
  return (
    <div className="prod-editor-navegacion">
      {i > 0 && <button className="btn secondary" onClick={() => setPaso(pasos[i - 1][0])}>Anterior</button>}
      {i < pasos.length - 1 && <button className="btn secondary" onClick={() => setPaso(pasos[i + 1][0])}>Siguiente</button>}
    </div>
  )
}

function PasoGrupos({ tipo, f, setF, ctx, setCtx, empresaId }) {
  const t = TIPOS_GRUPO[tipo]
  const [form, setForm] = useState(null)
  const [usar, setUsar] = useState(false)
  const ids = f.grupos[tipo]
  const grupo = (gid) => ctx.grupos.find((g) => g.id === gid)
  const poner = (lista) => setF((x) => ({ ...x, grupos: { ...x.grupos, [tipo]: lista } }))
  const mover = (i, d) => { const a = [...ids]; [a[i], a[i + d]] = [a[i + d], a[i]]; poner(a) }
  // Grupos que llegan por la categoría o subcategoría del producto
  const catIds = [f.subcategoria, f.categoria].filter(Boolean)
  const heredados = (ctx.grupoCategorias || []).filter((x) => catIds.includes(x.categoria_id)).map((x) => ({ g: grupo(x.grupo_id), cat: ctx.cats.find((c) => c.id === x.categoria_id)?.nombre }))
    .filter((x) => x.g && x.g.tipo === tipo && !ids.includes(x.g.id)).filter((x, i, a) => a.findIndex((y) => y.g.id === x.g.id) === i)
  async function recargarGrupo(gid, agregar) {
    const [g, o] = await Promise.all([
      supabase.from('grupos_opciones').select('*').eq('id', gid).single(),
      supabase.from('grupo_opcion_items').select('*').eq('grupo_id', gid).order('orden'),
    ])
    if (g.data) setCtx((c) => ({ ...c, grupos: [...c.grupos.filter((x) => x.id !== gid), { ...g.data, opciones: o.data || [] }] }))
    if (agregar && !ids.includes(gid)) poner([...ids, gid])
  }
  return (
    <section className="prod-seccion">
      <h3>{tipo === 'topping' ? 'Toppings' : 'Modificadores'} <small className="cfg-tenue">(opcional)</small></h3>
      <p className="pagina-sub">{tipo === 'topping' ? 'Grupos de opciones que se agregan al producto, como ingredientes o adiciones.' : 'Grupos de opciones que alteran la composición del plato.'}</p>
      {!ids.length && !heredados.length && <p className="cfg-tenue">Este producto no tiene {tipo === 'topping' ? 'toppings' : 'modificadores'}.</p>}
      {heredados.length > 0 && (
        <div className="grupo-asignados">
          {heredados.map(({ g, cat }) => (
            <div key={g.id} className="grupo-asignado heredado">
              <span className="grupo-asignado-info"><strong>{g.nombre}</strong>
                <small>{reglasCortas(g)} · por la categoría {cat} · {g.opciones.length ? g.opciones.map((o) => nombreOpcion(o, ctx.toppings)).join(', ') : 'sin opciones'}</small></span>
              <a className="icono-boton" href={`/ventas/productos/grupos/${t.ruta}/${g.id}`} target="_blank" rel="noreferrer" aria-label={`Abrir ${g.nombre}`}><ExternalLink size={15} /></a>
            </div>
          ))}
        </div>
      )}
      <div className="grupo-asignados">
        {ids.map((gid, i) => {
          const g = grupo(gid)
          if (!g) return null
          return (
            <div key={gid} className="grupo-asignado">
              <span className="grupo-orden">
                <button type="button" className="icono-boton" aria-label="Subir" disabled={i === 0} onClick={() => mover(i, -1)}><ChevronUp size={14} /></button>
                <button type="button" className="icono-boton" aria-label="Bajar" disabled={i === ids.length - 1} onClick={() => mover(i, 1)}><ChevronDown size={14} /></button>
              </span>
              <span className="grupo-asignado-info">
                <strong>{g.nombre}{!g.activo && <span className="chip-mini">inactivo</span>}</strong>
                <small>{reglasCortas(g)} · {g.opciones.length ? g.opciones.map((o) => `${nombreOpcion(o, ctx.toppings)} ${formatearSoles(precioOpcion(o, ctx.toppings))}`).join(', ') : `sin ${tipo === 'topping' ? 'toppings' : 'modificadores'}: agrégalos en el grupo`}</small>
              </span>
              <a className="icono-boton" href={`/ventas/productos/grupos/${t.ruta}/${g.id}`} target="_blank" rel="noreferrer" aria-label={`Configurar ${g.nombre} en otra pestaña`} title="Configurar el grupo"><ExternalLink size={15} /></a>
              <button type="button" className="icono-boton" aria-label={`Quitar ${g.nombre}`} onClick={() => poner(ids.filter((x) => x !== gid))}><X size={15} /></button>
            </div>
          )
        })}
      </div>
      <div className="cfg-acciones grupo-botones">
        <button type="button" className="btn secondary" onClick={() => setForm({})}><Plus size={15} /> Agrega un {t.singular}</button>
        <button type="button" className="btn secondary" onClick={() => setUsar(true)} disabled={!ctx.grupos.some((g) => g.tipo === tipo && !ids.includes(g.id))}>Usar grupos de otros productos</button>
      </div>
      {form && <FormGrupoOpciones tipo={tipo} empresaId={empresaId} grupo={null}
        onClose={() => setForm(null)} onGuardado={(gid) => { setForm(null); recargarGrupo(gid, true) }} />}
      {usar && <UsarGrupos tipo={tipo} grupos={ctx.grupos.filter((g) => g.tipo === tipo && !ids.includes(g.id))} toppings={ctx.toppings}
        onClose={() => setUsar(false)} onElegir={(sel) => { poner([...ids, ...sel]); setUsar(false) }} />}
    </section>
  )
}

function UsarGrupos({ tipo, grupos, toppings, onClose, onElegir }) {
  const [sel, setSel] = useState([])
  const [q, setQ] = useState('')
  const lista = grupos.filter((g) => !q.trim() || g.nombre.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <Modal title={`Usar ${TIPOS_GRUPO[tipo].titulo.toLowerCase()} existentes`} onClose={onClose} width={520}>
      <div className="grupo-modal">
      <input className="input" placeholder="Busca un grupo" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar grupo" />
      <div className="grupo-usar">
        {lista.map((g) => (
          <label key={g.id} className="reservas-check grupo-usar-item"><input type="checkbox" checked={sel.includes(g.id)}
            onChange={(e) => setSel(e.target.checked ? [...sel, g.id] : sel.filter((x) => x !== g.id))} />
            <span><strong>{g.nombre}</strong><small>{reglasCortas(g)} · {g.opciones.map((o) => nombreOpcion(o, toppings)).join(', ') || 'sin opciones'}</small></span></label>
        ))}
        {!lista.length && <p className="cfg-tenue">No hay grupos que coincidan.</p>}
      </div>
      <div className="grupo-modal-pie"><button className="btn secondary" onClick={onClose}>Cancelar</button>
        <button className="btn" disabled={!sel.length} onClick={() => onElegir(sel)}>Agregar {sel.length || ''}</button></div>
      </div>
    </Modal>
  )
}

function Contador({ valor, max }) {
  return <small className="prod-contador-texto">{valor.length}/{max}</small>
}

function PasoGeneral({ f, set, setF, ctx, raices, subsDe, avanzadas, setAvanzadas, empresaId, setAviso }) {
  const [tag, setTag] = useState('')
  const [subiendo, setSubiendo] = useState(false)
  const [buscaSunat, setBuscaSunat] = useState('')
  const archivo = useRef(null)
  const subs = f.categoria ? subsDe(f.categoria) : []
  const igvs = ctx.impuestos.filter((i) => i.tipo === 'igv' && (i.activo || i.id === f.igv_id))
  const extras = ctx.impuestos.filter((i) => i.tipo !== 'igv' && (i.activo || f.impuestos.includes(i.id)))
  const sunatSel = ctx.sunat.find((s) => s.codigo === f.codigo_sunat)
  const qs = buscaSunat.trim().toLowerCase()
  const sunatLista = qs ? ctx.sunat.filter((s) => s.descripcion.toLowerCase().includes(qs) || s.codigo.includes(qs) || (s.rubro || '').toLowerCase().includes(qs)).slice(0, 8) : []

  function agregarTag() {
    const t = tag.trim()
    if (t && !f.tags.includes(t)) set('tags', [...f.tags, t])
    setTag('')
  }
  function alternarImp(i) {
    let lista = f.impuestos.includes(i.id) ? f.impuestos.filter((x) => x !== i.id) : [...f.impuestos, i.id]
    if (i.tipo === 'rc' && lista.includes(i.id)) lista = lista.filter((x) => x === i.id || ctx.impuestos.find((y) => y.id === x)?.tipo !== 'rc')
    set('impuestos', lista)
  }
  async function subirImagenes(files) {
    setSubiendo(true); setAviso('')
    const nuevas = []
    for (const file of files) {
      if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) { setAviso('Solo se aceptan imágenes PNG, JPG o WEBP.'); continue }
      if (file.size > MAX_IMAGEN) { setAviso(`${file.name} pesa más de 8 MB.`); continue }
      const dim = await medir(file)
      if (dim.w < 200 || dim.h < 200) { setAviso(`${file.name} mide ${dim.w}×${dim.h} px; el mínimo es 200×200 px.`); continue }
      const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
      const ruta = `${empresaId}/${crypto.randomUUID()}.${ext}`
      const { error } = await supabase.storage.from('productos').upload(ruta, file, { contentType: file.type, upsert: false })
      if (error) { setAviso(mensajeErrorReservas(error, 'subir la imagen')); continue }
      nuevas.push(supabase.storage.from('productos').getPublicUrl(ruta).data.publicUrl)
    }
    setSubiendo(false)
    if (nuevas.length) setF((x) => ({ ...x, imagenes: [...x.imagenes, ...nuevas] }))
  }
  const mover = (i, d) => setF((x) => { const a = [...x.imagenes]; [a[i], a[i + d]] = [a[i + d], a[i]]; return { ...x, imagenes: a } })

  return (
    <section className="prod-seccion">
      <h3>General</h3>
      <div className="grid-2">
        <label>Tipo<select className="input" value={f.clase} disabled={f.tipo === 'combo'} onChange={(e) => set('clase', e.target.value)}>
          {f.tipo === 'combo' ? <option value="combo">Combo</option> : CLASES.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
        <label className="prod-interruptor-campo">Disponible<span><Interruptor valor={f.activo} onCambio={(v) => set('activo', v)} etiqueta="Disponible" /> {f.activo ? 'Se puede vender' : 'No se muestra en la venta'}</span></label>
      </div>

      <div className="prod-imagenes">
        <span className="prod-etiqueta">Imágenes <small>(mín. 200×200 px, máx. 8 MB; la primera es la principal)</small></span>
        <div className="prod-imagenes-lista">
          {f.imagenes.map((url, i) => (
            <figure key={url} className="prod-imagen">
              <img src={url} alt={`Imagen ${i + 1}`} />
              {i === 0 && <span className="prod-imagen-principal">Principal</span>}
              <span className="prod-imagen-acciones">
                {i > 0 && <button type="button" aria-label="Mover a la izquierda" onClick={() => mover(i, -1)}>‹</button>}
                {i < f.imagenes.length - 1 && <button type="button" aria-label="Mover a la derecha" onClick={() => mover(i, 1)}>›</button>}
                <button type="button" aria-label="Quitar imagen" onClick={() => set('imagenes', f.imagenes.filter((x) => x !== url))}><X size={13} /></button>
              </span>
            </figure>
          ))}
          <button type="button" className="prod-imagen-agregar" disabled={subiendo} onClick={() => archivo.current?.click()}>
            <ImagePlus size={22} />{subiendo ? 'Subiendo…' : 'Agregar'}</button>
          <input ref={archivo} type="file" hidden multiple accept="image/png,image/jpeg,image/webp" onChange={(e) => { subirImagenes([...e.target.files]); e.target.value = '' }} />
        </div>
      </div>

      <div className="grid-2">
        <label>Categoría<select className="input" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value, subcategoria: '' })}>
          <option value="">Sin categoría</option>{raices.filter((c) => c.activo || c.id === f.categoria).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
        <label>Subcategoría<select className="input" value={f.subcategoria} disabled={!subs.length} onChange={(e) => set('subcategoria', e.target.value)}>
          <option value="">Ninguna</option>{subs.filter((c) => c.activo || c.id === f.subcategoria).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
      </div>
      <label>Nombre<input className="input" maxLength={LIMITES.nombre} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value, sku: f.id || f.skuTocado ? f.sku : skuSugerido(e.target.value) })} />
        <Contador valor={f.nombre} max={LIMITES.nombre} /></label>
      <div className="grid-2">
        <label>SKU<input className="input" maxLength={LIMITES.sku} value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value.toUpperCase().replace(/\s/g, '-'), skuTocado: true })} />
          <Contador valor={f.sku} max={LIMITES.sku} /></label>
        <label>Código de barras<input className="input" maxLength={LIMITES.codigo_barras} value={f.codigo_barras} onChange={(e) => set('codigo_barras', e.target.value)} />
          <Contador valor={f.codigo_barras} max={LIMITES.codigo_barras} /></label>
      </div>
      <label>Descripción<textarea className="input" rows={3} maxLength={LIMITES.descripcion} value={f.descripcion} onChange={(e) => set('descripcion', e.target.value)} />
        <Contador valor={f.descripcion} max={LIMITES.descripcion} /></label>
      <div className="grid-2">
        <label>Marca<input className="input" maxLength={LIMITES.marca} value={f.marca} onChange={(e) => set('marca', e.target.value)} /></label>
        <label>Tags<span className="prod-tags">
          {f.tags.map((t) => <span key={t} className="chip">{t}<button type="button" aria-label={`Quitar ${t}`} onClick={() => set('tags', f.tags.filter((x) => x !== t))}><X size={12} /></button></span>)}
          <input className="input" placeholder="Escribe y presiona Enter" value={tag} onChange={(e) => setTag(e.target.value)} onBlur={agregarTag}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); agregarTag() } }} /></span></label>
      </div>

      <div className="prod-bloque">
        <label className="prod-interruptor-campo">Personalizar impuestos<span><Interruptor valor={f.impuestos_personalizados} onCambio={(v) => set('impuestos_personalizados', v)} etiqueta="Personalizar impuestos" />
          {f.impuestos_personalizados ? 'Este producto usa sus propios impuestos' : 'Usa los impuestos predeterminados de la empresa'}</span></label>
        {f.impuestos_personalizados && <>
          <label>IGV<select className="input" value={f.afecto_igv ? f.igv_id || 'pred' : 'exo'} onChange={(e) => {
            const v = e.target.value
            setF({ ...f, afecto_igv: v !== 'exo', igv_id: v === 'exo' || v === 'pred' ? '' : v })
          }}>
            <option value="pred">IGV predeterminado ({tasasDe({ afecto_igv: true, impuestos: [] }, ctx.impuestos).igv}%)</option>
            {igvs.map((i) => <option key={i.id} value={i.id}>{i.nombre} ({valorImpuesto(i)})</option>)}
            <option value="exo">Exonerado / inafecto</option>
          </select></label>
          <div className="cfg-chips">{extras.map((i) => (
            <button key={i.id} type="button" className={`chip ${f.impuestos.includes(i.id) ? 'chip-active' : ''}`} aria-pressed={f.impuestos.includes(i.id)} onClick={() => alternarImp(i)}>
              {i.nombre} · {valorImpuesto(i)}{!i.activo ? ' (inactivo)' : ''}</button>
          ))}</div>
        </>}
      </div>
      <div className="grid-2">
        <label>Categoría para detracción<select className="input" value={f.detraccion} onChange={(e) => set('detraccion', e.target.value)}>
          <option value="">No aplica</option>{DETRACCIONES.map(([c, n]) => <option key={c} value={c}>{c} · {n}</option>)}</select></label>
        <label>Código de producto SUNAT
          {sunatSel ? (
            <span className="prod-sunat-sel"><span><strong>{sunatSel.codigo}</strong> · {sunatSel.descripcion}</span>
              <button type="button" className="icono-boton" aria-label="Quitar código SUNAT" onClick={() => set('codigo_sunat', '')}><X size={14} /></button></span>
          ) : (
            <span className="prod-sunat">
              <input className="input" placeholder="Busca por descripción o código" value={buscaSunat} onChange={(e) => setBuscaSunat(e.target.value)} />
              {sunatLista.length > 0 && <span className="prod-sunat-lista" role="listbox">{sunatLista.map((s) => (
                <button type="button" role="option" aria-selected="false" key={s.codigo} onClick={() => { set('codigo_sunat', s.codigo); setBuscaSunat('') }}>
                  <strong>{s.codigo}</strong> {s.descripcion}<small>{s.rubro}</small></button>
              ))}</span>}
            </span>
          )}</label>
      </div>

      <button type="button" className="prod-avanzadas-boton" aria-expanded={avanzadas} onClick={() => setAvanzadas(!avanzadas)}>
        Opciones avanzadas {avanzadas ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</button>
      {avanzadas && <OpcionesAvanzadas f={f} set={set} ctx={ctx} />}
    </section>
  )
}

function OpcionesAvanzadas({ f, set, ctx }) {
  const unidades = ctx.unidades.filter((u) => u.activa || u.codigo === f.unidad_codigo)
  const cambiarMax = (d) => set('max_por_orden', Math.max(1, Number(f.max_por_orden || 0) + d))
  const editarDesc = (i, k, v) => set('descripciones_extra', f.descripciones_extra.map((d, j) => (j === i ? { ...d, [k]: v } : d)))
  return (
    <div className="prod-avanzadas">
      <div className="grid-2">
        <label>Alias<input className="input" maxLength={LIMITES.alias} value={f.alias} onChange={(e) => set('alias', e.target.value)} placeholder="Nombre corto en comandas" /></label>
        <label>ID externo<input className="input" maxLength={LIMITES.id_externo} value={f.id_externo} onChange={(e) => set('id_externo', e.target.value)} placeholder="Código en otro sistema (Rappi, ERP…)" /></label>
        <label>Tiempo de preparación (min)<input className="input" type="number" min={0} max={600} value={f.tiempo_preparacion} onChange={(e) => set('tiempo_preparacion', e.target.value)} /></label>
        <label>Costo del producto (S/)<input className="input" type="number" min={0} step="0.0001" value={f.costo} onChange={(e) => set('costo', e.target.value)} /></label>
      </div>
      <h4>Configuración de venta</h4>
      <div className="grid-2">
        <label>Cantidad máxima por orden<span className="prod-stepper">
          <button type="button" className="icono-boton cfg-boton-borde" aria-label="Disminuir" onClick={() => cambiarMax(-1)}><Minus size={14} /></button>
          <input className="input" type="number" min={1} value={f.max_por_orden} onChange={(e) => set('max_por_orden', e.target.value)} aria-label="Cantidad máxima por orden" />
          <button type="button" className="icono-boton cfg-boton-borde" aria-label="Aumentar" onClick={() => cambiarMax(1)}><Plus size={14} /></button></span></label>
        <label>Cantidad y unidad<span className="prod-cantidad-unidad">
          <input className="input" type="number" min={0.001} step="0.001" value={f.capacidad} onChange={(e) => set('capacidad', e.target.value)} aria-label="Cantidad" />
          <select className="input" value={f.unidad_codigo} onChange={(e) => set('unidad_codigo', e.target.value)} aria-label="Unidad">
            {unidades.map((u) => <option key={u.codigo} value={u.codigo}>{u.nombre} ({u.simbolo})</option>)}</select></span></label>
      </div>
      <div className="prod-interruptores">
        <label><Interruptor valor={f.politica_inventario === 'continue'} onCambio={(v) => set('politica_inventario', v ? 'continue' : 'deny')} etiqueta="Seguir vendiendo sin stock" /> Seguir vendiendo sin stock</label>
        <label><Interruptor valor={f.precio_editable} onCambio={(v) => set('precio_editable', v)} etiqueta="Precio editable" /> Precio editable al vender</label>
        <label><Interruptor valor={f.exportacion_servicio} onCambio={(v) => set('exportacion_servicio', v)} etiqueta="Exportación de servicio" /> Marcar como exportación de servicio</label>
      </div>
      {f.clase === 'servicio' && (
        <div className="grid-2">
          <label>Duración del servicio<select className="input" value={f.duracion_min} onChange={(e) => set('duracion_min', e.target.value)}>
            <option value="">Sin duración</option>{[15, 20, 30, 45, 60, 75, 90, 105, 120, 150, 180, 240].map((n) => <option key={n} value={n}>{textoDuracion(n)}</option>)}</select></label>
          {f.duracion_min && <label className="prod-interruptor-campo">Reservas<span><Interruptor valor={f.reservable} onCambio={(v) => set('reservable', v)} etiqueta="Se puede reservar por internet" /> Se puede reservar por internet</span></label>}
        </div>
      )}
      <h4>Descripción adicional</h4>
      {f.descripciones_extra.map((d, i) => (
        <div key={i} className="prod-desc-extra">
          <input className="input" placeholder="Título (ej. Ingredientes)" maxLength={80} value={d.titulo} onChange={(e) => editarDesc(i, 'titulo', e.target.value)} aria-label={`Título ${i + 1}`} />
          <textarea className="input" rows={3} placeholder="Contenido" maxLength={1000} value={d.contenido} onChange={(e) => editarDesc(i, 'contenido', e.target.value)} aria-label={`Contenido ${i + 1}`} />
          <button type="button" className="icono-boton" aria-label="Quitar descripción" onClick={() => set('descripciones_extra', f.descripciones_extra.filter((_, j) => j !== i))}><Trash2 size={15} /></button>
        </div>
      ))}
      <button type="button" className="btn secondary" onClick={() => set('descripciones_extra', [...f.descripciones_extra, { titulo: '', contenido: '' }])}><Plus size={15} /> Agregar</button>
    </div>
  )
}

function PasoPrecio({ f, setF, ctx }) {
  const tasas = tasasDe({ ...f, afecto_igv: f.impuestos_personalizados ? f.afecto_igv : true, igv_id: f.impuestos_personalizados ? f.igv_id || null : null,
    impuestos: f.impuestos_personalizados ? f.impuestos : f.impuestosPorDefecto }, ctx.impuestos)
  const editar = (i, k, v) => setF((x) => ({ ...x, precios: x.precios.map((p, j) => (j === i ? { ...p, [k]: v } : p)) }))
  return (
    <section className="prod-seccion">
      <h3>Precio</h3>
      <p className="pagina-sub">Maneja el precio de tu producto por catálogo. El precio incluye IGV{tasas.isc ? ' e ISC' : ''}; el recargo al consumo y el ICBPER se suman al cobrar.</p>
      {!f.precios.length && <p className="cfg-tenue">No hay catálogos activos. Créalos en Configuraciones › Catálogos.</p>}
      <div className="prod-catalogos">
        {f.precios.map((x, i) => {
          const fin = precioFinal(x)
          const d = desgloseLinea(fin, tasas)
          return (
            <div key={x.catalogo_id} className={`prod-catalogo ${x.activo ? '' : 'inactivo'}`}>
              <div className="prod-catalogo-cabecera"><strong>{x.nombre}</strong><span className="chip-mini">PEN (S/)</span>
                <Interruptor valor={x.activo} onCambio={(v) => editar(i, 'activo', v)} etiqueta={`Vender en ${x.nombre}`} /></div>
              {x.activo && <>
                <div className="grid-3">
                  <label>Precio<input className="input" type="number" min={0} step="0.01" value={x.precio} onChange={(e) => editar(i, 'precio', e.target.value)} /></label>
                  <label>Desc.<input className="input" type="number" min={0} step="0.01" value={x.descuento} onChange={(e) => editar(i, 'descuento', e.target.value)} /></label>
                  <label>P. final<input className="input" readOnly value={fin.toFixed(2)} tabIndex={-1} /></label>
                </div>
                {x.precio !== '' && <small className="cfg-ayuda-texto">Valor {formatearSoles(d.valor)} · IGV {tasas.igv}% {formatearSoles(d.igv)}{d.isc ? ` · ISC ${formatearSoles(d.isc)}` : ''}
                  {d.recargo ? ` · + Recargo ${formatearSoles(d.recargo)}` : ''}{d.icbper ? ` · + ICBPER ${formatearSoles(d.icbper)}` : ''}
                  {f.costo !== '' && d.valor > 0 ? ` · Margen ${Math.round((1 - Number(f.costo) / d.valor) * 100)}%` : ''}</small>}
              </>}
            </div>
          )
        })}
      </div>
    </section>
  )
}

function medir(file) {
  return new Promise((ok) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => { ok({ w: img.naturalWidth, h: img.naturalHeight }); URL.revokeObjectURL(url) }
    img.onerror = () => { ok({ w: 0, h: 0 }); URL.revokeObjectURL(url) }
    img.src = url
  })
}
