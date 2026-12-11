// Horarios del local: turnos en curso, próximos y anteriores; programar turno, ajustar fin y cerrar el local.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Search, Pencil, History, TriangleAlert } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import Modal from '../../components/Modal'
import { Encabezado, Pestanas, Vacio } from './comun'
import { agruparTurnos, alertaTurno, duracionTexto, estadoTurno, ESTADOS_TURNO } from '../../lib/configuracion'
import { mensajeError } from '../../lib/estructuraLocal'
import { fechaISOEnZona, horaEnZona } from '../../lib/reservas'

const fechaCorta = (iso) => new Date(iso).toLocaleDateString('es-PE', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'America/Lima' })
const aInputLocal = (d) => `${fechaISOEnZona(d)}T${horaEnZona(d.toISOString())}`
const ACCIONES = { programado: 'Turno programado', fin_editado: 'Fin ajustado', local_cerrado: 'Local cerrado' }

export default function HorariosLocal({ localId, nombreLocal }) {
  const [turnos, setTurnos] = useState(null)
  const [historial, setHistorial] = useState([])
  const [ordenes, setOrdenes] = useState({})
  const [tab, setTab] = useState('lista')
  const [f, setF] = useState({ numero: '', fecha: '', estado: '', alertas: false })
  const [modal, setModal] = useState(null)
  const [verHist, setVerHist] = useState(null)
  const [error, setError] = useState('')
  const [, setTick] = useState(0)

  const cargar = useCallback(async () => {
    if (!localId) return
    const [t, h] = await Promise.all([
      supabase.from('local_turnos').select('*').eq('local_id', localId).order('inicio', { ascending: false }).limit(200),
      supabase.from('local_turnos_historial').select('*').eq('local_id', localId).order('creado_en', { ascending: false }).limit(200),
    ])
    if (t.error) { setError(mensajeError(t.error, 'ver los turnos')); setTurnos([]); return }
    setError(''); setTurnos(t.data); setHistorial(h.data || [])
    // Órdenes por turno (las creadas entre su inicio y su fin)
    const conteo = {}
    await Promise.all(t.data.slice(0, 30).map(async (x) => {
      const { count } = await supabase.from('ordenes_venta').select('id', { count: 'exact', head: true }).eq('local_id', localId)
        .gte('creado_en', x.inicio).lt('creado_en', x.cerrado_en || x.fin)
      conteo[x.id] = count || 0
    }))
    setOrdenes(conteo)
  }, [localId])
  useEffect(() => { setTurnos(null); cargar() }, [cargar])
  useEffect(() => { const t = setInterval(() => setTick((n) => n + 1), 60000); return () => clearInterval(t) }, [])

  const filtrados = useMemo(() => (turnos || []).filter((t) => {
    if (f.numero && String(t.numero) !== f.numero.replace('#', '').trim()) return false
    if (f.estado && estadoTurno(t) !== f.estado) return false
    if (f.alertas && !alertaTurno(t)) return false
    if (f.fecha && !(fechaISOEnZona(new Date(t.inicio)) <= f.fecha && f.fecha <= fechaISOEnZona(new Date(t.cerrado_en || t.fin)))) return false
    return true
  }), [turnos, f])
  const g = agruparTurnos(filtrados)
  const enCurso = (turnos || []).find((t) => estadoTurno(t) === 'en_curso')

  async function cerrarLocal() {
    if (!window.confirm(`¿Cerrar ${nombreLocal || 'el local'} ahora? Terminará el turno en curso.`)) return
    const { error: e } = await supabase.rpc('cerrar_local', { p_local: localId })
    if (e) setError(mensajeError(e, 'cerrar el local')); else cargar()
  }

  const fila = (t) => {
    const est = estadoTurno(t); const alerta = alertaTurno(t)
    return [
      <tr key={t.id}>
        <td><strong>#{t.numero}</strong></td>
        <td>{fechaCorta(t.inicio)} <strong>{horaEnZona(t.inicio)}</strong></td>
        <td>{fechaCorta(t.cerrado_en || t.fin)} <strong>{horaEnZona(t.cerrado_en || t.fin)}</strong></td>
        <td><span className={alerta ? 'badge atrasado' : ''}>{duracionTexto(t.inicio, t.cerrado_en || t.fin)}</span></td>
        <td>{ordenes[t.id] ?? '—'}</td>
        <td><span className={`badge ${est === 'en_curso' ? 'en-proceso' : est === 'cerrado' ? 'pagado' : 'pendiente'}`}>{ESTADOS_TURNO[est]}</span></td>
        <td>{t.origen === 'manual' ? 'Manual' : 'Sistema'}</td>
        <td className="cfg-acciones-fila">
          {est !== 'cerrado' && <button className="icono-boton" aria-label={`Ajustar fin del turno ${t.numero}`} title="Ajustar fin" onClick={() => setModal({ turno: t })}><Pencil size={15} /></button>}
          <button className="icono-boton" aria-label={`Historial del turno ${t.numero}`} title="Historial" onClick={() => setVerHist(t)}><History size={15} /></button>
        </td>
      </tr>,
      alerta && (
        <tr key={`${t.id}-a`} className="cfg-alerta"><td colSpan={8}><TriangleAlert size={15} /> <strong>El fin está muy lejos.</strong> Mientras siga así no podrás programar turnos después de hoy.
          <button className="enlace-boton" onClick={() => setModal({ turno: t })}>Ajustar fin</button></td></tr>
      ),
    ]
  }

  return (
    <section>
      <Encabezado titulo="Horarios del local" detalle="Consulta los turnos en curso, programados y anteriores del local."
        insignia={turnos && <span className={`badge ${enCurso ? 'pagado' : 'atrasado'} cfg-insignia`}>{enCurso ? 'Local abierto' : 'Local cerrado'}</span>}>
        <button className="btn secondary" disabled={!enCurso} onClick={cerrarLocal}>Cerrar el local</button>
        <button className="btn" onClick={() => setModal({})}><Plus size={16} /> Programar turno</button>
      </Encabezado>
      <Pestanas opciones={[['lista', 'Lista'], ['historial', 'Historial de cambios']]} valor={tab} onCambio={setTab} />
      {error && <div className="aviso-error">{error}</div>}
      {tab === 'lista' ? <>
        <div className="cfg-filtros">
          <div className="search-box"><Search size={16} aria-hidden="true" /><input className="input" placeholder="Buscar por N° de turno" value={f.numero} onChange={(e) => setF({ ...f, numero: e.target.value })} aria-label="Buscar por número de turno" /></div>
          <label>Fecha<input className="input" type="date" value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} /></label>
          <label>Estado<select className="input" value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value })}><option value="">Todos</option>{Object.entries(ESTADOS_TURNO).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
          <label className="cfg-check"><input type="checkbox" checked={f.alertas} onChange={(e) => setF({ ...f, alertas: e.target.checked })} /> Solo con alertas</label>
        </div>
        {turnos === null ? <Vacio>Cargando…</Vacio> : (
          <div className="cfg-tabla-envoltura">
            <table className="cfg-tabla">
              <thead><tr><th>N°</th><th>Inicio</th><th>Fin</th><th>Duración</th><th>Órdenes</th><th>Estado</th><th>Origen</th><th aria-label="Acciones" /></tr></thead>
              <tbody>
                <tr className="cfg-grupo"><td colSpan={8}>En curso</td></tr>
                {g.en_curso.length ? g.en_curso.flatMap(fila) : <tr><td colSpan={8} className="cfg-tenue">No hay un turno en curso: el local está cerrado.</td></tr>}
                <tr className="cfg-grupo"><td colSpan={8}>Próximos <small>({g.programado.length})</small></td></tr>
                {g.programado.length ? g.programado.flatMap(fila) : <tr><td colSpan={8} className="cfg-tenue">No tienes turnos programados.</td></tr>}
                <tr className="cfg-grupo"><td colSpan={8}>Anteriores <small>({g.cerrado.length}) Los turnos cerrados solo los corrige soporte.</small></td></tr>
                {g.cerrado.flatMap(fila)}
              </tbody>
            </table>
          </div>
        )}
      </> : (
        !historial.length ? <Vacio>Aún no hay cambios.</Vacio> : (
          <ul className="cfg-historial">{historial.map((h) => {
            const t = (turnos || []).find((x) => x.id === h.turno_id)
            return <li key={h.id}><strong>{ACCIONES[h.accion]}</strong> · Turno #{t?.numero ?? '—'}<small>{fechaCorta(h.creado_en)} {horaEnZona(h.creado_en)}</small></li>
          })}</ul>
        )
      )}
      {modal && <TurnoModal localId={localId} turno={modal.turno} onClose={() => setModal(null)} onListo={() => { setModal(null); cargar() }} />}
      {verHist && (
        <Modal title={`Historial del turno #${verHist.numero}`} onClose={() => setVerHist(null)}>
          <ul className="cfg-historial">{historial.filter((h) => h.turno_id === verHist.id).map((h) => (
            <li key={h.id}><strong>{ACCIONES[h.accion]}</strong><small>{fechaCorta(h.creado_en)} {horaEnZona(h.creado_en)}</small>
              {h.accion === 'fin_editado' && <small>De {fechaCorta(h.detalle.antes)} {horaEnZona(h.detalle.antes)} a {fechaCorta(h.detalle.despues)} {horaEnZona(h.detalle.despues)}</small>}</li>
          ))}</ul>
        </Modal>
      )}
    </section>
  )
}

