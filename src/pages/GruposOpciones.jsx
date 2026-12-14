// Ventas › Productos › (tuerca) Grupos de toppings / de modificadores, como IDPOS: tarjetas con reglas,
// número de opciones y de productos asociados. Al entrar a un grupo se ven sus opciones y sus productos.
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, Navigate } from 'react-router-dom'
import { ArrowLeft, Plus, Search, MoreHorizontal, Pencil, Trash2, Power, FileSpreadsheet } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useEmpresa } from '../lib/EmpresaContext'
import Modal from '../components/Modal'
import Desplegable from '../components/Desplegable'
import FormGrupoOpciones from '../components/FormGrupoOpciones'
import ExcelGrupos from '../components/ExcelGrupos'
import { mensajeErrorReservas } from '../lib/reservas'
import { TIPOS_GRUPO, tipoDeRuta, reglasCortas, productosAsociados } from '../lib/gruposOpciones'

export function useGruposOpciones(empresaId, tipo) {
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const cargar = useCallback(async () => {
    if (!empresaId || !tipo) return
    const [g, o, pg, gc, p, c] = await Promise.all([
      supabase.from('grupos_opciones').select('*').eq('empresa_id', empresaId).eq('tipo', tipo).order('nombre'),
      supabase.from('grupo_opcion_items').select('id, grupo_id, producto_id, nombre').eq('empresa_id', empresaId),
      supabase.from('producto_grupos').select('producto_id, grupo_id').eq('empresa_id', empresaId),
      supabase.from('grupo_categorias').select('categoria_id, grupo_id').eq('empresa_id', empresaId),
      supabase.from('productos').select('id, nombre, sku, categoria_id, clase').eq('empresa_id', empresaId).is('eliminado_en', null),
      supabase.from('categorias').select('id, nombre, padre_id').eq('empresa_id', empresaId),
    ])
    const e = g.error || o.error || pg.error || gc.error || p.error || c.error
    if (e) { setError(mensajeErrorReservas(e, 'cargar los grupos')); setDatos({ grupos: [] }); return }
    setError('')
    setDatos({
      grupos: g.data.map((x) => {
        const asociados = productosAsociados(p.data, c.data, pg.data.filter((y) => y.grupo_id === x.id).map((y) => y.producto_id),
          gc.data.filter((y) => y.grupo_id === x.id).map((y) => y.categoria_id))
        return { ...x, opciones: o.data.filter((y) => y.grupo_id === x.id), asociados }
      }),
      productos: p.data,
    })
  }, [empresaId, tipo])
  useEffect(() => { cargar() }, [cargar])
  return { datos, error, cargar }
}

