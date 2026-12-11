// Reportes: ajustes que cambian cómo salen los reportes de la empresa.
import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Encabezado, Interruptor } from './comun'
import { mensajeError } from '../../lib/estructuraLocal'

export default function Reportes({ empresa, config, onConfig }) {
  const [sig, setSig] = useState(config?.reporte_nro_operacion_sig || '')
  const [aviso, setAviso] = useState(''); const [ok, setOk] = useState('')
  async function guardar(cambios) {
    setAviso('')
    const { error } = await supabase.from('empresa_config').update({ ...cambios, actualizado_en: new Date().toISOString() }).eq('empresa_id', empresa.id)
    if (error) setAviso(mensajeError(error, 'guardar')); else { setOk('Guardado.'); onConfig(); setTimeout(() => setOk(''), 2000) }
  }
  return (
    <section>
      <Encabezado titulo="Reportes" detalle="Personaliza tus reportes." />
      <div className="cfg-ajuste">
        <div><strong>N° de operación en cobranzas SIG</strong><p>Se muestra en el reporte de cobranzas.</p></div>
        <span className="cfg-input-boton"><input className="input" maxLength={40} value={sig} onChange={(e) => setSig(e.target.value)} aria-label="Número de operación SIG" />
          <button className="btn" onClick={() => guardar({ reporte_nro_operacion_sig: sig.trim() || null })}>Actualizar</button></span>
      </div>
      <div className="cfg-ajuste">
        <div><strong>Mostrar KPIs de depósitos en el reporte de cuadre</strong><p>Agrega el resumen de depósitos al cuadre de caja.</p></div>
        <Interruptor valor={config?.reporte_kpi_depositos} onCambio={(v) => guardar({ reporte_kpi_depositos: v })} etiqueta="KPIs de depósitos" />
      </div>
      {aviso && <div className="aviso-error">{aviso}</div>}
      {ok && <div className="aviso-ok">{ok}</div>}
    </section>
  )
}
