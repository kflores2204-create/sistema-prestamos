import { useEffect, useMemo, useState } from 'react'
import { Plus, Search, Pencil, ChevronRight } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useEmpresa } from '../lib/EmpresaContext'
import { armarArbol, validarCanal } from '../lib/canales'
import Modal from '../components/Modal'

const VACIO = { id: null, nivel: 'canal', nombre: '', padreId: '', orden: 1000 }

export default function Canales() {
  const { empresaActual } = useEmpresa()
  const [canales, setCanales] = useState(null)
  const [uso, setUso] = useState({}) // canal_id -> cantidad de clientes
  const [busqueda, setBusqueda] = useState('')
  const [error, setError] = useState('')
  const [form, setForm] = useState(null)
  const [errorForm, setErrorForm] = useState('')
  const [guardando, setGuardando] = useState(false)

  async function cargar() {
    if (!empresaActual) return
    const [c, u] = await Promise.all([
      supabase.from('canales').select('id, padre_id, nombre, orden, activo').eq('empresa_id', empresaActual.id),
      supabase.from('clientes').select('canal_id').eq('empresa_id', empresaActual.id).not('canal_id', 'is', null),
    ])
    if (c.error) { setError(`No se pudieron cargar los canales: ${c.error.message}`); return }
    setError('')
    setCanales(c.data)
    const conteo = {}
    for (const x of u.data || []) conteo[x.canal_id] = (conteo[x.canal_id] || 0) + 1
    setUso(conteo)
  }
  useEffect(() => { cargar() }, [empresaActual?.id])

  const arbol = useMemo(() => armarArbol(canales || []), [canales])
  const q = busqueda.trim().toLowerCase()
  const visibles = arbol
    .map((r) => {
      if (!q || r.nombre.toLowerCase().includes(q)) return r
      const hijos = r.hijos.filter((h) => h.nombre.toLowerCase().includes(q))
      return hijos.length ? { ...r, hijos } : null
    })
    .filter(Boolean)

  async function guardar(ev) {
    ev.preventDefault()
    const msg = validarCanal(form, canales, form.id)
    if (msg) { setErrorForm(msg); return }
    setGuardando(true); setErrorForm('')
    const fila = { nombre: form.nombre.trim(), orden: Number(form.orden) }
    const { error: e } = form.id
      ? await supabase.from('canales').update(fila).eq('id', form.id)
      : await supabase.from('canales').insert({ ...fila, empresa_id: empresaActual.id, padre_id: form.nivel === 'subcanal' ? form.padreId : null })
    setGuardando(false)
    if (e) { setErrorForm(e.code === '23505' ? 'Ya existe uno con ese nombre en este nivel.' : e.code === '42501' ? 'No tienes permiso para editar canales.' : e.message); return }
    setForm(null); cargar()
  }

  async function alternarActivo(c) {
    const { error: e } = await supabase.from('canales').update({ activo: !c.activo }).eq('id', c.id)
    if (e) setError(e.code === '42501' ? 'No tienes permiso para editar canales.' : e.message)
    else cargar()
  }

  const fila = (c, sub) => (
    <tr key={c.id} style={sub ? { background: 'var(--surface-2)' } : undefined}>
      <td data-label="Nombre">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, paddingLeft: sub ? 20 : 0, fontWeight: sub ? 400 : 600 }}>
          {sub && <ChevronRight size={14} />}{c.nombre}
        </span>
      </td>
      <td data-label="Nivel">{sub ? 'Subcanal' : 'Canal'}</td>
      <td data-label="Clientes">{uso[c.id] || 0}</td>
      <td data-label="Estado"><span className={`badge ${c.activo ? 'pagado' : 'pendiente'}`}>{c.activo ? 'Activo' : 'Inactivo'}</span></td>
      <td data-label="" style={{ display: 'flex', gap: 6 }}>
        <button className="chip" onClick={() => { setErrorForm(''); setForm({ id: c.id, nivel: sub ? 'subcanal' : 'canal', nombre: c.nombre, padreId: c.padre_id || '', orden: c.orden }) }}><Pencil size={13} /> Editar</button>
        <button className="chip" onClick={() => alternarActivo(c)}>{c.activo ? 'Desactivar' : 'Activar'}</button>
      </td>
    </tr>
  )

  return (
    <div>
      <div className="pagina-cabecera">
        <h2>Canales y subcanales</h2>
        <button className="btn" onClick={() => { setErrorForm(''); setForm({ ...VACIO }) }}><Plus size={16} strokeWidth={2.4} /> Agregar</button>
      </div>
      <p className="pagina-sub">Agrupa a tus clientes (por ejemplo: Redes sociales › Instagram). Después podrás dirigir promociones, descuentos y cupones a un canal sin editar cliente por cliente.</p>
      {error && <div className="aviso-error">{error}</div>}

      <div style={{ position: 'relative', maxWidth: 420, marginBottom: 16 }}>
        <Search size={15} style={{ position: 'absolute', left: 12, top: 12, color: 'var(--muted)' }} />
        <input className="input" style={{ paddingLeft: 34 }} placeholder="Buscar por canal o subcanal" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
      </div>

      <table className="table-cards">
        <thead><tr><th>Nombre</th><th>Nivel</th><th>Clientes</th><th>Estado</th><th></th></tr></thead>
        <tbody>
          {canales === null && !error && <tr><td data-label="" colSpan={5} style={{ textAlign: 'center', color: 'var(--muted)' }}>Cargando…</td></tr>}
          {canales && visibles.length === 0 && <tr><td data-label="" colSpan={5} style={{ textAlign: 'center', color: 'var(--muted)' }}>{q ? 'Sin resultados.' : 'Aún no hay canales. Crea el primero con "Agregar".'}</td></tr>}
          {visibles.map((r) => [fila(r, false), ...r.hijos.map((h) => fila(h, true))])}
        </tbody>
      </table>

      {form && (
        <Modal title={form.id ? 'Editar' : 'Crear canal'} onClose={() => setForm(null)} width={420}>
          <form onSubmit={guardar} className="cuenta-form">
            {!form.id && (
              <label>Elegir nivel
                <select className="input" value={form.nivel} onChange={(e) => setForm({ ...form, nivel: e.target.value })}>
                  <option value="canal">Canal</option>
                  <option value="subcanal">Subcanal</option>
                </select>
              </label>
            )}
            {form.nivel === 'subcanal' && !form.id && (
              <label>Canal
                <select className="input" required value={form.padreId} onChange={(e) => setForm({ ...form, padreId: e.target.value })}>
                  <option value="">Elige un canal…</option>
                  {arbol.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}
                </select>
              </label>
            )}
            <label>Nombre del {form.nivel}
              <input className="input" required autoFocus maxLength={60} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} placeholder={`Ingresa el nombre del ${form.nivel}`} />
            </label>
            <label>Orden
              <input className="input" type="number" min={0} step={1} value={form.orden} onChange={(e) => setForm({ ...form, orden: e.target.value })} />
            </label>
            {errorForm && <div className="aviso-error">{errorForm}</div>}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="chip" onClick={() => setForm(null)}>Cancelar</button>
              <button className="btn" type="submit" disabled={guardando || !form.nombre.trim()}>{guardando ? 'Guardando…' : form.id ? 'Guardar' : `Crear ${form.nivel}`}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