function TurnoModal({ localId, turno, onClose, onListo }) {
  const ahora = new Date()
  const finDia = new Date(ahora); finDia.setHours(23, 59, 0, 0)
  const [inicio, setInicio] = useState(aInputLocal(ahora))
  const [fin, setFin] = useState(aInputLocal(turno && new Date(turno.fin) - ahora <= 864e5 ? new Date(turno.fin) : finDia))
  const [aviso, setAviso] = useState(''); const [ocupado, setOcupado] = useState(false)
  const aIso = (v) => new Date(`${v}:00-05:00`).toISOString()
  async function guardar(e) {
    e.preventDefault(); setOcupado(true)
    const { error } = turno
      ? await supabase.rpc('editar_fin_turno', { p_turno: turno.id, p_fin: aIso(fin) })
      : await supabase.rpc('programar_turno', { p_local: localId, p_inicio: aIso(inicio), p_fin: aIso(fin) })
    setOcupado(false)
    if (error) setAviso(mensajeError(error, turno ? 'ajustar el turno' : 'programar el turno')); else onListo()
  }
  return (
    <Modal title={turno ? `Ajustar fin del turno #${turno.numero}` : 'Programar turno'} subtitle="Horas de Lima. Mientras haya un turno en curso, el local está abierto y puede vender." onClose={onClose}>
      <form className="cuenta-form" onSubmit={guardar}>
        {!turno && <label>Inicio<input className="input" type="datetime-local" value={inicio} onChange={(e) => setInicio(e.target.value)} /></label>}
        <label>Fin<input className="input" type="datetime-local" value={fin} onChange={(e) => setFin(e.target.value)} /></label>
        {aviso && <div className="aviso-error">{aviso}</div>}
        <button className="btn" disabled={ocupado}>{ocupado ? 'Guardando…' : turno ? 'Guardar' : 'Crear turno'}</button>
      </form>
    </Modal>
  )
}
