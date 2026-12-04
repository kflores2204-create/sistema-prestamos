import { useEffect, useState } from 'react'
import { Plus, Pencil } from 'lucide-react'
import { getAccessToken } from '../lib/supabase'
import { useEmpresa } from '../lib/EmpresaContext'
import { PAQUETES, PAQUETES_PROXIMOS, PLANTILLAS, slugDeNombre } from '../lib/paquetes'
import { PAQUETES_POR_DEFECTO } from '../modulos/registro'
import Modal from '../components/Modal'

async function api(metodo, cuerpo) {
  const token = await getAccessToken()
  const res = await fetch('/api/negocios', {
    method: metodo,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Error inesperado')
  return data
}

function SelectorModulos({ valor, onChange }) {
  const alternar = (id) => onChange(valor.includes(id) ? valor.filter((x) => x !== id) : [...valor, id])
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {PAQUETES.map((p) => (
        <label key={p.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', opacity: p.obligatorio ? 0.7 : 1 }}>
          <input type="checkbox" checked={valor.includes(p.id)} disabled={p.obligatorio} onChange={() => alternar(p.id)} style={{ marginTop: 3 }} />
          <span><strong>{p.nombre}</strong><br /><small style={{ color: 'var(--muted)' }}>{p.detalle}</small></span>
        </label>
      ))}
      {PAQUETES_PROXIMOS.length > 0 && (
        <small style={{ color: 'var(--muted)' }}>Próximamente: {PAQUETES_PROXIMOS.join(', ')}.</small>
      )}
    </div>
  )
}

export default function Negocios() {
  const { recargar } = useEmpresa()
  const [negocios, setNegocios] = useState(null)
  const [error, setError] = useState('')
  const [form, setForm] = useState(null) // { id?, nombre, slug, plantilla, paquetes }
  const [guardando, setGuardando] = useState(false)
  const [errorForm, setErrorForm] = useState('')

  async function cargar() {
    try { setNegocios((await api('GET')).negocios); setError('') }
    catch (e) { setError(e.message) }
  }
  useEffect(() => { cargar() }, [])

  const nuevo = () => { setErrorForm(''); setForm({ nombre: '', slug: '', slugManual: false, plantilla: 'restaurante', paquetes: PLANTILLAS.find((p) => p.id === 'restaurante').paquetes }) }
  const editar = (n) => { setErrorForm(''); setForm({ id: n.id, nombre: n.nombre, paquetes: n.paquetes?.length ? n.paquetes : PAQUETES_POR_DEFECTO }) }

  function elegirPlantilla(id) {
    setForm((f) => ({ ...f, plantilla: id, paquetes: PLANTILLAS.find((p) => p.id === id).paquetes }))
  }

  async function guardar(ev) {
    ev.preventDefault()
    setGuardando(true); setErrorForm('')
    try {
      if (form.id) await api('PATCH', { empresa_id: form.id, paquetes: form.paquetes })
      else await api('POST', { nombre: form.nombre, slug: form.slug || slugDeNombre(form.nombre), paquetes: form.paquetes })
      setForm(null); await cargar(); recargar()
    } catch (e) { setErrorForm(e.message) }
    setGuardando(false)
  }

  const nombresPaquetes = (n) => (n.paquetes?.length ? n.paquetes : PAQUETES_POR_DEFECTO)
    .map((id) => PAQUETES.find((p) => p.id === id)?.nombre).filter(Boolean).join(' · ')

  return (
    <div>
      <div className="pagina-cabecera">
        <h2>Negocios</h2>
        {!error && <button className="btn" onClick={nuevo}><Plus size={16} strokeWidth={2.4} /> Nuevo negocio</button>}
      </div>
      <p className="pagina-sub">Cada negocio muestra solo los módulos que le actives aquí. Puedes cambiarlos cuando quieras.</p>
      {error && <div className="aviso-error">{error}</div>}

      {!error && (
        <table className="table-cards">
          <thead><tr><th>Negocio</th><th>Módulos</th><th></th></tr></thead>
          <tbody>
            {negocios === null && <tr><td data-label="" colSpan={3} style={{ textAlign: 'center', color: 'var(--muted)' }}>Cargando…</td></tr>}
            {(negocios || []).map((n) => (
              <tr key={n.id}>
                <td data-label="Negocio"><strong>{n.nombre}</strong><br /><small style={{ color: 'var(--muted)' }}>{n.slug}</small></td>
                <td data-label="Módulos">{nombresPaquetes(n)}</td>
                <td data-label=""><button className="chip" onClick={() => editar(n)}><Pencil size={13} /> Módulos</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {form && (
        <Modal title={form.id ? `Módulos de ${form.nombre}` : 'Nuevo negocio'} onClose={() => setForm(null)} width={460}>
          <form onSubmit={guardar} className="cuenta-form">
            {!form.id && (
              <>
                <label>Nombre del negocio
                  <input className="input" required autoFocus maxLength={80} value={form.nombre}
                    onChange={(e) => setForm({ ...form, nombre: e.target.value, slug: form.slugManual ? form.slug : slugDeNombre(e.target.value) })} />
                </label>
                <label>Código
                  <input className="input" required maxLength={40} value={form.slug}
                    onChange={(e) => setForm({ ...form, slug: slugDeNombre(e.target.value), slugManual: true })} />
                </label>
                <label>Tipo de negocio
                  <select className="input" value={form.plantilla} onChange={(e) => elegirPlantilla(e.target.value)}>
                    {PLANTILLAS.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                  </select>
                </label>
              </>
            )}
            <div>
              <div style={{ fontWeight: 600, marginBottom: 8 }}>Módulos</div>
              <SelectorModulos valor={form.paquetes} onChange={(paquetes) => setForm({ ...form, paquetes })} />
            </div>
            {errorForm && <div className="aviso-error">{errorForm}</div>}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="chip" onClick={() => setForm(null)}>Cancelar</button>
              <button className="btn" type="submit" disabled={guardando || (!form.id && !form.nombre.trim())}>{guardando ? 'Guardando…' : form.id ? 'Guardar' : 'Crear negocio'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
