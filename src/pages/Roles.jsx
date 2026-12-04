import { useEffect, useMemo, useState } from 'react'
import { Plus, Lock, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useEmpresa } from '../lib/EmpresaContext'
import { agruparPermisos, alternarPermiso, alternarGrupo, validarRol } from '../lib/permisos'
import Modal from '../components/Modal'

export default function Roles() {
  const { empresaActual } = useEmpresa()
  const [roles, setRoles] = useState(null)
  const [permisos, setPermisos] = useState([])
  const [porRol, setPorRol] = useState({}) // rol_id -> Set de claves
  const [error, setError] = useState('')
  const [editor, setEditor] = useState(null) // { id|null, nombre, seleccion, soloLectura }
  const [errorForm, setErrorForm] = useState('')
  const [guardando, setGuardando] = useState(false)

  const grupos = useMemo(() => agruparPermisos(permisos), [permisos])

  async function cargar() {
    if (!empresaActual) return
    const [r, p] = await Promise.all([
      supabase.from('roles').select('id, nombre, es_base, rol_permisos(permiso)').eq('empresa_id', empresaActual.id).order('es_base', { ascending: false }).order('nombre'),
      supabase.from('permisos').select('clave, modulo, descripcion').order('clave'),
    ])
    if (r.error || p.error) { setError(`No se pudieron cargar los roles: ${(r.error || p.error).message}`); return }
    setError('')
    setPermisos(p.data)
    setRoles(r.data)
    setPorRol(Object.fromEntries(r.data.map((x) => [x.id, new Set(x.rol_permisos.map((rp) => rp.permiso))])))
  }
  useEffect(() => { cargar() }, [empresaActual?.id])

  function abrir(rol) {
    setErrorForm('')
    setEditor(rol
      ? { id: rol.id, nombre: rol.nombre, seleccion: new Set(porRol[rol.id]), soloLectura: rol.es_base }
      : { id: null, nombre: '', seleccion: new Set(), soloLectura: false })
  }

  async function guardar(ev) {
    ev.preventDefault()
    const msg = validarRol(editor.nombre, editor.seleccion, roles, editor.id)
    if (msg) { setErrorForm(msg); return }
    setGuardando(true); setErrorForm('')
    let rolId = editor.id
    if (rolId) {
      const { error: e } = await supabase.from('roles').update({ nombre: editor.nombre.trim() }).eq('id', rolId)
      if (e) { setGuardando(false); setErrorForm(e.message); return }
    } else {
      const { data, error: e } = await supabase.from('roles').insert({ empresa_id: empresaActual.id, nombre: editor.nombre.trim() }).select('id').single()
      if (e) { setGuardando(false); setErrorForm(e.code === '42501' ? 'No tienes permiso para crear roles.' : e.message); return }
      rolId = data.id
    }
    // los permisos se reemplazan completos: primero se borran, luego se insertan
    const del = await supabase.from('rol_permisos').delete().eq('rol_id', rolId)
    const ins = del.error ? del : await supabase.from('rol_permisos').insert([...editor.seleccion].map((permiso) => ({ rol_id: rolId, permiso })))
    setGuardando(false)
    if (ins.error) { setErrorForm(`El rol se guardó pero sus permisos no: ${ins.error.message}. Ábrelo de nuevo y guarda otra vez.`); cargar(); return }
    setEditor(null); cargar()
  }

  async function eliminar() {
    if (!confirm(`¿Eliminar el rol "${editor.nombre}"? No se puede si todavía hay personas con este rol.`)) return
    setGuardando(true)
    const { error: e } = await supabase.from('roles').delete().eq('id', editor.id)
    setGuardando(false)
    if (e) { setErrorForm(e.code === '23503' ? 'Hay personas con este rol. Cámbiales el rol primero.' : e.message); return }
    setEditor(null); cargar()
  }

  return (
    <div>
      <div className="pagina-cabecera">
        <h2>Roles y permisos</h2>
        <button className="btn" onClick={() => abrir(null)}><Plus size={16} strokeWidth={2.4} /> Nuevo rol</button>
      </div>
      <p className="pagina-sub">Qué puede hacer cada persona. Los roles base no se editan; crea uno propio para personalizar.</p>
      {error && <div className="aviso-error">{error}</div>}

      <table className="table-cards">
        <thead><tr><th>Rol</th><th>Tipo</th><th>Permisos</th><th></th></tr></thead>
        <tbody>
          {roles === null && !error && <tr><td data-label="" colSpan={4} style={{ textAlign: 'center', color: 'var(--muted)' }}>Cargando…</td></tr>}
          {roles?.map((r) => (
            <tr key={r.id}>
              <td data-label="Rol">{r.nombre}</td>
              <td data-label="Tipo">{r.es_base ? <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><Lock size={13} /> Base</span> : 'Propio'}</td>
              <td data-label="Permisos">{porRol[r.id]?.size ?? 0} de {permisos.length}</td>
              <td data-label=""><button className="chip" onClick={() => abrir(r)}>{r.es_base ? 'Ver' : 'Editar'}</button></td>
            </tr>
          ))}
        </tbody>
      </table>

      {editor && (
        <Modal title={editor.id ? (editor.soloLectura ? 'Rol base' : 'Editar rol') : 'Nuevo rol'} onClose={() => setEditor(null)} width={560}>
          <form onSubmit={guardar} className="cuenta-form">
            <label>Nombre
              <input className="input" required disabled={editor.soloLectura} value={editor.nombre} maxLength={40}
                onChange={(e) => setEditor({ ...editor, nombre: e.target.value })} />
            </label>
            <div style={{ maxHeight: '45vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {grupos.map((g) => (
                <fieldset key={g.modulo} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '8px 12px' }}>
                  <legend style={{ fontSize: 13, fontWeight: 700, padding: '0 6px' }}>
                    {g.etiqueta}
                    {!editor.soloLectura && (
                      <button type="button" className="chip" style={{ marginLeft: 8 }} onClick={() => setEditor({ ...editor, seleccion: alternarGrupo(editor.seleccion, g) })}>todos</button>
                    )}
                  </legend>
                  {g.items.map((p) => (
                    <label key={p.clave} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, fontWeight: 400 }}>
                      <input type="checkbox" disabled={editor.soloLectura} checked={editor.seleccion.has(p.clave)}
                        onChange={() => setEditor({ ...editor, seleccion: alternarPermiso(editor.seleccion, p.clave) })} />
                      {p.descripcion}
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>
            {errorForm && <div className="aviso-error">{errorForm}</div>}
            {!editor.soloLectura && (
              <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between' }}>
                {editor.id ? <button type="button" className="chip" style={{ color: 'var(--red)' }} onClick={eliminar} disabled={guardando}><Trash2 size={13} /> Eliminar</button> : <span />}
                <button className="btn" type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
              </div>
            )}
          </form>
        </Modal>
      )}
    </div>
  )
}
