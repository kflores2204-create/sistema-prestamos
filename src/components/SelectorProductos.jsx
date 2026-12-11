// Buscador de productos + carrito. Se usa al abrir una orden y al agregar productos a una orden abierta.
import { useEffect, useMemo, useState } from 'react'
import { Plus, Minus, Trash2, Search } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { formatearSoles } from '../lib/reservas'
import { categoriasConRuta } from '../lib/ventas'

export default function SelectorProductos({ empresaId, lineas, setLineas }) {
  const [productos, setProductos] = useState([])
  const [categorias, setCategorias] = useState([])
  const [buscar, setBuscar] = useState('')
  const [cat, setCat] = useState('')

  useEffect(() => {
    Promise.all([
      supabase.from('productos').select('id, sku, nombre, precio, categoria_id').eq('empresa_id', empresaId).eq('activo', true).order('nombre'),
      supabase.from('categorias').select('id, nombre, padre_id, activo').eq('empresa_id', empresaId).eq('activo', true),
    ]).then(([p, c]) => { setProductos(p.data || []); setCategorias(c.data || []) })
  }, [empresaId])

  const cats = useMemo(() => categoriasConRuta(categorias).filter((c) => productos.some((p) => p.categoria_id === c.id)), [categorias, productos])
  const q = buscar.trim().toLowerCase()
  const visibles = productos.filter((p) => (!cat || p.categoria_id === cat) && (!q || p.nombre.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)))
  const agregar = (p) => setLineas((ls) => ls.some((l) => l.id === p.id) ? ls.map((l) => l.id === p.id ? { ...l, cantidad: l.cantidad + 1 } : l) : [...ls, { ...p, cantidad: 1 }])
  const cambiar = (id, d) => setLineas((ls) => ls.map((l) => l.id === id ? { ...l, cantidad: Math.max(1, l.cantidad + d) } : l))

  return (
    <div>
      <div className="search-box" style={{ marginBottom: 8, maxWidth: 'none' }}>
        <Search size={16} aria-hidden="true" />
        <input className="input" placeholder="Buscar producto por nombre o SKU" value={buscar} onChange={(e) => setBuscar(e.target.value)} aria-label="Buscar producto"
          onKeyDown={(e) => { if (e.key === 'Enter' && visibles[0]) { e.preventDefault(); agregar(visibles[0]); setBuscar('') } }} />
      </div>
      {cats.length > 1 && (
        <div className="chips-scroll">
          <button type="button" className={`chip ${!cat ? 'chip-active' : ''}`} onClick={() => setCat('')}>Todo</button>
          {cats.map((c) => <button key={c.id} type="button" className={`chip ${cat === c.id ? 'chip-active' : ''}`} onClick={() => setCat(c.id)}>{c.ruta}</button>)}
        </div>
      )}
      <div className="pos-sugeridos">
        {visibles.slice(0, 24).map((p) => {
          const enCarrito = lineas.find((l) => l.id === p.id)
          return (
            <button key={p.id} type="button" className={`pos-producto ${enCarrito ? 'sel' : ''}`} onClick={() => agregar(p)}>
              <span>{p.nombre}</span><strong>{formatearSoles(p.precio)}</strong>
              {enCarrito && <em className="pos-badge">{enCarrito.cantidad}</em>}
            </button>
          )
        })}
        {!productos.length && <p className="pagina-sub">No hay productos activos. Créalos en Ventas › Productos.</p>}
        {productos.length > 0 && !visibles.length && <p className="pagina-sub">Nada coincide con la búsqueda.</p>}
      </div>
      {lineas.length > 0 && (
        <ul className="pos-carrito">
          {lineas.map((l) => (
            <li key={l.id}>
              <span className="pos-nombre">{l.nombre}<small>{formatearSoles(l.precio)} c/u</small></span>
              <span className="pos-cant">
                <button type="button" className="chip" aria-label={`Quitar uno de ${l.nombre}`} onClick={() => cambiar(l.id, -1)}><Minus size={14} /></button>
                <strong>{l.cantidad}</strong>
                <button type="button" className="chip" aria-label={`Agregar uno de ${l.nombre}`} onClick={() => cambiar(l.id, 1)}><Plus size={14} /></button>
              </span>
              <strong className="pos-sub">{formatearSoles(l.precio * l.cantidad)}</strong>
              <button type="button" className="chip" aria-label={`Eliminar ${l.nombre}`} onClick={() => setLineas(lineas.filter((x) => x.id !== l.id))}><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
