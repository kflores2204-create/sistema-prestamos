// Ventas › Productos › (tuerca) Configurar grupos de toppings / de modificadores.
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams, Navigate } from 'react-router-dom'
import { ArrowLeft, Plus, Pencil, Trash2, Search } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useEmpresa } from '../lib/EmpresaContext'
import Modal from '../components/Modal'
import FormGrupoOpciones from '../components/FormGrupoOpciones'
import { Interruptor } from './config/comun'
import { mensajeErrorReservas } from '../lib/reservas'
import { TIPOS_GRUPO, tipoDeRuta, textoReglas, nombreOpcion } from '../lib/gruposOpciones'

export function useGruposOpciones(empresaId, tipo) {
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const cargar = useCallback(async () => {
    if (!empresaId) return
    const [g, o, pg, t] = await Promise.all([
      supabase.from('grupos_opciones').select('*').eq('empresa_id', empresaId).eq('tipo', tipo).order('nombre'),
      supabase.from('grupo_opcion_items').select('*').eq('empresa_id', empresaId).order('orden'),
      supabase.from('producto_grupos').select('producto_id, grupo_id, orden').eq('empresa_id', empresaId),
      supabase.from('productos').select('id, nombre, sku, precio, activo').eq('empresa_id', empresaId).eq('clase', 'topping').is('eliminado_en', null).order('nombre'),
    ])
    const e = g.error || o.error || pg.error || t.error
    if (e) { setError(mensajeErrorReservas(e, 'cargar los grupos')); setDatos({ grupos: [], toppings: [] }); return }
    setError('')
    setDatos({
      grupos: g.data.map((x) => ({ ...x, opciones: o.data.filter((y) => y.grupo_id === x.id), productos: pg.data.filter((y) => y.grupo_id === x.id).length })),
      toppings: t.data, asignaciones: pg.data,
    })
  }, [empresaId, tipo])
  useEffect(() => { cargar() }, [cargar])
  return { datos, error, cargar }
}

export default function GruposOpciones() {
  const { tipo: ruta } = useParams()
  const tipo = tipoDeRuta(ruta)
  const { empresaActual } = useEmpresa()
  const { datos, error, cargar } = useGruposOpciones(empresaActual?.id, tipo)
  const [form, setForm] = useState(null)
  const [borrar, setBorrar] = useState(null)
  const [buscar, setBuscar] = useState('')
  const [aviso, setAviso] = useState(''); const [ok, setOk] = useState('')
  if (!tipo) return <Navigate to="/ventas/productos" replace />
  const t = TIPOS_GRUPO[tipo]
  const q = buscar.trim().toLowerCase()
  const lista = (datos?.grupos || []).filter((g) => !q || g.nombre.toLowerCase().includes(q))

  function avisar(m) { setOk(m); setTimeout(() => setOk(''), 2500) }
  async function alternar(g, v) {
    const { error: e } = await supabase.from('grupos_opciones').update({ activo: v }).eq('id', g.id)
    if (e) setAviso(mensajeErrorReservas(e, 'cambiar el grupo')); cargar()
  }
  async function eliminar() {
    const { error: e } = await supabase.from('grupos_opciones').delete().eq('id', borrar.id)
    setBorrar(null)
    if (e) return setAviso(mensajeErrorReservas(e, 'eliminar el grupo'))
    avisar('Grupo eliminado.'); cargar()
  }

  return (
    <div className="prod-pagina">
      <div className="pagina-cabecera">
        <div><Link to="/ventas/productos" className="enlace-volver"><ArrowLeft size={15} /> Productos</Link><h2>{t.titulo}</h2>
          <p className="pagina-sub">{t.ayuda}</p></div>
        <button className="btn" onClick={() => setForm({})}><Plus size={16} /> Crear grupo</button>
      </div>
      {(error || aviso) && <div className="aviso-error" role="alert">{error || aviso}</div>}
      {ok && <div className="aviso-ok" role="status">{ok}</div>}
      <div className="prod-filtros"><div className="search-box"><Search size={16} aria-hidden="true" />
        <input className="input" placeholder="Busca un grupo" value={buscar} onChange={(e) => setBuscar(e.target.value)} aria-label="Buscar grupo" /></div></div>
      {datos === null ? <p className="pagina-sub">Cargando…</p> : (
        <div className="cfg-tabla-envoltura">
          <table className="cfg-tabla">
            <thead><tr><th>Grupo</th><th>{tipo === 'modificador' ? 'Modificadores' : 'Toppings'}</th><th>Reglas</th><th>Productos</th><th>Activo</th><th aria-label="Acciones" /></tr></thead>
            <tbody>
              {!lista.length && <tr><td colSpan={6} className="cfg-tenue">{datos.grupos.length ? 'Ningún grupo coincide.' : 'Aún no hay grupos. Usa «Crear grupo».'}</td></tr>}
              {lista.map((g) => (
                <tr key={g.id}>
                  <td><strong>{g.nombre}</strong>{g.descripcion && <small className="cfg-tenue grupo-desc">{g.descripcion}</small>}</td>
                  <td className="grupo-resumen">{g.opciones.map((o) => nombreOpcion(o, datos.toppings)).join(', ')}</td>
                  <td><span className={`prod-tipo ${g.minimo > 0 ? 'prod-tipo-combo' : 'prod-tipo-simple'}`}>{textoReglas(g)}</span></td>
                  <td>{g.productos}</td>
                  <td><Interruptor valor={g.activo} onCambio={(v) => alternar(g, v)} etiqueta={`Activar ${g.nombre}`} /></td>
                  <td className="cfg-acciones-fila">
                    <button className="icono-boton" aria-label={`Editar ${g.nombre}`} onClick={() => setForm(g)}><Pencil size={16} /></button>
                    <button className="icono-boton" aria-label={`Eliminar ${g.nombre}`} onClick={() => setBorrar(g)}><Trash2 size={16} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {form && <FormGrupoOpciones tipo={tipo} empresaId={empresaActual.id} grupo={form.id ? form : null} toppings={datos?.toppings || []}
        onClose={() => setForm(null)} onGuardado={() => { setForm(null); avisar('Grupo guardado.'); cargar() }} />}
      {borrar && (
        <Modal title="Eliminar grupo" onClose={() => setBorrar(null)}>
          <p>¿Eliminar <strong>{borrar.nombre}</strong>?{borrar.productos > 0 && ` Se quitará de ${borrar.productos} producto(s).`} Las órdenes ya vendidas conservan lo elegido.</p>
          <div className="cfg-acciones"><button className="btn secondary" onClick={() => setBorrar(null)}>Cancelar</button><button className="btn cita-btn-peligro" onClick={eliminar}>Eliminar</button></div>
        </Modal>
      )}
    </div>
  )
}
