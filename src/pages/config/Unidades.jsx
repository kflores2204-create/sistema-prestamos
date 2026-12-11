// Unidades de medida: las que tu equipo podrá usar en artículos, recetas y documentos (códigos SUNAT).
import { useCallback, useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { Encabezado, Interruptor, Vacio } from './comun'
import { GRUPOS_UNIDAD, filtrarUnidades } from '../../lib/configuracion'
import { mensajeError } from '../../lib/estructuraLocal'

export default function Unidades({ empresa }) {
  const [unidades, setUnidades] = useState(null)
  const [texto, setTexto] = useState('')
  const [error, setError] = useState('')
  const cargar = useCallback(async () => {
    const [u, e] = await Promise.all([
      supabase.from('unidades_medida').select('*').order('orden'),
      supabase.from('empresa_unidades').select('codigo, activa').eq('empresa_id', empresa.id),
    ])
    if (u.error) { setError(mensajeError(u.error, 'ver las unidades')); setUnidades([]); return }
    const act = Object.fromEntries((e.data || []).map((x) => [x.codigo, x.activa]))
    setUnidades(u.data.map((x) => ({ ...x, activa: !!act[x.codigo] })))
  }, [empresa.id])
  useEffect(() => { cargar() }, [cargar])

  async function alternar(u, v) {
    setUnidades((us) => us.map((x) => (x.codigo === u.codigo ? { ...x, activa: v } : x)))
    const { error: e } = await supabase.from('empresa_unidades').update({ activa: v }).eq('empresa_id', empresa.id).eq('codigo', u.codigo)
    if (e) { setError(mensajeError(e, 'cambiar la unidad')); cargar() }
  }

  const lista = filtrarUnidades(unidades || [], texto)
  return (
    <section>
      <Encabezado titulo="Unidades de medida" detalle="Elige las unidades que tu equipo podrá usar en artículos, recetas y documentos." />
      <div className="cfg-filtros">
        <div className="search-box cfg-buscar"><Search size={16} aria-hidden="true" /><input className="input" placeholder="Busca por nombre, símbolo o código" value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Buscar unidad" /></div>
        {unidades && <span className="cfg-contador">{unidades.filter((u) => u.activa).length} activas de {unidades.length}</span>}
      </div>
      {error && <div className="aviso-error">{error}</div>}
      {!unidades ? <Vacio>Cargando…</Vacio> : GRUPOS_UNIDAD.map(([g, nombre]) => {
        const delGrupo = lista.filter((u) => u.grupo === g)
        if (!delGrupo.length) return null
        return (
          <div key={g} className="cfg-grupo-unidades">
            <h4>{nombre}</h4>
            <ul className="cfg-filas">{delGrupo.map((u) => (
              <li key={u.codigo}>
                <Interruptor valor={u.activa} onCambio={(v) => alternar(u, v)} etiqueta={`Activar ${u.nombre}`} />
                <span className="cfg-fila-nombre">{u.nombre}</span>
                <span className="cfg-simbolo">{u.simbolo}</span>
                <small className="cfg-codigo">{u.codigo}</small>
              </li>
            ))}</ul>
          </div>
        )
      })}
      {unidades && !lista.length && <Vacio>Ninguna unidad coincide.</Vacio>}
    </section>
  )
}
