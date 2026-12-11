// Organización: series de cada tipo de comprobante (por caja), credenciales (Nubefact / API SUNAT) y datos de la empresa.
import { useCallback, useEffect, useState } from 'react'
import { Plus, Info, Pencil, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import Modal from '../../components/Modal'
import { Encabezado, Pestanas, Vacio } from './comun'
import { agruparSeries, TIPOS_COMPROBANTE, nombreComprobante, validarSerie } from '../../lib/configuracion'
import { mensajeError } from '../../lib/estructuraLocal'
import { paquetesActivos } from '../../modulos/registro'
import { PAQUETES } from '../../lib/paquetes'
import { ETIQUETA_ROL } from '../../lib/configuracionGeneral'

const MANUAL_SUNAT = 'https://cpe.sunat.gob.pe/sites/default/files/inline-files/Manual-de-Consulta-Integrada-de-Comprobante-de-Pago-por-ServicioWEB_v2.pdf'

export default function Organizacion({ empresa, config, localId, onConfig, tabInicial }) {
  const [tab, setTab] = useState(['series', 'credenciales', 'empresa'].includes(tabInicial) ? tabInicial : 'series')
  return (
    <section>
      <Encabezado titulo="Organización" detalle="Gestiona las series de cada tipo de comprobante, tus credenciales de facturación y los datos de la empresa." />
      <Pestanas opciones={[['series', 'Series'], ['credenciales', 'Credenciales'], ['empresa', 'Empresa']]} valor={tab} onCambio={setTab} />
      {tab === 'series' && <Series localId={localId} />}
      {tab === 'credenciales' && <Credenciales empresaId={empresa.id} />}
      {tab === 'empresa' && <DatosEmpresa empresa={empresa} config={config} onConfig={onConfig} />}
    </section>
  )
}

function Series({ localId }) {
  const [series, setSeries] = useState(null)
  const [cajas, setCajas] = useState([])
  const [f, setF] = useState({ caja: '', serie: '', tipo: '' })
  const [nueva, setNueva] = useState(false)
  const [error, setError] = useState('')
  const cargar = useCallback(async () => {
    if (!localId) return
    const [s, c] = await Promise.all([
      supabase.from('series_comprobante').select('id, tipo, serie, caja_id, activo, ultimo_correlativo').eq('local_id', localId).eq('activo', true),
      supabase.from('cajas').select('id, nombre').eq('local_id', localId).eq('activo', true).order('nombre'),
    ])
    if (s.error) { setError(mensajeError(s.error, 'ver las series')); setSeries([]); return }
    setSeries(s.data); setCajas(c.data || [])
  }, [localId])
  useEffect(() => { setSeries(null); cargar() }, [cargar])
  const grupos = agruparSeries(series, cajas, f)

  async function quitar(s) {
    const { error: e } = await supabase.from('series_comprobante').update({ activo: false }).eq('id', s.id)
    if (e) setError(mensajeError(e, 'desactivar la serie')); else cargar()
  }

  return <>
    <div className="cfg-filtros">
      <label>Caja<select className="input" value={f.caja} onChange={(e) => setF({ ...f, caja: e.target.value })}>
        <option value="">Selecciona una opción</option><option value="tienda">Series de tienda</option>
        {cajas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
      </select></label>
      <label>Serie<input className="input" placeholder="Todos" maxLength={4} value={f.serie} onChange={(e) => setF({ ...f, serie: e.target.value })} /></label>
      <label>Tipo de comprobante<select className="input" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>
        <option value="">Selecciona una opción</option>{TIPOS_COMPROBANTE.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
      </select></label>
      <button className="btn" onClick={() => setNueva(true)}><Plus size={16} /> Agregar serie</button>
    </div>
    {error && <div className="aviso-error">{error}</div>}
    {series === null ? <Vacio>Cargando…</Vacio> : !grupos.length ? <Vacio>No hay series {f.caja || f.serie || f.tipo ? 'con estos filtros' : 'en este local'}.</Vacio> : (
      <div className="cfg-tarjetas">
        {grupos.map((g) => (
          <article key={g.id} className="cfg-tarjeta">
            <header>{g.nombre.toUpperCase()}</header>
            <table className="cfg-tabla-mini">
              <thead><tr><th>Tipo de comprobante</th><th>Serie</th><th aria-label="Acciones" /></tr></thead>
              <tbody>{g.series.map((s) => (
                <tr key={s.id}><td>{nombreComprobante(s.tipo)}</td><td>{s.serie}</td>
                  <td>{Number(s.ultimo_correlativo) === 0 && <button className="icono-boton" aria-label={`Desactivar ${s.serie}`} title="Desactivar" onClick={() => quitar(s)}><Trash2 size={14} /></button>}</td></tr>
              ))}</tbody>
            </table>
          </article>
        ))}
      </div>
    )}
    {nueva && <NuevaSerie localId={localId} cajas={cajas} onClose={() => setNueva(false)} onListo={() => { setNueva(false); cargar() }} />}
  </>
}

function NuevaSerie({ localId, cajas, onClose, onListo }) {
  const [f, setF] = useState({ tipo: 'boleta', serie: '', caja: '' })
  const [aviso, setAviso] = useState('')
  async function guardar(e) {
    e.preventDefault()
    const err = validarSerie(f.tipo, f.serie)
    if (err) return setAviso(err)
    const { data: l } = await supabase.from('locales').select('empresa_id').eq('id', localId).single()
    const { error } = await supabase.from('series_comprobante').insert({ empresa_id: l.empresa_id, local_id: localId, tipo: f.tipo, serie: f.serie.trim().toUpperCase(), caja_id: f.caja || null })
    if (error) setAviso(mensajeError(error, 'crear la serie')); else onListo()
  }
  return (
    <Modal title="Agregar serie" onClose={onClose}>
      <form className="cuenta-form" onSubmit={guardar}>
        <label>Tipo de comprobante<select className="input" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>{TIPOS_COMPROBANTE.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
        <label>Serie<input className="input" autoFocus maxLength={4} placeholder="B001" value={f.serie} onChange={(e) => setF({ ...f, serie: e.target.value.toUpperCase() })} /></label>
        <label>Caja<select className="input" value={f.caja} onChange={(e) => setF({ ...f, caja: e.target.value })}><option value="">Series de tienda (todas las cajas)</option>{cajas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
        {aviso && <div className="aviso-error">{aviso}</div>}
        <button className="btn">Guardar</button>
      </form>
    </Modal>
  )
}

function Credenciales({ empresaId }) {
  const [datos, setDatos] = useState(null)
  const [editar, setEditar] = useState(null)
  const [ayuda, setAyuda] = useState(false)
  const [error, setError] = useState('')
  const cargar = useCallback(async () => {
    const { data, error: e } = await supabase.rpc('credenciales_resumen', { p_empresa: empresaId })
    if (e) { setError(mensajeError(e, 'ver las credenciales')); setDatos({}); return }
    setDatos(Object.fromEntries((data || []).map((d) => [d.proveedor, d])))
  }, [empresaId])
  useEffect(() => { cargar() }, [cargar])
  if (!datos) return <Vacio>Cargando…</Vacio>
  const n = datos.nubefact; const s = datos.sunat_api
  return <>
    {error && <div className="aviso-error">{error}</div>}
    <div className="cfg-tarjetas dos">
      <article className="cfg-tarjeta">
        <header className="cfg-tarjeta-cab"><span>Credenciales Nubefact<small>Emisión de comprobantes electrónicos</small></span>
          <button className="icono-boton" aria-label="Editar credenciales Nubefact" onClick={() => setEditar('nubefact')}><Pencil size={15} /></button></header>
        <dl className="cfg-dl"><dt>Ruta:</dt><dd>{n?.dato1 || 'No hay datos agregados'}</dd><dt>Token:</dt><dd>{n?.dato2 || 'No hay datos agregados'}</dd></dl>
      </article>
      <article className="cfg-tarjeta">
        <header className="cfg-tarjeta-cab"><span>Credenciales API SUNAT<small>Datos para validar el estado de los comprobantes</small></span>
          <span className="cfg-iconos">
            <button className="icono-boton" aria-label="Ayuda" aria-expanded={ayuda} onClick={() => setAyuda(!ayuda)}><Info size={15} /></button>
            <button className="icono-boton" aria-label="Editar credenciales API SUNAT" onClick={() => setEditar('sunat_api')}><Pencil size={15} /></button>
          </span></header>
        {ayuda && (
          <ol className="cfg-ayuda">
            <li>Si no tienes datos, genéralos en SUNAT Operaciones en Línea (menú Credenciales de API SUNAT). Guía: <a href={MANUAL_SUNAT} target="_blank" rel="noreferrer">Manual de Consulta Integrada de Comprobantes (SUNAT)</a>.</li>
            <li>Escribe aquí el ID (client_id) y la Clave (client_secret). Solo se muestran enmascarados.</li>
          </ol>
        )}
        <dl className="cfg-dl"><dt>Id:</dt><dd>{s?.dato1 || 'No hay datos agregados'}</dd><dt>Clave:</dt><dd>{s?.dato2 || 'No hay datos agregados'}</dd></dl>
      </article>
    </div>
    {editar && <EditarCredencial empresaId={empresaId} proveedor={editar} onClose={() => setEditar(null)} onListo={() => { setEditar(null); cargar() }} />}
  </>
}

function EditarCredencial({ empresaId, proveedor, onClose, onListo }) {
  const nube = proveedor === 'nubefact'
  const [a, setA] = useState(''); const [b, setB] = useState('')
  const [aviso, setAviso] = useState(''); const [ocupado, setOcupado] = useState(false)
  async function guardar(e) {
    e.preventDefault(); setOcupado(true)
    const { error } = await supabase.rpc('guardar_credencial', { p_empresa: empresaId, p_proveedor: proveedor, p_dato1: a, p_dato2: b })
    setOcupado(false)
    if (error) setAviso(mensajeError(error, 'guardar las credenciales')); else onListo()
  }
  return (
    <Modal title={nube ? 'Credenciales Nubefact' : 'Credenciales API SUNAT'} subtitle="Se guardan de forma segura y solo se muestran enmascaradas." onClose={onClose}>
      <form className="cuenta-form" onSubmit={guardar} autoComplete="off">
        <label>{nube ? 'Ruta' : 'Id (client_id)'}<input className="input" autoFocus value={a} onChange={(e) => setA(e.target.value)} placeholder={nube ? 'https://api.nubefact.com/api/v1/…' : ''} /></label>
        <label>{nube ? 'Token' : 'Clave (client_secret)'}<input className="input" type="password" value={b} onChange={(e) => setB(e.target.value)} /></label>
        {aviso && <div className="aviso-error">{aviso}</div>}
        <button className="btn" disabled={ocupado || !a.trim() || !b.trim()}>{ocupado ? 'Guardando…' : 'Guardar'}</button>
      </form>
    </Modal>
  )
}

function DatosEmpresa({ empresa, config, onConfig }) {
  const [f, setF] = useState({ ruc: config?.ruc || '', razon_social: config?.razon_social || '' })
  const [aviso, setAviso] = useState(''); const [ok, setOk] = useState('')
  const modulos = PAQUETES.filter((p) => paquetesActivos(empresa).includes(p.id))
  async function guardar(e) {
    e.preventDefault(); setAviso(''); setOk('')
    if (f.ruc && !/^(10|15|17|20)\d{9}$/.test(f.ruc)) return setAviso('El RUC tiene 11 dígitos y empieza con 10, 15, 17 o 20.')
    const { error } = await supabase.from('empresa_config').update({ ruc: f.ruc || null, razon_social: f.razon_social.trim() || null, actualizado_en: new Date().toISOString() }).eq('empresa_id', empresa.id)
    if (error) setAviso(mensajeError(error, 'guardar los datos')); else { setOk('Datos guardados.'); onConfig() }
  }
  return (
    <form className="cuenta-form cfg-form-ancho" onSubmit={guardar}>
      <div className="grid-2">
        <label>RUC<input className="input" inputMode="numeric" maxLength={11} value={f.ruc} onChange={(e) => setF({ ...f, ruc: e.target.value.replace(/\D/g, '') })} /></label>
        <label>Razón social<input className="input" maxLength={200} value={f.razon_social} onChange={(e) => setF({ ...f, razon_social: e.target.value })} /></label>
      </div>
      <dl className="config-datos">
        <div><dt>Nombre comercial</dt><dd>{empresa.nombre}</dd></div>
        <div><dt>Código</dt><dd>{empresa.slug}</dd></div>
        <div><dt>Tu acceso</dt><dd>{ETIQUETA_ROL[empresa.rol] || '—'}</dd></div>
        <div><dt>Módulos activos</dt><dd><ul className="config-lista">{modulos.map((m) => <li key={m.id}><strong>{m.nombre}</strong><small>{m.detalle}</small></li>)}</ul></dd></div>
      </dl>
      {aviso && <div className="aviso-error">{aviso}</div>}
      {ok && <div className="aviso-ok">{ok}</div>}
      <button className="btn" style={{ alignSelf: 'flex-start' }}>Guardar</button>
    </form>
  )
}
