// Formulario de un grupo de toppings o de modificadores (crear o editar), en panel lateral.
import { useState } from 'react'
import { Plus, Trash2, ChevronUp, ChevronDown } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { PanelLateral } from '../pages/config/comun'
import { mensajeErrorReservas, formatearSoles } from '../lib/reservas'
import { TIPOS_GRUPO, validarGrupo, payloadGrupo } from '../lib/gruposOpciones'

export default function FormGrupoOpciones({ tipo, empresaId, grupo, toppings = [], onGuardado, onClose }) {
  const t = TIPOS_GRUPO[tipo]
  const [f, setF] = useState(() => grupo ? {
    ...grupo, descripcion: grupo.descripcion || '',
    opciones: (grupo.opciones || []).map((o) => ({ ...o, precio: o.precio == null ? '' : String(o.precio) })),
  } : { nombre: '', descripcion: '', minimo: tipo === 'modificador' ? 1 : 0, maximo: tipo === 'modificador' ? 1 : 3, max_por_opcion: 1, activo: true, opciones: [] })
  const [elegir, setElegir] = useState('')
  const [aviso, setAviso] = useState(''); const [ocupado, setOcupado] = useState(false)
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  const editar = (i, k, v) => setF((x) => ({ ...x, opciones: x.opciones.map((o, j) => (j === i ? { ...o, [k]: v } : o)) }))
  const quitar = (i) => setF((x) => ({ ...x, opciones: x.opciones.filter((_, j) => j !== i) }))
  const mover = (i, d) => setF((x) => { const a = [...x.opciones]; [a[i], a[i + d]] = [a[i + d], a[i]]; return { ...x, opciones: a } })
  const libres = toppings.filter((p) => !f.opciones.some((o) => o.producto_id === p.id))
  const prod = (id) => toppings.find((p) => p.id === id)

  async function guardar() {
    const err = validarGrupo(f, tipo)
    if (err) return setAviso(err)
    setOcupado(true); setAviso('')
    const { data, error } = await supabase.rpc('guardar_grupo_opciones', { p_empresa: empresaId, p: payloadGrupo(f, tipo) })
    setOcupado(false)
    if (error) return setAviso(mensajeErrorReservas(error, 'guardar el grupo'))
    onGuardado(data)
  }

  return (
    <PanelLateral titulo={grupo ? `Editar ${t.singular}` : `Nuevo ${t.singular}`} onClose={onClose}>
      <div className="grupo-form">
        <h3 className="prod-panel-titulo">{grupo ? `Editar ${t.singular}` : `Nuevo ${t.singular}`}</h3>
        <p className="cfg-ayuda-texto">{t.ayuda}</p>
        <label>Nombre<input className="input" maxLength={60} value={f.nombre} onChange={(e) => set('nombre', e.target.value)}
          placeholder={tipo === 'modificador' ? 'Ej. Término de la carne' : 'Ej. Adicionales'} autoFocus /></label>
        <label>Descripción <small className="cfg-tenue">(opcional, se muestra al vender)</small>
          <input className="input" maxLength={200} value={f.descripcion} onChange={(e) => set('descripcion', e.target.value)} /></label>
        <div className="grid-3">
          <label>Mínimo<input className="input" type="number" min={0} max={50} value={f.minimo} onChange={(e) => set('minimo', e.target.value)} /></label>
          <label>Máximo<input className="input" type="number" min={1} max={50} value={f.maximo} onChange={(e) => set('maximo', e.target.value)} /></label>
          <label>Máx. por {t.opcion}<input className="input" type="number" min={1} max={50} value={f.max_por_opcion} onChange={(e) => set('max_por_opcion', e.target.value)} /></label>
        </div>
        <small className="cfg-ayuda-texto">Con mínimo 0 el grupo es opcional; con mínimo 1 o más, es obligatorio elegir al vender.</small>

        <h4>{tipo === 'modificador' ? 'Modificadores' : 'Toppings'}</h4>
        {!f.opciones.length && <p className="cfg-tenue">Aún no hay opciones.</p>}
        <div className="grupo-opciones">
          {f.opciones.map((o, i) => (
            <div key={o.id || o.producto_id || i} className="grupo-opcion">
              <span className="grupo-orden">
                <button type="button" className="icono-boton" aria-label="Subir" disabled={i === 0} onClick={() => mover(i, -1)}><ChevronUp size={14} /></button>
                <button type="button" className="icono-boton" aria-label="Bajar" disabled={i === f.opciones.length - 1} onClick={() => mover(i, 1)}><ChevronDown size={14} /></button>
              </span>
              {tipo === 'modificador'
                ? <input className="input" maxLength={60} placeholder="Nombre" value={o.nombre || ''} onChange={(e) => editar(i, 'nombre', e.target.value)} aria-label={`Nombre ${i + 1}`} />
                : <span className="grupo-opcion-nombre"><strong>{prod(o.producto_id)?.nombre || 'Topping'}</strong>
                    <small>{prod(o.producto_id) ? `Precio del topping ${formatearSoles(prod(o.producto_id).precio)}` : ''}</small></span>}
              <span className="grupo-precio"><span>S/</span>
                <input type="number" min={0} step="0.1" inputMode="decimal" value={o.precio} onChange={(e) => editar(i, 'precio', e.target.value)}
                  placeholder={tipo === 'modificador' ? '0.00' : String(prod(o.producto_id)?.precio ?? '')} aria-label={`Precio ${i + 1}`} /></span>
              <button type="button" className="icono-boton" aria-label="Quitar opción" onClick={() => quitar(i)}><Trash2 size={15} /></button>
            </div>
          ))}
        </div>
        {tipo === 'modificador' ? (
          <button type="button" className="btn secondary" onClick={() => set('opciones', [...f.opciones, { nombre: '', precio: '0' }])}><Plus size={15} /> Agregar modificador</button>
        ) : (
          <>
            {libres.length > 0 ? (
              <select className="input" value={elegir} aria-label="Agregar topping" onChange={(e) => {
                if (e.target.value) set('opciones', [...f.opciones, { producto_id: e.target.value, precio: '' }])
                setElegir('')
              }}>
                <option value="">+ Agregar topping…</option>
                {libres.map((p) => <option key={p.id} value={p.id}>{p.nombre} · {formatearSoles(p.precio)}</option>)}
              </select>
            ) : <small className="cfg-ayuda-texto">{toppings.length ? 'Ya agregaste todos los toppings.' : 'No hay productos de tipo Topping. Créalos en Productos (Tipo: Topping).'}</small>}
            <small className="cfg-ayuda-texto">Deja el precio vacío para usar el precio del topping.</small>
          </>
        )}
        <label className="prod-interruptores"><span><input type="checkbox" checked={f.activo !== false} onChange={(e) => set('activo', e.target.checked)} /> Grupo activo</span></label>
        {aviso && <div className="aviso-error" role="alert">{aviso}</div>}
        <div className="prod-panel-pie">
          <button className="btn secondary" onClick={onClose}>Cancelar</button>
          <button className="btn" onClick={guardar} disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </div>
    </PanelLateral>
  )
}
