// Impuestos y monedas: IGV 18 / 10.5, recargo al consumo 5-8-10-13, ISC personalizado, ICBPER y monedas con tipo de cambio.
import { useCallback, useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import Modal from '../../components/Modal'
import { Encabezado, Pestanas, Interruptor, Vacio } from './comun'
import { TIPOS_IMPUESTO, valorImpuesto, validarImpuesto } from '../../lib/configuracion'
import { mensajeError } from '../../lib/estructuraLocal'

export default function Impuestos({ empresa }) {
  const [tab, setTab] = useState('impuestos')
  return (
    <section>
      <Encabezado titulo="Impuestos y monedas" detalle="Impuestos que se aplican a tus ventas y monedas con las que cobras." />
      <Pestanas opciones={[['impuestos', 'Impuestos'], ['monedas', 'Monedas']]} valor={tab} onCambio={setTab} />
      {tab === 'impuestos' ? <ListaImpuestos empresa={empresa} /> : <Monedas empresa={empresa} />}
    </section>
  )
}

function ListaImpuestos({ empresa }) {
  const [lista, setLista] = useState(null)
  const [nuevo, setNuevo] = useState(false)
  const [error, setError] = useState('')
  const cargar = useCallback(async () => {
    const { data, error: e } = await supabase.from('impuestos').select('*').eq('empresa_id', empresa.id).order('orden').order('nombre')
    if (e) { setError(mensajeError(e, 'ver los impuestos')); setLista([]); return }
    setError(''); setLista(data)
  }, [empresa.id])
  useEffect(() => { cargar() }, [cargar])
  async function hacer(p) { const { error: e } = await p; if (e) setError(mensajeError(e, 'cambiar el impuesto')); cargar() }
  if (!lista) return <Vacio>Cargando…</Vacio>
  return <>
    <div className="cfg-filtros"><span /><button className="btn" onClick={() => setNuevo(true)}><Plus size={16} /> Agregar impuesto</button></div>
    {error && <div className="aviso-error">{error}</div>}
    <div className="cfg-tabla-envoltura">
      <table className="cfg-tabla cfg-tabla-impuestos">
        <thead><tr><th>Nombre</th><th>Tipo</th><th>Porcentaje</th><th>Monto</th><th>Predeterminado</th><th>Activar</th><th aria-label="Acciones" /></tr></thead>
        <tbody>{lista.map((i) => (
          <tr key={i.id}>
            <td><strong>{i.nombre}</strong></td>
            <td>{i.descripcion || TIPOS_IMPUESTO[i.tipo]}</td>
            <td>{i.porcentaje !== null ? valorImpuesto(i) : '—'}</td>
            <td>{i.monto !== null ? valorImpuesto(i) : '—'}</td>
            <td><input type="checkbox" className="cfg-checkbox" checked={i.predeterminado} disabled={!i.activo} aria-label={`${i.nombre} predeterminado`}
              onChange={(e) => hacer(supabase.rpc('marcar_impuesto_predeterminado', { p_impuesto: i.id, p_valor: e.target.checked }))} /></td>
            <td><button className={`badge ${i.activo ? 'pagado' : 'cfg-badge-gris'}`} onClick={() => hacer(supabase.from('impuestos').update({ activo: !i.activo }).eq('id', i.id))} aria-pressed={i.activo}>{i.activo ? 'Activo' : 'Inactivo'}</button></td>
            <td>{['isc', 'otro'].includes(i.tipo) && <button className="icono-boton" aria-label={`Eliminar ${i.nombre}`} onClick={() => window.confirm(`¿Eliminar ${i.nombre}?`) && hacer(supabase.from('impuestos').delete().eq('id', i.id))}><Trash2 size={14} /></button>}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
    <p className="config-nota">Solo un impuesto de cada tipo puede ser predeterminado (por ejemplo, un IGV y un recargo al consumo). El ICBPER se cobra por bolsa entregada.</p>
    {nuevo && <NuevoImpuesto empresa={empresa} onClose={() => setNuevo(false)} onListo={() => { setNuevo(false); cargar() }} />}
  </>
}

function NuevoImpuesto({ empresa, onClose, onListo }) {
  const [f, setF] = useState({ tipo: 'isc', nombre: '', modo: 'porcentaje', valor: '' })
  const [aviso, setAviso] = useState('')
  async function guardar(e) {
    e.preventDefault()
    const datos = { tipo: f.tipo, nombre: f.nombre.trim(), porcentaje: f.modo === 'porcentaje' ? f.valor : '', monto: f.modo === 'monto' ? f.valor : '' }
    const err = validarImpuesto(datos)
    if (err) return setAviso(err)
    const { error } = await supabase.from('impuestos').insert({
      empresa_id: empresa.id, tipo: f.tipo, nombre: datos.nombre, descripcion: f.tipo === 'isc' ? 'Impuesto selectivo al consumo' : null,
      porcentaje: f.modo === 'porcentaje' ? Number(f.valor) : null, monto: f.modo === 'monto' ? Number(f.valor) : null, activo: true, orden: 20,
    })
    if (error) setAviso(error.code === '23505' ? 'Ya existe un impuesto con ese nombre.' : mensajeError(error, 'crear el impuesto')); else onListo()
  }
  return (
    <Modal title="Agregar impuesto" subtitle="Para ISC u otro impuesto con el valor que necesites." onClose={onClose}>
      <form className="cuenta-form" onSubmit={guardar}>
        <label>Tipo<select className="input" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}><option value="isc">ISC (selectivo al consumo)</option><option value="otro">Otro</option></select></label>
        <label>Nombre<input className="input" autoFocus maxLength={40} placeholder={f.tipo === 'isc' ? 'Ej. ISC 25' : 'Nombre'} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} /></label>
        <div className="cfg-chips">
          <button type="button" className={`chip ${f.modo === 'porcentaje' ? 'chip-active' : ''}`} onClick={() => setF({ ...f, modo: 'porcentaje' })}>Porcentaje</button>
          <button type="button" className={`chip ${f.modo === 'monto' ? 'chip-active' : ''}`} onClick={() => setF({ ...f, modo: 'monto' })}>Monto fijo</button>
        </div>
        <label>{f.modo === 'porcentaje' ? 'Porcentaje (%)' : 'Monto (S/)'}<input className="input" type="number" min={0} step="0.01" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} /></label>
        {aviso && <div className="aviso-error">{aviso}</div>}
        <button className="btn">Guardar</button>
      </form>
    </Modal>
  )
}

function Monedas({ empresa }) {
  const [lista, setLista] = useState(null)
  const [aviso, setAviso] = useState(''); const [ok, setOk] = useState('')
  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('empresa_monedas').select('*').eq('empresa_id', empresa.id).order('principal', { ascending: false })
    if (error) setAviso(mensajeError(error, 'ver las monedas')); setLista(data || [])
  }, [empresa.id])
  useEffect(() => { cargar() }, [cargar])
  async function guardar(m, cambios) {
    setAviso('')
    if (cambios.compra !== undefined && cambios.compra !== null && !(Number(cambios.compra) > 0)) return setAviso('El tipo de cambio debe ser mayor a 0.')
    const { error } = await supabase.from('empresa_monedas').update({ ...cambios, actualizado_en: new Date().toISOString() }).eq('empresa_id', empresa.id).eq('moneda', m.moneda)
    if (error) setAviso(mensajeError(error, 'guardar la moneda')); else { setOk('Guardado.'); setTimeout(() => setOk(''), 2000); cargar() }
  }
  if (!lista) return <Vacio>Cargando…</Vacio>
  return <>
    <div className="cfg-tabla-envoltura">
      <table className="cfg-tabla">
        <thead><tr><th>Moneda</th><th>Principal</th><th>Compra</th><th>Venta</th><th>Activar</th></tr></thead>
        <tbody>{lista.map((m) => <FilaMoneda key={m.moneda} m={m} onGuardar={(c) => guardar(m, c)} />)}</tbody>
      </table>
    </div>
    <p className="config-nota">El sol es la moneda principal. Activa el dólar para cobrar en USD; el tipo de cambio se usa en caja y en los comprobantes.</p>
    {aviso && <div className="aviso-error">{aviso}</div>}
    {ok && <div className="aviso-ok">{ok}</div>}
  </>
}

