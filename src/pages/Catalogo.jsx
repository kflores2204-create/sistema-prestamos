// Catalogo de la empresa: productos (y servicios con duracion) y categorias/subcategorias.
// Lectura para todo el equipo; crear y editar requiere el permiso catalogo.editar (lo valida la base).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Search, Download } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useEmpresa } from '../lib/EmpresaContext'
import Modal from '../components/Modal'
import { TIPOS_PRODUCTO, categoriasConRuta, skuSugerido, desgloseIgv, aCsv, descargarArchivo } from '../lib/ventas'
import { formatearSoles, textoDuracion, mensajeErrorReservas } from '../lib/reservas'

const VACIO = { sku: '', nombre: '', categoria_id: '', tipo: 'simple', precio: '', afecto_igv: true, activo: true, duracion_min: '', reservable: false, descripcion: '' }

export default function Catalogo() {
  const { empresaActual } = useEmpresa()
  const [pestana, setPestana] = useState('productos')
  const [productos, setProductos] = useState(null)
  const [categorias, setCategorias] = useState([])
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')

  const cargar = useCallback(async () => {
    if (!empresaActual) return
    const [p, c] = await Promise.all([
      supabase.from('productos').select('*').eq('empresa_id', empresaActual.id).order('nombre'),
      supabase.from('categorias').select('*').eq('empresa_id', empresaActual.id),
    ])
    if (p.error || c.error) { setError(mensajeErrorReservas(p.error || c.error, 'cargar el catálogo')); setProductos([]); return }
    setError('')
    setProductos(p.data)
    setCategorias(c.data)
  }, [empresaActual])
  useEffect(() => { cargar() }, [cargar])

  function hecho(m) { setOk(m); setError(''); setTimeout(() => setOk(''), 2500); cargar() }

  return (
    <div>
      <div className="pagina-cabecera"><h2>Catálogo</h2></div>
      <p className="pagina-sub">Productos y servicios que vende {empresaActual?.nombre || 'la empresa'}. El precio incluye IGV; la venta siempre toma el precio de aquí.</p>
      {error && <div className="aviso-error" role="alert">{error}</div>}
      {ok && <div className="aviso-ok" role="status">{ok}</div>}
      <div className="tabs-simple" role="tablist">
        {[['productos', 'Productos y servicios'], ['categorias', 'Categorías']].map(([id, n]) => (
          <button key={id} role="tab" aria-selected={pestana === id} className={pestana === id ? 'activo' : ''} onClick={() => setPestana(id)}>{n}</button>
        ))}
      </div>
      {productos === null ? <p className="pagina-sub" role="status">Cargando…</p>
        : pestana === 'productos'
          ? <Productos productos={productos} categorias={categorias} empresaId={empresaActual.id} setError={setError} hecho={hecho} />
          : <Categorias categorias={categorias} productos={productos} empresaId={empresaActual.id} setError={setError} hecho={hecho} />}
    </div>
  )
}

