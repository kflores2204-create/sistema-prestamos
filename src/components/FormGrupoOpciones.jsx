// Crear o editar los datos de un grupo de toppings o de modificadores (nombre, descripción, mínimo y máximo).
// Las opciones y los productos asociados se manejan dentro del grupo (GrupoDetalle), como en IDPOS.
import { useState } from 'react'
import { supabase } from '../lib/supabase'
import Modal from './Modal'
import { mensajeErrorReservas } from '../lib/reservas'
import { TIPOS_GRUPO, validarGrupo, payloadGrupo } from '../lib/gruposOpciones'

export default function FormGrupoOpciones({ tipo, empresaId, grupo, onGuardado, onClose }) {
  const t = TIPOS_GRUPO[tipo]
  const [f, setF] = useState(() => grupo
    ? { id: grupo.id, nombre: grupo.nombre, descripcion: grupo.descripcion || '', minimo: grupo.minimo, maximo: grupo.maximo, activo: grupo.activo }
    : { nombre: '', descripcion: '', minimo: tipo === 'modificador' ? 1 : 0, maximo: 1, activo: true })
  const [aviso, setAviso] = useState(''); const [ocupado, setOcupado] = useState(false)
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  const obligatorio = Number(f.minimo) > 0

  async function guardar() {
    const err = validarGrupo(f)
    if (err) return setAviso(err)
    setOcupado(true); setAviso('')
    const { data, error } = await supabase.rpc('guardar_grupo_opciones', { p_empresa: empresaId, p: payloadGrupo(f, tipo) })
    setOcupado(false)
    if (error) return setAviso(mensajeErrorReservas(error, 'guardar el grupo'))
    onGuardado(data)
  }

  return (
    <Modal title={grupo ? `Editar ${t.singular}` : `Agregar ${t.singular}`} onClose={onClose} width={480}>
      <div className="grupo-form">
        <label>Nombre<input className="input" maxLength={60} value={f.nombre} onChange={(e) => set('nombre', e.target.value)}
          placeholder={tipo === 'modificador' ? 'Ej. Término de la carne' : 'Ej. Selecciona el tipo de leche'} autoFocus /></label>
        <label>Descripción <small className="cfg-tenue">(opcional, se muestra al vender)</small>
          <input className="input" maxLength={200} value={f.descripcion} onChange={(e) => set('descripcion', e.target.value)} /></label>
        <div className="grupo-tipo" role="radiogroup" aria-label="¿Es obligatorio?">
          <button type="button" role="radio" aria-checked={!obligatorio} className={`chip ${!obligatorio ? 'chip-active' : ''}`} onClick={() => set('minimo', 0)}>Opcional</button>
          <button type="button" role="radio" aria-checked={obligatorio} className={`chip ${obligatorio ? 'chip-active' : ''}`} onClick={() => set('minimo', Math.max(1, Number(f.minimo) || 1))}>Obligatorio</button>
        </div>
        <div className="grid-2">
          <label>Mínimo<input className="input" type="number" min={0} max={50} value={f.minimo} onChange={(e) => set('minimo', e.target.value)} /></label>
          <label>Máximo<input className="input" type="number" min={1} max={50} value={f.maximo} onChange={(e) => set('maximo', e.target.value)} /></label>
        </div>
        <small className="cfg-ayuda-texto">Cuántos {tipo === 'modificador' ? 'modificadores' : 'toppings'} puede elegir el cliente en total. El límite de cada uno se define dentro del grupo.</small>
        {aviso && <div className="aviso-error" role="alert">{aviso}</div>}
        <div className="cfg-acciones">
          <button className="btn secondary" onClick={onClose}>Cancelar</button>
          <button className="btn" onClick={guardar} disabled={ocupado}>{ocupado ? 'Guardando…' : grupo ? 'Guardar' : 'Crear grupo'}</button>
        </div>
      </div>
    </Modal>
  )
}
