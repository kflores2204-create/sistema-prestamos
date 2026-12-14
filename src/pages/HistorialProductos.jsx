// Ventas › Productos › Historial de productos (como IDPOS): quién creó o editó qué producto, cuándo y qué campos.
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ChevronDown, ChevronRight, ArrowDownUp } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useEmpresa } from '../lib/EmpresaContext'
import { mensajeErrorReservas, fechaISOEnZona, sumarDias } from '../lib/reservas'
import { TIPOS_EDICION, CLASIFICACIONES, nombreCampo, valorLegible } from '../lib/productosIdpos'

const LIMITE = 300

export default function HistorialProductos() {
  const { empresaActual } = useEmpresa()
  const hoy = fechaISOEnZona()
  const [f, setF] = useState({ producto: '', desde: sumarDias(hoy, -30), hasta: hoy, usuario: '', clasificacion: '', tipo: '' })
  const [asc, setAsc] = useState(false)
  const [filas, setFilas] = useState(null)
  const [ctx, setCtx] = useState({ productos: [], cats: [], impuestos: [] })
  const [abiertas, setAbiertas] = useState({})
  const [error, setError] = useState('')

  useEffect(() => {
    if (!empresaActual) return
    const id = empresaActual.id
    Promise.all([
      supabase.from('productos').select('id, nombre, sku, imagenes, imagen_url').eq('empresa_id', id).order('nombre'),
      supabase.from('categorias').select('id, nombre, padre_id').eq('empresa_id', id),
      supabase.from('impuestos').select('id, nombre').eq('empresa_id', id),
    ]).then(([p, c, i]) => setCtx({ productos: p.data || [], cats: c.data || [], impuestos: i.data || [] }))
  }, [empresaActual])

  const cargar = useCallback(async () => {
    if (!empresaActual) return
    let q = supabase.from('producto_historial').select('*').eq('empresa_id', empresaActual.id)
      .gte('creado_en', `${f.desde}T00:00:00-05:00`).lte('creado_en', `${f.hasta}T23:59:59.999-05:00`)
      .order('creado_en', { ascending: asc }).limit(LIMITE)
    if (f.producto) q = q.eq('producto_id', f.producto)
    if (f.usuario) q = q.eq('usuario_id', f.usuario)
    if (f.clasificacion) q = q.eq('clasificacion', f.clasificacion)
    if (f.tipo) q = q.eq('tipo', f.tipo)
    const { data, error: e } = await q
    if (e) { setError(mensajeErrorReservas(e, 'cargar el historial')); setFilas([]); return }
    setError(''); setFilas(data)
  }, [empresaActual, f, asc])
  useEffect(() => { cargar() }, [cargar])

  const usuarios = useMemo(() => {
    const m = new Map()
    for (const r of filas || []) if (r.usuario_id) m.set(r.usuario_id, r.usuario_nombre || 'Usuario')
    if (f.usuario && !m.has(f.usuario)) m.set(f.usuario, 'Usuario seleccionado')
    return [...m]
  }, [filas, f.usuario])
  const prod = (pid) => ctx.productos.find((p) => p.id === pid)
  const legible = {
    categoria: (cid) => { const c = ctx.cats.find((x) => x.id === cid); if (!c) return null; const p = ctx.cats.find((x) => x.id === c.padre_id); return p ? `${p.nombre} › ${c.nombre}` : c.nombre },
    impuesto: (iid) => ctx.impuestos.find((x) => x.id === iid)?.nombre,
  }
  const fecha = (t) => new Date(t).toLocaleString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

  return (
    <div className="prod-pagina">
      <div className="pagina-cabecera">
        <div><Link to="/ventas/productos" className="enlace-volver"><ArrowLeft size={15} /> Productos</Link><h2>Historial de productos</h2>
          <p className="pagina-sub">Cambios hechos a los productos: creación, edición, precios e impuestos.</p></div>
      </div>
      {error && <div className="aviso-error" role="alert">{error}</div>}
      <div className="prod-filtros prod-filtros-historial">
        <select className="input" aria-label="Producto" value={f.producto} onChange={(e) => setF({ ...f, producto: e.target.value })}>
          <option value="">Producto</option>{ctx.productos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select>
        <span className="prod-rango"><input className="input" type="date" aria-label="Desde" value={f.desde} max={f.hasta} onChange={(e) => setF({ ...f, desde: e.target.value })} />
          <span>a</span><input className="input" type="date" aria-label="Hasta" value={f.hasta} min={f.desde} max={hoy} onChange={(e) => setF({ ...f, hasta: e.target.value })} /></span>
        <select className="input" aria-label="Usuario" value={f.usuario} onChange={(e) => setF({ ...f, usuario: e.target.value })}>
          <option value="">Usuario</option>{usuarios.map(([uid, n]) => <option key={uid} value={uid}>{n}</option>)}</select>
        <select className="input" aria-label="Clasificación" value={f.clasificacion} onChange={(e) => setF({ ...f, clasificacion: e.target.value })}>
          <option value="">Clasificación</option>{Object.entries(CLASIFICACIONES).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
        <select className="input" aria-label="Tipo de edición" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>
          <option value="">Tipo de edición</option>{Object.entries(TIPOS_EDICION).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
        <button className="icono-boton cfg-boton-borde" aria-label={asc ? 'Más recientes primero' : 'Más antiguos primero'} title={asc ? 'Más antiguos primero' : 'Más recientes primero'} onClick={() => setAsc(!asc)}><ArrowDownUp size={16} /></button>
      </div>
      {filas === null ? <p className="pagina-sub">Cargando…</p> : (
        <div className="cfg-tabla-envoltura">
          <table className="cfg-tabla prod-historial">
            <thead><tr><th aria-label="Expandir" /><th>Fecha</th><th>Producto</th><th>Tipo de edición</th><th>Detalle</th><th>Usuario</th></tr></thead>
            <tbody>
              {!filas.length && <tr><td colSpan={6} className="cfg-tenue">No hay cambios con estos filtros.</td></tr>}
              {filas.map((r) => {
                const p = prod(r.producto_id)
                const img = p?.imagenes?.[0] || p?.imagen_url
                const expandible = r.tipo !== 'creado' && r.campos.length > 0
                const abierta = abiertas[r.id]
                return (
                  <Fragment key={r.id}>
                    <tr>
                      <td>{expandible && <button className="icono-boton" aria-expanded={!!abierta} aria-label="Ver cambios" onClick={() => setAbiertas({ ...abiertas, [r.id]: !abierta })}>
                        {abierta ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</button>}</td>
                      <td data-label="Fecha">{fecha(r.creado_en)}</td>
                      <td data-label="Producto"><span className="prod-celda"><span className="prod-mini">{img ? <img src={img} alt="" /> : (p?.nombre || '?').slice(0, 2).toUpperCase()}</span>
                        <span><small><code>{p?.sku || '—'}</code></small><strong>{p?.nombre || 'Producto eliminado'}</strong></span></span></td>
                      <td data-label="Tipo de edición">{TIPOS_EDICION[r.tipo]}</td>
                      <td data-label="Detalle">{r.tipo === 'creado' ? '—' : r.campos.map(nombreCampo).join(', ')}</td>
                      <td data-label="Usuario">{r.usuario_nombre || '—'}</td>
                    </tr>
                    {abierta && (
                      <tr className="prod-historial-detalle"><td /><td colSpan={5}>
                        <table className="cfg-tabla-mini"><thead><tr><th>Campo</th><th>Antes</th><th>Después</th></tr></thead>
                          <tbody>{r.campos.map((c) => (
                            <tr key={c}><td>{nombreCampo(c)}</td><td>{valorLegible(r.antes?.[c], c, legible)}</td><td>{valorLegible(r.despues?.[c], c, legible)}</td></tr>
                          ))}</tbody></table>
                      </td></tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {filas?.length === LIMITE && <p className="cfg-tenue">Se muestran los {LIMITE} cambios más {asc ? 'antiguos' : 'recientes'}. Acota las fechas para ver otros.</p>}
    </div>
  )
}