function Productos({ productos, categorias, empresaId, setError, hecho }) {
  const [buscar, setBuscar] = useState('')
  const [cat, setCat] = useState('')
  const [estado, setEstado] = useState('activos')
  const [modal, setModal] = useState(null)
  const cats = useMemo(() => categoriasConRuta(categorias), [categorias])
  const rutaDe = (id) => cats.find((c) => c.id === id)?.ruta || '—'
  const q = buscar.trim().toLowerCase()
  const lista = productos.filter((p) =>
    (!q || p.nombre.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q))
    && (!cat || p.categoria_id === cat)
    && (estado === 'todos' || (estado === 'activos' ? p.activo : !p.activo)))

  async function guardar(f) {
    if (!f.nombre.trim()) return setError('Escribe el nombre.')
    if (!f.sku.trim()) return setError('Escribe el código (SKU).')
    if (f.precio === '' || Number(f.precio) < 0) return setError('Revisa el precio.')
    if (f.reservable && !f.duracion_min) return setError('Para reservarse por internet, el servicio necesita duración.')
    const fila = {
      sku: f.sku.trim().toUpperCase(), nombre: f.nombre.trim(), categoria_id: f.categoria_id || null, tipo: f.tipo,
      precio: Number(f.precio), afecto_igv: f.afecto_igv, activo: f.activo,
      duracion_min: f.duracion_min ? Number(f.duracion_min) : null, reservable: Boolean(f.duracion_min) && f.reservable,
      descripcion: f.descripcion.trim() || null,
    }
    const { error } = f.id
      ? await supabase.from('productos').update(fila).eq('id', f.id)
      : await supabase.from('productos').insert({ ...fila, empresa_id: empresaId })
    if (error) return setError(/duplicate|productos_empresa_id_sku_key/.test(error.message) ? 'Ese código (SKU) ya existe.' : mensajeErrorReservas(error, 'guardar el producto'))
    setModal(null)
    hecho('Producto guardado.')
  }

  function exportar() {
    descargarArchivo('catalogo.csv', aCsv(lista, [
      { titulo: 'SKU', valor: 'sku' }, { titulo: 'Nombre', valor: 'nombre' }, { titulo: 'Categoría', valor: (p) => rutaDe(p.categoria_id) },
      { titulo: 'Tipo', valor: 'tipo' }, { titulo: 'Precio (inc. IGV)', valor: (p) => Number(p.precio).toFixed(2) },
      { titulo: 'Afecto IGV', valor: (p) => (p.afecto_igv ? 'Sí' : 'No') }, { titulo: 'Duración (min)', valor: 'duracion_min' },
      { titulo: 'Activo', valor: (p) => (p.activo ? 'Sí' : 'No') },
    ]))
  }

  return (
    <div>
      <div className="filtros-fila">
        <div className="search-box" style={{ flex: 1, minWidth: 200 }}>
          <Search size={16} aria-hidden="true" />
          <input className="input" placeholder="Buscar por nombre o SKU" value={buscar} onChange={(e) => setBuscar(e.target.value)} aria-label="Buscar producto" />
        </div>
        <select className="input" style={{ width: 'auto' }} value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Categoría">
          <option value="">Todas las categorías</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.ruta}</option>)}
        </select>
        <select className="input" style={{ width: 'auto' }} value={estado} onChange={(e) => setEstado(e.target.value)} aria-label="Estado">
          <option value="activos">Activos</option><option value="inactivos">Inactivos</option><option value="todos">Todos</option>
        </select>
        <button className="chip" onClick={exportar} disabled={!lista.length}><Download size={14} /> Excel</button>
        <button className="btn" onClick={() => setModal({ ...VACIO, categoria_id: cat })}><Plus size={16} strokeWidth={2.4} /> Nuevo</button>
      </div>
      <table className="table-cards">
        <thead><tr><th>SKU</th><th>Producto</th><th>Categoría</th><th>Tipo</th><th style={{ textAlign: 'right' }}>Precio</th><th>Estado</th><th /></tr></thead>
        <tbody>
          {!lista.length && <tr><td colSpan={7} data-label="" style={{ textAlign: 'center', color: 'var(--muted)' }}>{productos.length ? 'Nada coincide con los filtros.' : 'Aún no hay productos. Crea el primero.'}</td></tr>}
          {lista.map((p) => (
            <tr key={p.id} style={{ opacity: p.activo ? 1 : 0.55 }}>
              <td data-label="SKU"><code>{p.sku}</code></td>
              <td data-label="Producto">{p.nombre}{p.duracion_min ? <small className="pagina-sub" style={{ display: 'block', margin: 0 }}>Servicio · {textoDuracion(p.duracion_min)}{p.reservable ? ' · reservable' : ''}</small> : null}</td>
              <td data-label="Categoría">{rutaDe(p.categoria_id)}</td>
              <td data-label="Tipo">{(TIPOS_PRODUCTO.find(([v]) => v === p.tipo) || [])[1]}</td>
              <td data-label="Precio" style={{ textAlign: 'right' }}>{formatearSoles(p.precio)}{!p.afecto_igv && <small style={{ display: 'block', color: 'var(--muted)' }}>Exonerado</small>}</td>
              <td data-label="Estado"><span className={`badge ${p.activo ? 'pagado' : 'pendiente'}`}>{p.activo ? 'Activo' : 'Inactivo'}</span></td>
              <td data-label=""><button className="chip" onClick={() => setModal({ ...VACIO, ...p, categoria_id: p.categoria_id || '', duracion_min: p.duracion_min || '', descripcion: p.descripcion || '' })}>Editar</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {modal && <ModalProducto f={modal} setF={setModal} cats={cats} onGuardar={guardar} onClose={() => setModal(null)} />}
    </div>
  )
}

function ModalProducto({ f, setF, cats, onGuardar, onClose }) {
  const d = desgloseIgv(f.precio || 0, f.afecto_igv)
  return (
    <Modal title={f.id ? 'Editar producto' : 'Nuevo producto'} onClose={onClose} width={520}>
      <form className="cuenta-form" onSubmit={(e) => { e.preventDefault(); onGuardar(f) }}>
        <label>Nombre<input className="input" autoFocus maxLength={120} value={f.nombre}
          onChange={(e) => setF({ ...f, nombre: e.target.value, sku: f.id || f.skuTocado ? f.sku : skuSugerido(e.target.value) })} /></label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <label>Código (SKU)<input className="input" maxLength={40} value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value.toUpperCase(), skuTocado: true })} /></label>
          <label>Tipo
            <select className="input" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>
              {TIPOS_PRODUCTO.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
            </select>
          </label>
        </div>
        <label>Categoría
          <select className="input" value={f.categoria_id} onChange={(e) => setF({ ...f, categoria_id: e.target.value })}>
            <option value="">Sin categoría</option>
            {cats.filter((c) => c.activo || c.id === f.categoria_id).map((c) => <option key={c.id} value={c.id}>{c.ruta}</option>)}
          </select>
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <label>Precio (S/, incluye IGV)<input className="input" type="number" min={0} step="0.01" value={f.precio} onChange={(e) => setF({ ...f, precio: e.target.value })} /></label>
          <label>Duración si es servicio
            <select className="input" value={f.duracion_min} onChange={(e) => setF({ ...f, duracion_min: e.target.value })}>
              <option value="">No es servicio</option>
              {[15, 20, 30, 45, 60, 75, 90, 105, 120, 150, 180, 240].map((n) => <option key={n} value={n}>{textoDuracion(n)}</option>)}
            </select>
          </label>
        </div>
        {f.precio !== '' && <p className="config-nota" style={{ margin: 0 }}>{f.afecto_igv ? `Valor ${formatearSoles(d.gravada)} + IGV ${formatearSoles(d.igv)}` : 'Exonerado de IGV'}</p>}
        <label>Descripción (opcional)<textarea className="input" rows={2} maxLength={600} value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.target.value })} /></label>
        <label className="reservas-check"><input type="checkbox" checked={f.afecto_igv} onChange={(e) => setF({ ...f, afecto_igv: e.target.checked })} /> Afecto a IGV</label>
        {f.duracion_min && <label className="reservas-check"><input type="checkbox" checked={f.reservable} onChange={(e) => setF({ ...f, reservable: e.target.checked })} /> Se puede reservar por internet</label>}
        <label className="reservas-check"><input type="checkbox" checked={f.activo} onChange={(e) => setF({ ...f, activo: e.target.checked })} /> Activo (se puede vender)</label>
        <button className="btn">Guardar</button>
      </form>
    </Modal>
  )
}