export default function GruposOpciones() {
  const { tipo: ruta } = useParams()
  const tipo = tipoDeRuta(ruta)
  const navegar = useNavigate()
  const { empresaActual } = useEmpresa()
  const { datos, error, cargar } = useGruposOpciones(empresaActual?.id, tipo)
  const [form, setForm] = useState(null)
  const [menu, setMenu] = useState(null)
  const [borrar, setBorrar] = useState(null)
  const [buscar, setBuscar] = useState('')
  const [aviso, setAviso] = useState('')
  const [excel, setExcel] = useState(false)
  const [ok, setOk] = useState('')
  if (!tipo) return <Navigate to="/ventas/productos" replace />
  const t = TIPOS_GRUPO[tipo]
  const q = buscar.trim().toLowerCase()
  const nombreProd = Object.fromEntries((datos?.productos || []).map((p) => [p.id, p.nombre.toLowerCase()]))
  const lista = (datos?.grupos || []).filter((g) => !q || g.nombre.toLowerCase().includes(q) || g.asociados.some((id) => nombreProd[id]?.includes(q)))

  async function alternar(g) {
    const { error: e } = await supabase.from('grupos_opciones').update({ activo: !g.activo }).eq('id', g.id)
    if (e) setAviso(mensajeErrorReservas(e, 'cambiar el grupo')); cargar()
  }
  async function eliminar() {
    const { error: e } = await supabase.from('grupos_opciones').delete().eq('id', borrar.id)
    setBorrar(null)
    if (e) return setAviso(mensajeErrorReservas(e, 'eliminar el grupo'))
    cargar()
  }

  return (
    <div className="prod-pagina">
      <div className="pagina-cabecera">
        <div><Link to="/ventas/productos" className="enlace-volver"><ArrowLeft size={15} /> Productos</Link><h2>{t.titulo}</h2></div>
        <span className="cfg-acciones">
          <button className="btn secondary" onClick={() => setExcel(true)}><FileSpreadsheet size={15} /> Carga masiva</button>
          <button className="btn" onClick={() => setForm({})}><Plus size={16} /> Agregar</button>
        </span>
      </div>
      {(error || aviso) && <div className="aviso-error" role="alert">{error || aviso}</div>}
      {ok && <div className="aviso-ok" role="status">{ok}</div>}
      <div className="prod-filtros"><div className="search-box grupo-buscar"><Search size={16} aria-hidden="true" />
        <input className="input" placeholder={`Buscar por ${t.singular} y productos`} value={buscar} onChange={(e) => setBuscar(e.target.value)} aria-label="Buscar" /></div></div>
      {datos === null ? <p className="pagina-sub">Cargando…</p> : !lista.length ? (
        <p className="cfg-tenue">{datos.grupos.length ? 'Ningún grupo coincide.' : `Aún no hay grupos. Usa «Agregar» para crear el primero.`}</p>
      ) : (
        <div className="grupo-tarjetas">
          {lista.map((g) => (
            <article key={g.id} className={`grupo-tarjeta ${g.activo ? '' : 'inactiva'}`}>
              <header>
                <button className="grupo-tarjeta-titulo" onClick={() => navegar(`/ventas/productos/grupos/${t.ruta}/${g.id}`)}>
                  <strong>{g.nombre}</strong><span>{reglasCortas(g)}{!g.activo && ' · Inactivo'}</span></button>
                <span className="prod-menu-envoltura">
                  <button className="icono-boton cfg-boton-borde" aria-label={`Opciones de ${g.nombre}`} onClick={() => setMenu(menu === g.id ? null : g.id)}><MoreHorizontal size={16} /></button>
                  {menu === g.id && <Desplegable onCerrar={() => setMenu(null)}>
                    <button onClick={() => setForm(g)}><Pencil size={15} /> Editar</button>
                    <button onClick={() => alternar(g)}><Power size={15} /> {g.activo ? 'Desactivar' : 'Activar'}</button>
                    <button onClick={() => setBorrar(g)}><Trash2 size={15} /> Eliminar</button>
                  </Desplegable>}
                </span>
              </header>
              <button className="grupo-tarjeta-cuerpo" onClick={() => navegar(`/ventas/productos/grupos/${t.ruta}/${g.id}`)}>
                <span><small>N {tipo === 'modificador' ? 'Modificadores' : 'Toppings'}</small><strong>{g.opciones.length}</strong></span>
                <span><small>N Productos asociados</small><strong>{g.asociados.length}</strong></span>
              </button>
            </article>
          ))}
        </div>
      )}
      {form && <FormGrupoOpciones tipo={tipo} empresaId={empresaActual.id} grupo={form.id ? form : null}
        onClose={() => setForm(null)} onGuardado={(id) => { const nuevo = !form.id; setForm(null); if (nuevo) navegar(`/ventas/productos/grupos/${t.ruta}/${id}`); else cargar() }} />}
      {excel && <ExcelGrupos empresa={empresaActual} onClose={() => setExcel(false)} onImportado={(m) => { setExcel(false); setOk(m); setTimeout(() => setOk(''), 4000); cargar() }} />}
      {borrar && (
        <Modal title="Eliminar grupo" onClose={() => setBorrar(null)}>
          <p>¿Eliminar <strong>{borrar.nombre}</strong>?{borrar.asociados.length > 0 && ` Se quitará de ${borrar.asociados.length} producto(s).`} Las órdenes ya vendidas conservan lo elegido.</p>
          <div className="cfg-acciones"><button className="btn secondary" onClick={() => setBorrar(null)}>Cancelar</button><button className="btn cita-btn-peligro" onClick={eliminar}>Eliminar</button></div>
        </Modal>
      )}
    </div>
  )
}
