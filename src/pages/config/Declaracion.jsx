// Declaración: cómo se emiten y declaran los comprobantes electrónicos.
import { useState } from 'react'
import { Info } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { Encabezado } from './comun'
import { mensajeError } from '../../lib/estructuraLocal'

const MANUAL_SUNAT = 'https://cpe.sunat.gob.pe/sites/default/files/inline-files/Manual-de-Consulta-Integrada-de-Comprobante-de-Pago-por-ServicioWEB_v2.pdf'

export default function Declaracion({ empresa, config, onConfig, irA }) {
  const inicial = String(config?.dias_anular_comprobante ?? 7)
  const [dias, setDias] = useState(inicial)
  const [aviso, setAviso] = useState(''); const [ok, setOk] = useState(''); const [ocupado, setOcupado] = useState(false)
  async function guardar() {
    const n = Number(dias)
    if (!Number.isInteger(n) || n < 1 || n > 365) return setAviso('Escribe un número de días entre 1 y 365.')
    setOcupado(true); setAviso('')
    const { error } = await supabase.from('empresa_config').update({ dias_anular_comprobante: n, actualizado_en: new Date().toISOString() }).eq('empresa_id', empresa.id)
    setOcupado(false)
    if (error) setAviso(mensajeError(error, 'guardar')); else { setOk('Guardado.'); onConfig(); setTimeout(() => setOk(''), 2000) }
  }
  return (
    <section>
      <Encabezado titulo="Declaración" detalle="Configura cómo se emiten y declaran tus comprobantes electrónicos.">
        <button className="enlace-boton" disabled={dias === inicial} onClick={() => setDias(inicial)}>Cancelar</button>
        <button className="btn" disabled={ocupado || dias === inicial} onClick={guardar}>{ocupado ? 'Guardando…' : 'Guardar'}</button>
      </Encabezado>
      <div className="cfg-ajuste">
        <div>
          <strong>Personaliza el tiempo límite para anular comprobantes <Info size={14} aria-hidden="true" /></strong>
          <p>Define hasta cuánto tiempo después de la emisión se podrá anular un comprobante.</p>
        </div>
        <span className="cfg-input-sufijo"><input className="input" type="number" min={1} max={365} value={dias} onChange={(e) => setDias(e.target.value)} aria-label="Días para anular" /><span>días</span></span>
      </div>
      <div className="cfg-ajuste">
        <div>
          <strong>Validación de comprobantes con SUNAT</strong>
          <p>El estado de cada comprobante se consulta con el servicio web de Consulta Integrada de SUNAT. Necesita tus credenciales de API SUNAT. <a href={MANUAL_SUNAT} target="_blank" rel="noreferrer">Ver manual de SUNAT</a>.</p>
        </div>
        <button className="btn secondary" onClick={() => irA('organizacion', 'credenciales')}>Ir a credenciales</button>
      </div>
      {aviso && <div className="aviso-error">{aviso}</div>}
      {ok && <div className="aviso-ok">{ok}</div>}
    </section>
  )
}
