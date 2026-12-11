// Configuraciones (como IDPOS > Configuraciones): menú agrupado General / Contable / Ventas / Gestión de relaciones,
// con el estilo del sistema. Cada sección vive en src/pages/config/.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Network, Building, Clock, FileText, Ruler, FileCheck2, Coins, LayoutPanelLeft, LayoutGrid, ClipboardList, Users, Building2, ExternalLink,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useEmpresa } from '../lib/EmpresaContext'
import { paquetesActivos, todasLasRutas } from '../modulos/registro'
import { GRUPOS_CONFIG, seccionConfigValida } from '../lib/configuracion'
import { useLocalesReservas, SelectorLocal } from './Agenda'
import Organizacion from './config/Organizacion'
import Sucursales from './config/Sucursales'
import HorariosLocal from './config/HorariosLocal'
import Reportes from './config/Reportes'
import Unidades from './config/Unidades'
import Declaracion from './config/Declaracion'
import Impuestos from './config/Impuestos'
import Catalogos from './config/Catalogos'

const ICONOS = {
  organizacion: Network, sucursales: Building, horarios: Clock, reportes: FileText, unidades: Ruler, declaracion: FileCheck2,
  impuestos: Coins, catalogos: LayoutPanelLeft, layout: LayoutGrid, tienda: ClipboardList, segmentos: Users,
}
const POR_LOCAL = ['horarios', 'organizacion']

export default function ConfiguracionGeneral() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const { empresaActual } = useEmpresa()
  const { locales, localId, setLocalId, local } = useLocalesReservas()
  const [config, setConfig] = useState(null)
  const activa = seccionConfigValida(params.get('seccion'))
  const paquetes = paquetesActivos(empresaActual)
  const rutas = useMemo(() => new Set(todasLasRutas().map((r) => r.ruta)), [])

  const cargarConfig = useCallback(async () => {
    if (!empresaActual) return
    const { data } = await supabase.from('empresa_config').select('*').eq('empresa_id', empresaActual.id).maybeSingle()
    setConfig(data || {})
  }, [empresaActual])
  useEffect(() => { cargarConfig() }, [cargarConfig])

  const irA = (seccion, tab) => setParams(tab ? { seccion, tab } : { seccion }, { replace: true })
  function abrir(s) {
    if (s.enlace === 'layout') return localId && navigate(`/locales/${localId}`)
    if (s.enlace) return navigate(s.enlace)
    irA(s.id)
  }
  const visible = (s) => (!s.paquete || paquetes.includes(s.paquete)) && (!s.enlace || s.enlace === 'layout' || rutas.has(s.enlace))

  if (!empresaActual) return null
  const comun = { empresa: empresaActual, config, onConfig: cargarConfig, localId, nombreLocal: local?.nombre, irA }

  return (
    <div className="cfg">
      <div className="config-layout">
        <nav className="config-nav cfg-nav" aria-label="Configuraciones">
          <p className="cfg-nav-titulo">Configuraciones</p>
          <div className="cfg-empresa">
            <span className="cfg-logo">{empresaActual.logo_url ? <img src={empresaActual.logo_url} alt="" /> : <Building2 size={20} />}</span>
            <span><strong>{empresaActual.nombre}</strong><small>{config?.ruc || 'RUC sin registrar'}</small></span>
          </div>
          {GRUPOS_CONFIG.map((g) => {
            const secciones = g.secciones.filter(visible)
            if (!secciones.length) return null
            return (
              <div key={g.id} className="cfg-nav-grupo">
                <p>{g.nombre}</p>
                {secciones.map((s) => {
                  const Icono = ICONOS[s.id]
                  return (
                    <button key={s.id} type="button" className={`config-nav-item ${activa === s.id && !s.enlace ? 'activo' : ''}`}
                      aria-current={activa === s.id && !s.enlace ? 'page' : undefined} onClick={() => abrir(s)}>
                      <Icono size={17} strokeWidth={2} />
                      <span><strong>{s.nombre}</strong></span>
                      {s.enlace && <ExternalLink size={13} className="cfg-externo" aria-hidden="true" />}
                    </button>
                  )
                })}
              </div>
            )
          })}
        </nav>
        <div className="config-panel">
          {POR_LOCAL.includes(activa) && locales?.length > 1 && (
            <div className="cfg-local"><span>Local</span><SelectorLocal locales={locales} localId={localId} setLocalId={setLocalId} /></div>
          )}
          {config === null ? <p className="pagina-sub">Cargando…</p> : <>
            {activa === 'organizacion' && <Organizacion {...comun} tabInicial={params.get('tab')} key={params.get('tab') || 'o'} />}
            {activa === 'sucursales' && <Sucursales {...comun} />}
            {activa === 'horarios' && <HorariosLocal {...comun} />}
            {activa === 'reportes' && <Reportes {...comun} />}
            {activa === 'unidades' && <Unidades {...comun} />}
            {activa === 'declaracion' && <Declaracion {...comun} />}
            {activa === 'impuestos' && <Impuestos {...comun} />}
            {activa === 'catalogos' && <Catalogos {...comun} />}
          </>}
        </div>
      </div>
    </div>
  )
}
