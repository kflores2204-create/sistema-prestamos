// Ventas › Categorías: categorías principales y sus subcategorías (dos niveles), con orden y estado.
// La pestaña de cada categoría en Crear orden incluye los productos de sus subcategorías.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Pencil, ChevronDown, ChevronRight, Search } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useEmpresa } from '../lib/EmpresaContext'
import Modal from '../components/Modal'
import { Interruptor } from './config/comun'
import { arbolCategorias } from '../lib/catalogoVentas'
import { mensajeErrorReservas } from '../lib/reservas'

export default function Categorias() {
  const { empresaActual } = useEmpresa()
  const [cats, setCats] = useState(null)
  const [conteo, setConteo] = useState({})
  const [abiertas, setAbiertas] = useState({})
  const [texto, setTexto] = useState('')
  const [modal, setModal] = useState(null)
  const [error, setError] = useState('')

  const cargar = useCallback(async () => {
    if (!empresaActual) return
    const [c, p] = await Promise.all([
      supabase.from('categorias').select('*').eq('empresa_id', empresaActual.id),
      supabase.from('productos').select('categoria_id').eq('empresa_id', empresaActual.id),
    ])
    if (c.error) { setError(mensajeErrorReservas(c.error, 'cargar las categorías')); setCats([]); return }
    const n = {}
    for (const x of p.data || []) if (x.categoria_id) n[x.categoria_id] = (n[x.categoria_id] || 0) + 1
    setError(''); setCats(c.data); setConteo(n)
  }, [empresaActual])
  useEffect(() => { cargar() }, [cargar])

  const arbol = useMemo(() => arbolCategorias(cats || [], texto), [cats, texto])

  async function alternar(c, v) {
    const { error: e } = await supabase.from('categorias').update({ activo: v }).eq('id', c.id)
    if (e) setError(mensajeErrorReservas(e, 'cambiar la categoría')); cargar()
  }

  return (
    <div>
      <div className="pagina-cabecera">
        <div><h2>Categorías</h2><p className="pagina-sub">Ordena tus productos en categorías y subcategorías. Se muestran en Crear orden y en la tienda.</p></div>
        <button className="btn" onClick={() => setModal({ nombre: '', padre_id: '', orden: (cats || []).filter((c) => !c.padre_id).length + 1, activo: true, descripcion: '' })}><Plus size={16} /> Nueva categoría</button>
      </div>
      {error && <div className="aviso-error" role="alert">{error}</div>}
      <div className="search-box cfg-buscar"><Search size={16} aria-hidden="true" /><input className="input" placeholder="Buscar categoría o subcategoría" value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Buscar categoría" /></div>
      {cats === null ? <p className="pagina-sub">Cargando…</p> : !arbol.length ? (
        <p className="cfg-vacio">{texto ? 'Nada coincide con la búsqueda.' : 'Aún no hay categorías. Crea la primera (por ejemplo: Bebidas, Platos de fondo, Postres).'}</p>
      ) : (
        <div className="cfg-tabla-envoltura">
          <table className="cfg-tabla">
            <thead><tr><th>Nombre</th><th>Subcategorías</th><th>Productos</th><th>Orden</th><th>Activa</th><th aria-label="Acciones" /></tr></thead>
            <tbody>
              {arbol.map(({ cat, subs }) => {
                const abierta = abiertas[cat.id] ?? !!texto
                const total = (conteo[cat.id] || 0) + subs.reduce((a, s) => a + (conteo[s.id] || 0), 0)
                return [
                  <tr key={cat.id} className={cat.activo ? '' : 'cat-inactiva'}>
                    <td><button className="cat-expandir" disabled={!subs.length} aria-expanded={abierta} aria-label={abierta ? 'Ocultar subcategorías' : 'Ver subcategorías'}
                      onClick={() => setAbiertas({ ...abiertas, [cat.id]: !abierta })}>{subs.length ? (abierta ? <ChevronDown size={15} /> : <ChevronRight size={15} />) : <span className="cat-punto" />}</button>
                      <strong>{cat.nombre}</strong>{cat.descripcion && <small className="cat-desc">{cat.descripcion}</small>}</td>
                    <td>{subs.length}</td>
                    <td>{total}</td>
                    <td>{cat.orden}</td>
                    <td><Interruptor valor={cat.activo} onCambio={(v) => alternar(cat, v)} etiqueta={`Activar ${cat.nombre}`} /></td>
                    <td className="cfg-acciones-fila">
                      <button className="icono-boton" title="Agregar subcategoría" aria-label={`Agregar subcategoría a ${cat.nombre}`} onClick={() => setModal({ nombre: '', padre_id: cat.id, orden: subs.length + 1, activo: true, descripcion: '' })}><Plus size={15} /></button>
                      <button className="icono-boton" title="Editar" aria-label={`Editar ${cat.nombre}`} onClick={() => setModal({ ...cat, padre_id: '', descripcion: cat.descripcion || '' })}><Pencil size={15} /></button>
                    </td>
                  </tr>,
                  ...(abierta ? subs.map((s) => (
                    <tr key={s.id} className={`cat-sub ${s.activo ? '' : 'cat-inactiva'}`}>
                      <td><span className="cat-rama">↳</span>{s.nombre}</td>
                      <td>—</td><td>{conteo[s.id] || 0}</td><td>{s.orden}</td>
                      <td><Interruptor valor={s.activo} onCambio={(v) => alternar(s, v)} etiqueta={`Activar ${s.nombre}`} /></td>
                      <td className="cfg-acciones-fila"><button className="icono-boton" title="Editar" aria-label={`Editar ${s.nombre}`} onClick={() => setModal({ ...s, descripcion: s.descripcion || '' })}><Pencil size={15} /></button></td>
                    </tr>
                  )) : []),
                ]
              })}
            </tbody>
          </table>
        </div>
      )}
      {modal && <EditarCategoria empresaId={empresaActual.id} cats={cats || []} f={modal} onClose={() => setModal(null)} onListo={() => { setModal(null); cargar() }} />}
    </div>
  )
}