function Categorias({ categorias, productos, empresaId, setError, hecho }) {
  const [modal, setModal] = useState(null)
  const cats = useMemo(() => categoriasConRuta(categorias), [categorias])
  const cuenta = (id) => productos.filter((p) => p.categoria_id === id).length

  async function guardar(f) {
    if (!f.nombre.trim()) return setError('Escribe el nombre de la categoría.')
    if (f.id && f.padre_id === f.id) return setError('Una categoría no puede ser su propia subcategoría.')
    const fila = { nombre: f.nombre.trim(), padre_id: f.padre_id || null, activo: f.activo }
    const { error } = f.id
      ? await supabase.from('categorias').update(fila).eq('id', f.id)
      : await supabase.from('categorias').insert({ ...fila, empresa_id: empresaId })
    if (error) return setError(/duplicate/.test(error.message) ? 'Ya existe una categoría con ese nombre en ese nivel.' : mensajeErrorReservas(error, 'guardar la categoría'))
    setModal(null)
    hecho('Categoría guardada.')
  }

  return (
    <div>
      <button className="btn" style={{ marginBottom: 12 }} onClick={() => setModal({ nombre: '', padre_id: '', activo: true })}><Plus size={16} strokeWidth={2.4} /> Nueva categoría</button>
      <table className="table-cards">
        <thead><tr><th>Categoría</th><th>Productos</th><th>Estado</th><th /></tr></thead>
        <tbody>
          {!cats.length && <tr><td colSpan={4} data-label="" style={{ textAlign: 'center', color: 'var(--muted)' }}>Crea categorías y subcategorías para ordenar tu catálogo.</td></tr>}
          {cats.map((c) => (
            <tr key={c.id} style={{ opacity: c.activo ? 1 : 0.55 }}>
              <td data-label="Categoría" style={{ paddingLeft: c.padre_id ? 28 : undefined }}>{c.padre_id ? '↳ ' : ''}{c.ruta}</td>
              <td data-label="Productos">{cuenta(c.id)}</td>
              <td data-label="Estado"><span className={`badge ${c.activo ? 'pagado' : 'pendiente'}`}>{c.activo ? 'Activa' : 'Inactiva'}</span></td>
              <td data-label=""><button className="chip" onClick={() => setModal({ ...c, padre_id: c.padre_id || '' })}>Editar</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {modal && (
        <Modal title={modal.id ? 'Editar categoría' : 'Nueva categoría'} onClose={() => setModal(null)}>
          <form className="cuenta-form" onSubmit={(e) => { e.preventDefault(); guardar(modal) }}>
            <label>Nombre<input className="input" autoFocus maxLength={80} value={modal.nombre} onChange={(e) => setModal({ ...modal, nombre: e.target.value })} /></label>
            <label>Es subcategoría de
              <select className="input" value={modal.padre_id} onChange={(e) => setModal({ ...modal, padre_id: e.target.value })}>
                <option value="">Ninguna (categoría principal)</option>
                {cats.filter((c) => !c.padre_id && c.id !== modal.id).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
            </label>
            <label className="reservas-check"><input type="checkbox" checked={modal.activo} onChange={(e) => setModal({ ...modal, activo: e.target.checked })} /> Activa</label>
            <button className="btn">Guardar</button>
          </form>
        </Modal>
      )}
    </div>
  )
}