function FilaMoneda({ m, onGuardar }) {
  const [compra, setCompra] = useState(m.compra ?? ''); const [venta, setVenta] = useState(m.venta ?? '')
  const usd = m.moneda === 'USD'
  return (
    <tr>
      <td><strong>{usd ? 'Dólar (USD)' : 'Sol (PEN)'}</strong></td>
      <td>{m.principal ? 'Sí' : 'No'}</td>
      <td>{usd ? <input className="input cfg-input-corto" type="number" step="0.001" min={0} value={compra} onChange={(e) => setCompra(e.target.value)} onBlur={() => String(compra) !== String(m.compra ?? '') && onGuardar({ compra: compra === '' ? null : Number(compra) })} aria-label="Tipo de cambio compra" /> : '—'}</td>
      <td>{usd ? <input className="input cfg-input-corto" type="number" step="0.001" min={0} value={venta} onChange={(e) => setVenta(e.target.value)} onBlur={() => String(venta) !== String(m.venta ?? '') && onGuardar({ venta: venta === '' ? null : Number(venta) })} aria-label="Tipo de cambio venta" /> : '—'}</td>
      <td><Interruptor valor={m.activa} disabled={m.principal} onCambio={(v) => onGuardar({ activa: v })} etiqueta={`Activar ${m.moneda}`} /></td>
    </tr>
  )
}