function EditarCategoria({ empresaId, cats, f: inicial, onClose, onListo }) {
  const [f, setF] = useState(inicial)
  const [aviso, setAviso] = useState('')
  const tieneSubs = cats.some((c) => c.padre_id === f.id)
  async function guardar(e) {
    e.preventDefault()
    if (!f.nombre.trim()) return setAviso('Escribe el nombre.')
    const fila = { nombre: f.nombre.trim(), padre_id: f.padre_id || null, orden: Number(f.orden) || 0, activo: f.activo, descripcion: f.descripcion.trim() || null }
    const { error } = f.id
      ? await supabase.from('categorias').update(fila).eq('id', f.id)
      : await supabase.from('categorias').insert({ ...fila, empresa_id: empresaId })
    if (error) setAviso(error.code === '23505' ? 'Ya existe una categoría con ese nombre en ese nivel.' : mensajeErrorReservas(error, 'guardar la categoría'))
    else onListo()
  }
  const padre = cats.find((c) => c.id === f.padre_id)
  return (
    <Modal title={f.id ? (f.padre_id ? 'Editar subcategoría' : 'Editar categoría') : (f.padre_id ? `Nueva subcategoría de ${padre?.nombre || ''}` : 'Nueva categoría')} onClose={onClose}>
      <form className="cuenta-form" onSubmit={guardar}>
        <label>Nombre<input className="input" autoFocus maxLength={80} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} /></label>
        {!tieneSubs && (
          <label>Pertenece a
            <select className="input" value={f.padre_id} onChange={(e) => setF({ ...f, padre_id: e.target.value })}>
              <option value="">Ninguna (categoría principal)</option>
              {cats.filter((c) => !c.padre_id && c.id !== f.id).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </label>
        )}
        <label>Descripción (opcional)<input className="input" maxLength={200} value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.target.value })} /></label>
        <label>Orden<input className="input" type="number" min={0} value={f.orden} onChange={(e) => setF({ ...f, orden: e.target.value })} /></label>
        <label className="reservas-check"><input type="checkbox" checked={f.activo} onChange={(e) => setF({ ...f, activo: e.target.checked })} /> Activa</label>
        {aviso && <div className="aviso-error">{aviso}</div>}
        <button className="btn">Guardar</button>
      </form>
    </Modal>
  )
}
