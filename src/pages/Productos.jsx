// Ventas › Productos: productos y servicios con categoría/subcategoría, unidad de medida e impuestos.
// El precio incluye IGV (e ISC si aplica). La venta siempre toma el precio y los impuestos de aquí.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Search, Download, Pencil } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useEmpresa } from '../lib/EmpresaContext'
import Modal from '../components/Modal'
import { Interruptor } from './config/comun'
import { TIPOS_PRODUCTO, skuSugerido, aCsv, descargarArchivo } from '../lib/ventas'
import { formatearSoles, textoDuracion, mensajeErrorReservas } from '../lib/reservas'
import { ubicacion, filtrarProductos, validarProducto } from '../lib/catalogoVentas'
import { tasasDe, desgloseLinea, impuestosPorDefecto } from '../lib/impuestosVenta'
import { valorImpuesto } from '../lib/configuracion'

const VACIO = {
  sku: '', nombre: '', categoria: '', subcategoria: '', tipo: 'simple', precio: '', afecto_igv: true, igv_id: '', impuestos: [],
  unidad_codigo: 'NIU', activo: true, duracion_min: '', reservable: false, descripcion: '', costo: '', precio_editable: false, codigo_barras: '', imagen_url: '',
}

export default function Productos() {
  const { empresaActual } = useEmpresa()
  const [productos, setProductos] = useState(null)
  const [cats, setCats] = useState([])
  const [impuestos, setImpuestos] = useState([])
  const [unidades, setUnidades] = useState([])
  const [f, setF] = useState({ texto: '', categoria: '', subcategoria: '', estado: 'activos' })
  const [modal, setModal] = useState(null)
  const [error, setError] = useState(''); const [ok, setOk] = useState('')

  const cargar = useCallback(async () => {
    if (!empresaActual) return
    const id = empresaActual.id
    const [p, c, i, u] = await Promise.all([
      supabase.from('productos').select('*').eq('empresa_id', id).order('orden').order('nombre'),
      supabase.from('categorias').select('*').eq('empresa_id', id),
      supabase.from('impuestos').select('*').eq('empresa_id', id).order('orden'),
      supabase.from('empresa_unidades').select('codigo, activa, unidades_medida(nombre, simbolo, grupo, orden)').eq('empresa_id', id),
    ])
    if (p.error || c.error) { setError(mensajeErrorReservas(p.error || c.error, 'cargar los productos')); setProductos([]); return }
    setError(''); setProductos(p.data); setCats(c.data); setImpuestos(i.data || [])
    setUnidades((u.data || []).map((x) => ({ codigo: x.codigo, activa: x.activa, ...x.unidades_medida })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')))
  }, [empresaActual])
  useEffect(() => { cargar() }, [cargar])

  const raices = useMemo(() => cats.filter((c) => !c.padre_id).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')), [cats])
  const subsDe = (id) => cats.filter((c) => c.padre_id === id).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  const lista = filtrarProductos(productos || [], cats, f)
  const nombreImp = (id) => impuestos.find((i) => i.id === id)?.nombre
  const simbolo = (codigo) => unidades.find((u) => u.codigo === codigo)?.simbolo || codigo

  function hecho(m) { setOk(m); setTimeout(() => setOk(''), 2500); cargar() }
  async function alternar(p, v) {
    const { error: e } = await supabase.from('productos').update({ activo: v }).eq('id', p.id)
    if (e) setError(mensajeErrorReservas(e, 'cambiar el producto')); else cargar()
  }
  function abrir(p) {
    if (!p) return setModal({ ...VACIO, categoria: f.categoria, subcategoria: f.subcategoria, impuestos: impuestosPorDefecto(impuestos) })
    const u = ubicacion(p.categoria_id, cats)
    setModal({ ...VACIO, ...p, categoria: u.categoria?.id || '', subcategoria: u.subcategoria?.id || '', igv_id: p.igv_id || '', duracion_min: p.duracion_min || '',
      descripcion: p.descripcion || '', costo: p.costo ?? '', codigo_barras: p.codigo_barras || '', imagen_url: p.imagen_url || '' })
  }
  function exportar() {
    descargarArchivo('productos.csv', aCsv(lista, [
      { titulo: 'SKU', valor: 'sku' }, { titulo: 'Nombre', valor: 'nombre' },
      { titulo: 'Categoría', valor: (p) => ubicacion(p.categoria_id, cats).categoria?.nombre || '' },
      { titulo: 'Subcategoría', valor: (p) => ubicacion(p.categoria_id, cats).subcategoria?.nombre || '' },
      { titulo: 'Precio', valor: (p) => Number(p.precio).toFixed(2) }, { titulo: 'Unidad', valor: 'unidad_codigo' },
      { titulo: 'IGV', valor: (p) => (p.afecto_igv ? `${tasasDe(p, impuestos).igv}%` : 'Exonerado') },
      { titulo: 'Otros impuestos', valor: (p) => p.impuestos.map(nombreImp).filter(Boolean).join(', ') },
      { titulo: 'Costo', valor: (p) => p.costo ?? '' }, { titulo: 'Activo', valor: (p) => (p.activo ? 'Sí' : 'No') },
    ]))
  }

  return (
    <div>
      <div className="pagina-cabecera">
        <div><h2>Productos</h2><p className="pagina-sub">Productos y servicios que vende {empresaActual?.nombre || 'la empresa'}, con su categoría, unidad e impuestos.</p></div>
        <span className="cfg-acciones">
          <button className="btn secondary" onClick={exportar} disabled={!lista.length}><Download size={15} /> Excel</button>
          <button className="btn" onClick={() => abrir(null)}><Plus size={16} /> Nuevo producto</button>
        </span>
      </div>
      {error && <div className="aviso-error" role="alert">{error}</div>}
      {ok && <div className="aviso-ok" role="status">{ok}</div>}
      <div className="cfg-filtros">
        <div className="search-box"><Search size={16} aria-hidden="true" /><input className="input" placeholder="Buscar por nombre, SKU o código de barras" value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} aria-label="Buscar producto" /></div>
        <label>Categoría<select className="input" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value, subcategoria: '' })}>
          <option value="">Todas</option>{raices.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
        <label>Subcategoría<select className="input" value={f.subcategoria} disabled={!f.categoria || !subsDe(f.categoria).length} onChange={(e) => setF({ ...f, subcategoria: e.target.value })}>
          <option value="">Todas</option>{f.categoria && subsDe(f.categoria).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
        <label>Estado<select className="input" value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value })}>
          <option value="activos">Activos</option><option value="inactivos">Inactivos</option><option value="todos">Todos</option></select></label>
      </div>
      {productos === null ? <p className="pagina-sub">Cargando…</p> : (
        <div className="cfg-tabla-envoltura">
          <table className="cfg-tabla">
            <thead><tr><th>Producto</th><th>Categoría</th><th style={{ textAlign: 'right' }}>Precio</th><th>Unidad</th><th>Impuestos</th><th>Activo</th><th aria-label="Acciones" /></tr></thead>
            <tbody>
              {!lista.length && <tr><td colSpan={7} className="cfg-tenue">{productos.length ? 'Nada coincide con los filtros.' : 'Aún no hay productos. Crea el primero.'}</td></tr>}
              {lista.map((p) => {
                const u = ubicacion(p.categoria_id, cats)
                const t = tasasDe(p, impuestos)
                return (
                  <tr key={p.id} className={p.activo ? '' : 'cat-inactiva'}>
                    <td><span className="prod-celda"><span className="prod-mini">{p.imagen_url ? <img src={p.imagen_url} alt="" /> : p.nombre.slice(0, 2).toUpperCase()}</span>
                      <span><strong>{p.nombre}</strong><small><code>{p.sku}</code>{p.duracion_min ? ` · Servicio ${textoDuracion(p.duracion_min)}` : ''}</small></span></span></td>
                    <td>{u.categoria?.nombre || '—'}{u.subcategoria && <small className="cat-desc">{u.subcategoria.nombre}</small>}</td>
                    <td style={{ textAlign: 'right' }}>{formatearSoles(p.precio)}</td>
                    <td>{simbolo(p.unidad_codigo)}</td>
                    <td><span className="cfg-chips">
                      <span className="chip">{p.afecto_igv ? `IGV ${t.igv}%` : 'Exonerado'}</span>
                      {p.impuestos.map((id) => nombreImp(id) && <span key={id} className="chip">{nombreImp(id)}</span>)}
                    </span></td>
                    <td><Interruptor valor={p.activo} onCambio={(v) => alternar(p, v)} etiqueta={`Activar ${p.nombre}`} /></td>
                    <td><button className="icono-boton cfg-boton-borde" aria-label={`Editar ${p.nombre}`} onClick={() => abrir(p)}><Pencil size={15} /></button></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {modal && <EditarProducto empresaId={empresaActual.id} inicial={modal} raices={raices} subsDe={subsDe} impuestos={impuestos} unidades={unidades}
        onClose={() => setModal(null)} onListo={() => { setModal(null); hecho('Producto guardado.') }} />}
    </div>
  )
}

function EditarProducto({ empresaId, inicial, raices, subsDe, impuestos, unidades, onClose, onListo }) {
  const [f, setF] = useState(inicial)
  const [tab, setTab] = useState('general')
  const [aviso, setAviso] = useState(''); const [ocupado, setOcupado] = useState(false)
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  const igvs = impuestos.filter((i) => i.tipo === 'igv' && (i.activo || i.id === f.igv_id))
  const extras = impuestos.filter((i) => i.tipo !== 'igv' && (i.activo || f.impuestos.includes(i.id)))
  const tasas = tasasDe({ ...f, igv_id: f.igv_id || null }, impuestos)
  const d = desgloseLinea(Number(f.precio) || 0, tasas)
  function alternarImp(i) {
    let lista = f.impuestos.includes(i.id) ? f.impuestos.filter((x) => x !== i.id) : [...f.impuestos, i.id]
    if (i.tipo === 'rc' && lista.includes(i.id)) lista = lista.filter((x) => x === i.id || impuestos.find((y) => y.id === x)?.tipo !== 'rc')
    set('impuestos', lista)
  }
  async function guardar(e) {
    e.preventDefault()
    const err = validarProducto(f)
    if (err) { setAviso(err); setTab(/precio|costo/i.test(err) ? 'precio' : /duración/.test(err) ? 'unidad' : 'general'); return }
    setOcupado(true); setAviso('')
    const fila = {
      sku: f.sku.trim().toUpperCase(), nombre: f.nombre.trim(), categoria_id: f.subcategoria || f.categoria || null, tipo: f.tipo,
      precio: Number(f.precio), afecto_igv: f.afecto_igv, igv_id: f.afecto_igv ? f.igv_id || null : null, impuestos: f.impuestos,
      unidad_codigo: f.unidad_codigo, activo: f.activo, precio_editable: f.precio_editable,
      costo: f.costo === '' ? null : Number(f.costo), codigo_barras: f.codigo_barras.trim() || null, imagen_url: f.imagen_url.trim() || null,
      duracion_min: f.duracion_min ? Number(f.duracion_min) : null, reservable: Boolean(f.duracion_min) && f.reservable, descripcion: f.descripcion.trim() || null,
    }
    const { error } = f.id ? await supabase.from('productos').update(fila).eq('id', f.id) : await supabase.from('productos').insert({ ...fila, empresa_id: empresaId })
    setOcupado(false)
    if (error) setAviso(/productos_empresa_id_sku_key|duplicate/.test(error.message) ? 'Ese código (SKU) ya existe.' : mensajeErrorReservas(error, 'guardar el producto'))
    else onListo()
  }
  const unidadesVisibles = unidades.filter((u) => u.activa || u.codigo === f.unidad_codigo)
  return (
    <Modal title={f.id ? 'Editar producto' : 'Nuevo producto'} onClose={onClose} width={600}>
      <div className="tabs-simple cfg-tabs" role="tablist">
        {[['general', 'General'], ['precio', 'Precio e impuestos'], ['unidad', 'Unidad y servicio']].map(([id, n]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'activo' : ''} onClick={() => setTab(id)}>{n}</button>
        ))}
      </div>
      <form className="cuenta-form" onSubmit={guardar}>
        {tab === 'general' && <>
          <label>Nombre<input className="input" autoFocus maxLength={120} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value, sku: f.id || f.skuTocado ? f.sku : skuSugerido(e.target.value) })} /></label>
          <div className="grid-2">
            <label>Código (SKU)<input className="input" maxLength={40} value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value.toUpperCase(), skuTocado: true })} /></label>
            <label>Código de barras (opcional)<input className="input" maxLength={40} inputMode="numeric" value={f.codigo_barras} onChange={(e) => set('codigo_barras', e.target.value)} /></label>
            <label>Categoría<select className="input" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value, subcategoria: '' })}>
              <option value="">Sin categoría</option>{raices.filter((c) => c.activo || c.id === f.categoria).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
            <label>Subcategoría<select className="input" value={f.subcategoria} disabled={!f.categoria || !subsDe(f.categoria).length} onChange={(e) => set('subcategoria', e.target.value)}>
              <option value="">Ninguna</option>{f.categoria && subsDe(f.categoria).filter((c) => c.activo || c.id === f.subcategoria).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
            <label>Tipo<select className="input" value={f.tipo} onChange={(e) => set('tipo', e.target.value)}>{TIPOS_PRODUCTO.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
            <label>Imagen (enlace, opcional)<input className="input" type="url" maxLength={500} placeholder="https://…" value={f.imagen_url} onChange={(e) => set('imagen_url', e.target.value)} /></label>
          </div>
          <label>Descripción (opcional)<textarea className="input" rows={2} maxLength={600} value={f.descripcion} onChange={(e) => set('descripcion', e.target.value)} /></label>
          <label className="reservas-check"><input type="checkbox" checked={f.activo} onChange={(e) => set('activo', e.target.checked)} /> Activo (se puede vender)</label>
        </>}
        {tab === 'precio' && <>
          <div className="grid-2">
            <label>Precio de venta (S/, incluye IGV)<input className="input" type="number" min={0} step="0.01" value={f.precio} onChange={(e) => set('precio', e.target.value)} /></label>
            <label>Costo (opcional)<input className="input" type="number" min={0} step="0.0001" value={f.costo} onChange={(e) => set('costo', e.target.value)} /></label>
          </div>
          <label>IGV<select className="input" value={f.afecto_igv ? f.igv_id || 'pred' : 'exo'} onChange={(e) => {
            const v = e.target.value
            setF({ ...f, afecto_igv: v !== 'exo', igv_id: v === 'exo' || v === 'pred' ? '' : v })
          }}>
            <option value="pred">IGV predeterminado de la empresa ({tasasDe({ afecto_igv: true, impuestos: [] }, impuestos).igv}%)</option>
            {igvs.map((i) => <option key={i.id} value={i.id}>{i.nombre} ({valorImpuesto(i)})</option>)}
            <option value="exo">Exonerado / inafecto</option>
          </select></label>
          <fieldset className="reservas-fieldset"><legend>Impuestos adicionales</legend>
            {!extras.length ? <small className="cfg-ayuda-texto">Activa recargos, ISC o ICBPER en Configuraciones › Impuestos y monedas.</small> : (
              <div className="cfg-chips">{extras.map((i) => (
                <button key={i.id} type="button" className={`chip ${f.impuestos.includes(i.id) ? 'chip-active' : ''}`} aria-pressed={f.impuestos.includes(i.id)} onClick={() => alternarImp(i)}>
                  {i.nombre} · {valorImpuesto(i)}{!i.activo ? ' (inactivo)' : ''}</button>
              ))}</div>
            )}
          </fieldset>
          {f.precio !== '' && (
            <dl className="cfg-dl prod-desglose">
              <dt>Valor de venta</dt><dd>{formatearSoles(d.valor)}</dd>
              {d.isc > 0 && <><dt>ISC</dt><dd>{formatearSoles(d.isc)}</dd></>}
              <dt>IGV ({tasas.igv}%)</dt><dd>{formatearSoles(d.igv)}</dd>
              <dt>Precio</dt><dd><strong>{formatearSoles(d.total)}</strong></dd>
              {d.recargo > 0 && <><dt>+ Recargo ({tasas.rc}%)</dt><dd>{formatearSoles(d.recargo)}</dd></>}
              {d.icbper > 0 && <><dt>+ ICBPER</dt><dd>{formatearSoles(d.icbper)}</dd></>}
              {f.costo !== '' && Number(f.precio) > 0 && <><dt>Margen sobre valor</dt><dd>{Math.round((1 - Number(f.costo) / d.valor) * 100)}%</dd></>}
            </dl>
          )}
          <label className="reservas-check"><input type="checkbox" checked={f.precio_editable} onChange={(e) => set('precio_editable', e.target.checked)} /> Permitir editar el precio al vender</label>
        </>}
        {tab === 'unidad' && <>
          <label>Unidad de medida<select className="input" value={f.unidad_codigo} onChange={(e) => set('unidad_codigo', e.target.value)}>
            {unidadesVisibles.map((u) => <option key={u.codigo} value={u.codigo}>{u.nombre} ({u.simbolo})</option>)}</select></label>
          <small className="cfg-ayuda-texto">Activa más unidades en Configuraciones › Unidades de medida.</small>
          <label>Duración si es servicio<select className="input" value={f.duracion_min} onChange={(e) => set('duracion_min', e.target.value)}>
            <option value="">No es servicio</option>{[15, 20, 30, 45, 60, 75, 90, 105, 120, 150, 180, 240].map((n) => <option key={n} value={n}>{textoDuracion(n)}</option>)}</select></label>
          {f.duracion_min && <label className="reservas-check"><input type="checkbox" checked={f.reservable} onChange={(e) => set('reservable', e.target.checked)} /> Se puede reservar por internet</label>}
        </>}
        {aviso && <div className="aviso-error">{aviso}</div>}
        <button className="btn" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar'}</button>
      </form>
    </Modal>
  )
}
