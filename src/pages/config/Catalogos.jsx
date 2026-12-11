// Catálogos: disponibles para tus canales y tipos de orden, con sus impuestos.
import { useCallback, useEffect, useState } from 'react'
import { Plus, Pencil } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import Modal from '../../components/Modal'
import { Encabezado, Interruptor, Vacio } from './comun'
import { mensajeError } from '../../lib/estructuraLocal'

const CANALES = [['punto_venta', 'Punto de ventas'], ['ecommerce', 'E-Commerce'], ['agregadores', 'Agregadores'], ['auto_atendido', 'Auto-atendido']]
const TIPOS = [['backoffice', 'Backoffice'], ['delivery_express', 'Delivery Express'], ['en_habitacion', 'En habitación'], ['envio', 'Envío'], ['recojo', 'Recojo'], ['en_mesa', 'En mesa']]
const nombre = (lista, id) => (lista.find(([v]) => v === id) || [id, id])[1]

export default function Catalogos({ empresa }) {
  const [lista, setLista] = useState(null)
  const [impuestos, setImpuestos] = useState([])
  const [editar, setEditar] = useState(null)
  const [error, setError] = useState('')
  const cargar = useCallback(async () => {
    const [c, i] = await Promise.all([
      supabase.from('catalogos').select('*').eq('empresa_id', empresa.id).order('creado_en'),
      supabase.from('impuestos').select('id, nombre, activo').eq('empresa_id', empresa.id).order('orden'),
    ])
    if (c.error) { setError(mensajeError(c.error, 'ver los catálogos')); setLista([]); return }
    setError(''); setLista(c.data); setImpuestos(i.data || [])
  }, [empresa.id])
  useEffect(() => { cargar() }, [cargar])
  async function alternar(c, v) {
    const { error: e } = await supabase.from('catalogos').update({ activo: v }).eq('id', c.id)
    if (e) setError(mensajeError(e, 'cambiar el catálogo')); cargar()
  }
  const lista2 = (l) => (l.length ? <ul className="cfg-puntos">{l.map((x) => <li key={x}>{x}</li>)}</ul> : '—')
  return (
    <section>
      <Encabezado titulo="Catálogos" detalle="Gestiona los catálogos disponibles para tus canales y tipos de orden.">
        <button className="btn" onClick={() => setEditar({})}><Plus size={16} /> Crear</button>
      </Encabezado>
      {error && <div className="aviso-error">{error}</div>}
      {!lista ? <Vacio>Cargando…</Vacio> : (
        <div className="cfg-tabla-envoltura">
          <table className="cfg-tabla">
            <thead><tr><th>Nombre</th><th>Activo</th><th>Impuestos</th><th>Canales de venta</th><th>Tipos de orden</th><th aria-label="Acciones" /></tr></thead>
            <tbody>{lista.map((c) => (
              <tr key={c.id}>
                <td><strong>{c.nombre}</strong></td>
                <td><Interruptor valor={c.activo} onCambio={(v) => alternar(c, v)} etiqueta={`Activar ${c.nombre}`} /></td>
                <td>{lista2(c.impuestos.map((id) => impuestos.find((i) => i.id === id)?.nombre).filter(Boolean))}</td>
                <td>{lista2(c.canales.map((x) => nombre(CANALES, x)))}</td>
                <td>{lista2(c.tipos_orden.map((x) => nombre(TIPOS, x)))}</td>
                <td><button className="icono-boton cfg-boton-borde" aria-label={`Editar ${c.nombre}`} onClick={() => setEditar(c)}><Pencil size={15} /></button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {editar && <EditarCatalogo empresa={empresa} catalogo={editar.id ? editar : null} impuestos={impuestos.filter((i) => i.activo || editar.impuestos?.includes(i.id))}
        onClose={() => setEditar(null)} onListo={() => { setEditar(null); cargar() }} />}
    </section>
  )
}

function EditarCatalogo({ empresa, catalogo, impuestos, onClose, onListo }) {
  const [f, setF] = useState({ nombre: catalogo?.nombre || '', impuestos: catalogo?.impuestos || [], canales: catalogo?.canales || ['punto_venta'], tipos_orden: catalogo?.tipos_orden || [] })
  const [aviso, setAviso] = useState('')
  const alt = (campo, v) => setF({ ...f, [campo]: f[campo].includes(v) ? f[campo].filter((x) => x !== v) : [...f[campo], v] })
  async function guardar(e) {
    e.preventDefault()
    if (!f.nombre.trim()) return setAviso('Escribe el nombre.')
    if (!f.canales.length) return setAviso('Elige al menos un canal de venta.')
    const datos = { nombre: f.nombre.trim().toUpperCase(), impuestos: f.impuestos, canales: f.canales, tipos_orden: f.tipos_orden }
    const { error } = catalogo
      ? await supabase.from('catalogos').update(datos).eq('id', catalogo.id)
      : await supabase.from('catalogos').insert({ ...datos, empresa_id: empresa.id })
    if (error) setAviso(error.code === '23505' ? 'Ya existe un catálogo con ese nombre.' : mensajeError(error, 'guardar el catálogo')); else onListo()
  }
  const grupo = (titulo, campo, opciones) => (
    <fieldset className="reservas-fieldset"><legend>{titulo}</legend>
      <div className="cfg-chips">{opciones.map(([v, n]) => <button key={v} type="button" className={`chip ${f[campo].includes(v) ? 'chip-active' : ''}`} aria-pressed={f[campo].includes(v)} onClick={() => alt(campo, v)}>{n}</button>)}</div>
    </fieldset>
  )
  return (
    <Modal title={catalogo ? 'Editar catálogo' : 'Crear catálogo'} onClose={onClose} width={560}>
      <form className="cuenta-form" onSubmit={guardar}>
        <label>Nombre<input className="input" autoFocus maxLength={40} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} /></label>
        {grupo('Impuestos', 'impuestos', impuestos.map((i) => [i.id, i.nombre]))}
        {grupo('Canales de venta', 'canales', CANALES)}
        {grupo('Tipos de orden', 'tipos_orden', TIPOS)}
        {aviso && <div className="aviso-error">{aviso}</div>}
        <button className="btn">Guardar</button>
      </form>
    </Modal>
  )
}
