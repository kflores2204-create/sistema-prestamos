// Piezas compartidas de las pantallas tipo IDPOS (Crear orden y detalle de la orden).
import { useEffect, useState } from 'react'
import { X, Plus, ChevronDown, UserRound, IdCard, Mail } from 'lucide-react'
import { supabase } from '../lib/supabase'
import ClienteModalCrear from './ClienteModalCrear'

export function Interruptor({ icono, etiqueta, valor, onCambio, disabled }) {
  return (
    <label className={`ip-interruptor ${disabled ? 'deshabilitado' : ''}`}>
      <span>{icono}{etiqueta}</span>
      <input type="checkbox" role="switch" checked={!!valor} disabled={disabled} onChange={(e) => onCambio(e.target.checked)} />
      <i aria-hidden="true" />
    </label>
  )
}

// Cliente: "Busca por nombre o documento" + "Identificación"; elegido: tarjeta, celular +51 y correo
export function ClientePOS({ empresaId, cliente, contacto, setContacto, onCambio, sinContacto }) {
  const [texto, setTexto] = useState('')
  const [tipoDoc, setTipoDoc] = useState('DNI')
  const [res, setRes] = useState([])
  const [abierto, setAbierto] = useState(false)
  const [creando, setCreando] = useState(false)
  const q = texto.trim()

  useEffect(() => {
    if (q.length < 2 || !empresaId) { setRes([]); return }
    const t = setTimeout(async () => {
      const limpio = q.replace(/[%,()]/g, ' ')
      const { data } = await supabase.from('clientes').select('id, nombre, dni, tipo_documento, celular, correo')
        .eq('empresa_id', empresaId).or(`nombre.ilike.%${limpio}%,dni.ilike.${limpio}%`).order('nombre').limit(8)
      setRes(data || [])
    }, 250)
    return () => clearTimeout(t)
  }, [q, empresaId])

  if (cliente) {
    return <>
      <div className="ip-cliente">
        <span className="ip-cliente-avatar"><UserRound size={16} /></span>
        <span className="ip-cliente-datos"><small>{cliente.dni || 'Sin documento'}</small><strong>{cliente.nombre}</strong></span>
        <button aria-label="Quitar cliente" onClick={() => onCambio(null)}><X size={14} /></button>
      </div>
      {!sinContacto && <div className="ip-contacto">
        <span className="ip-input-icono"><span className="ip-bandera" aria-hidden="true">🇵🇪</span>+51<ChevronDown size={12} />
          <input placeholder="000 000 000" inputMode="tel" maxLength={11} value={contacto.celular} onChange={(e) => setContacto({ ...contacto, celular: e.target.value.replace(/[^\d ]/g, '') })} aria-label="Celular" /></span>
        <span className="ip-input-icono"><Mail size={14} aria-hidden="true" /><input placeholder="correo@gmail.com" type="email" value={contacto.correo} onChange={(e) => setContacto({ ...contacto, correo: e.target.value })} aria-label="Correo" /></span>
      </div>}
    </>
  }
  return (
    <div className="ip-buscar-cliente">
      <span className="ip-input-icono">
        <UserRound size={15} aria-hidden="true" />
        <input placeholder="Busca por nombre o documento" value={texto} onChange={(e) => { setTexto(e.target.value); setAbierto(true) }} onFocus={() => setAbierto(true)}
          onBlur={() => setTimeout(() => setAbierto(false), 150)} aria-label="Buscar cliente" />
        <span className="ip-identificacion"><IdCard size={14} aria-hidden="true" />
          <select value={tipoDoc} onChange={(e) => setTipoDoc(e.target.value)} aria-label="Tipo de identificación">
            <option value="DNI">Identificación</option><option value="RUC">RUC</option><option value="CE">Carnet de extranjería</option><option value="PAS">Pasaporte</option>
          </select>
        </span>
      </span>
      {abierto && q.length > 0 && (
        <ul className="ip-sugerencias" role="listbox">
          <li><button className="crear" onMouseDown={(e) => e.preventDefault()} onClick={() => { setCreando(true); setAbierto(false) }}><Plus size={13} /> Crear cliente “{q}”</button></li>
          {res.map((c) => <li key={c.id}><button onMouseDown={(e) => e.preventDefault()} onClick={() => { onCambio(c); setTexto(''); setAbierto(false) }}><strong>{c.nombre}</strong><small>{c.dni || '—'}</small></button></li>)}
        </ul>
      )}
      {creando && <ClienteModalCrear nombreInicial={q} onClose={() => setCreando(false)} onCreado={(c) => { onCambio(c); setCreando(false); setTexto('') }} />}
    </div>
  )
}

