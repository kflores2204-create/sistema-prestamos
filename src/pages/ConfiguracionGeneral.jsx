import { useSearchParams } from 'react-router-dom'
import { Monitor, Moon, Sun, Palette, Building2 } from 'lucide-react'
import { useEmpresa } from '../lib/EmpresaContext'
import { setPreferencia, usePreferenciaTema } from '../lib/tema'
import { paquetesActivos } from '../modulos/registro'
import { PAQUETES, PAQUETES_PROXIMOS } from '../lib/paquetes'
import { SECCIONES_GENERAL, ETIQUETA_ROL, seccionValida } from '../lib/configuracionGeneral'

const OPCIONES_TEMA = [
  { id: 'sistema', nombre: 'Sistema', icono: Monitor, muestra: ['#f8fafc', '#0b0f1a'] },
  { id: 'claro', nombre: 'Claro', icono: Sun, muestra: ['#f8fafc', '#ffffff'] },
  { id: 'oscuro', nombre: 'Oscuro', icono: Moon, muestra: ['#0b0f1a', '#121826'] },
]

const ICONOS = { apariencia: Palette, organizacion: Building2 }

function Apariencia() {
  const preferencia = usePreferenciaTema()
  return (
    <section aria-labelledby="sec-apariencia">
      <h3 id="sec-apariencia" className="config-titulo">Apariencia</h3>
      <p className="config-detalle">
        Elige cómo se ve el sistema en este dispositivo. “Sistema” sigue la configuración de tu celular o computadora.
        También puedes alternar claro/oscuro con el botón de arriba del menú.
      </p>
      <div className="tema-opciones" role="radiogroup" aria-label="Tema">
        {OPCIONES_TEMA.map(({ id, nombre, icono: Icono, muestra }) => (
          <button key={id} type="button" role="radio" aria-checked={preferencia === id} className="tema-opcion" onClick={() => setPreferencia(id)}>
            <span className="tema-muestra" aria-hidden="true"><i style={{ background: muestra[0] }} /><i style={{ background: muestra[1] }} /></span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Icono size={15} strokeWidth={2.2} /> {nombre}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

function Organizacion() {
  const { empresaActual } = useEmpresa()
  const activos = paquetesActivos(empresaActual)
  const modulos = PAQUETES.filter((p) => activos.includes(p.id))
  return (
    <section aria-labelledby="sec-organizacion">
      <h3 id="sec-organizacion" className="config-titulo">Organización</h3>
      <p className="config-detalle">Datos de la empresa con la que estás trabajando.</p>
      <dl className="config-datos">
        <div><dt>Nombre</dt><dd>{empresaActual?.nombre || '—'}</dd></div>
        <div><dt>Código</dt><dd>{empresaActual?.slug || '—'}</dd></div>
        <div><dt>Tu acceso</dt><dd>{ETIQUETA_ROL[empresaActual?.rol] || '—'}</dd></div>
        <div>
          <dt>Módulos activos</dt>
          <dd>
            <ul className="config-lista">
              {modulos.map((m) => <li key={m.id}><strong>{m.nombre}</strong><small>{m.detalle}</small></li>)}
            </ul>
          </dd>
        </div>
      </dl>
      <p className="config-nota">
        La razón social, el RUC y las series de comprobantes se configurarán aquí cuando activemos {PAQUETES_PROXIMOS.find((x) => x.startsWith('Comprobantes')).toLowerCase()}.
      </p>
    </section>
  )
}

const PANELES = { apariencia: Apariencia, organizacion: Organizacion }

export default function ConfiguracionGeneral() {
  const [params, setParams] = useSearchParams()
  const activa = seccionValida(params.get('seccion'))
  const Panel = PANELES[activa]
  return (
    <div>
      <div className="pagina-cabecera"><h2>General</h2></div>
      <p className="pagina-sub">Ajustes del sistema y de tu empresa.</p>
      <div className="config-layout">
        <nav className="config-nav" aria-label="Secciones de General">
          {SECCIONES_GENERAL.map((s) => {
            const Icono = ICONOS[s.id]
            return (
              <button
                key={s.id} type="button"
                className={`config-nav-item ${activa === s.id ? 'activo' : ''}`}
                aria-current={activa === s.id ? 'page' : undefined}
                onClick={() => setParams({ seccion: s.id }, { replace: true })}
              >
                <Icono size={17} strokeWidth={2} />
                <span><strong>{s.nombre}</strong><small>{s.detalle}</small></span>
              </button>
            )
          })}
        </nav>
        <div className="config-panel"><Panel /></div>
      </div>
    </div>
  )
}
