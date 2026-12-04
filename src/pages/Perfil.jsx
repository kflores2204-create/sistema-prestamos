import { useRef, useState } from 'react'
import { Camera, KeyRound, Mail, Monitor, Moon, Sun, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useEmpresa } from '../lib/EmpresaContext'
import { paquetesActivos } from '../modulos/registro'
import {
  CODIGOS_PAIS, datosDePerfil, iniciales, nombreCompleto, separarCelular, tieneContrasena, usaGoogle, validarCelular, validarContrasenaNueva, validarCorreo,
} from '../lib/perfil'
import Modal from '../components/Modal'
import { setPreferencia, usePreferenciaTema } from '../lib/tema'

const OPCIONES_TEMA = [
  { id: 'sistema', nombre: 'Sistema', icono: Monitor, muestra: ['#f8fafc', '#0b0f1a'] },
  { id: 'claro', nombre: 'Claro', icono: Sun, muestra: ['#f8fafc', '#ffffff'] },
  { id: 'oscuro', nombre: 'Oscuro', icono: Moon, muestra: ['#0b0f1a', '#121826'] },
]

const LADO = 256

/** Recorta al centro y reduce a LADO x LADO (jpeg) para que la foto pese poco. */
function reducirFoto(archivo) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(archivo)
    const img = new Image()
    img.onload = () => {
      const lado = Math.min(img.width, img.height)
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = LADO
      canvas.getContext('2d').drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, LADO, LADO)
      URL.revokeObjectURL(url)
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo procesar la imagen.'))), 'image/jpeg', 0.85)
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Ese archivo no es una imagen válida.')) }
    img.src = url
  })
}

export default function Perfil({ user }) {
  const { empresaActual } = useEmpresa()
  const inicial = datosDePerfil(user)
  const tel = separarCelular(inicial.celular)
  const [nombres, setNombres] = useState(inicial.nombres)
  const [apellidos, setApellidos] = useState(inicial.apellidos)
  const [codigo, setCodigo] = useState(tel.codigo)
  const [numero, setNumero] = useState(tel.numero)
  const [nacimiento, setNacimiento] = useState(inicial.nacimiento)
  const [msg, setMsg] = useState(null) // { tipo: 'ok' | 'error', texto }
  const [guardando, setGuardando] = useState(false)
  const [subiendo, setSubiendo] = useState(false)
  const [correoModal, setCorreoModal] = useState(false)
  const [correoNuevo, setCorreoNuevo] = useState('')
  const [msgCorreo, setMsgCorreo] = useState(null)
  const archivo = useRef(null)
  const [claveModal, setClaveModal] = useState(false)
  const [claveActual, setClaveActual] = useState('')
  const [claveNueva, setClaveNueva] = useState('')
  const [claveRepetida, setClaveRepetida] = useState('')
  const [msgClave, setMsgClave] = useState(null)
  const [cambiandoClave, setCambiandoClave] = useState(false)
  const yaTieneClave = tieneContrasena(user)
  const preferenciaTema = usePreferenciaTema()

  const nombreMostrado = nombreCompleto({ nombres, apellidos }) || 'Usuario'
  // En produccion los permisos aun se basan en el correo: cambiarlo dejaria al usuario sin acceso.
  // Solo se permite donde ya rige la tenencia por usuario (paquete 'tenencia').
  const puedeCambiarCorreo = paquetesActivos(empresaActual).includes('tenencia') && !usaGoogle(user)

  async function guardar(ev) {
    ev.preventDefault()
    setMsg(null)
    if (!nombres.trim()) return setMsg({ tipo: 'error', texto: 'Escribe tu nombre.' })
    const cel = validarCelular(codigo, numero)
    if (!cel.ok) return setMsg({ tipo: 'error', texto: cel.error })
    if (nacimiento && nacimiento > new Date().toISOString().slice(0, 10)) return setMsg({ tipo: 'error', texto: 'La fecha de nacimiento no puede ser futura.' })
    setGuardando(true)
    const { error } = await supabase.auth.updateUser({
      data: { nombres: nombres.trim(), apellidos: apellidos.trim(), full_name: nombreCompleto({ nombres, apellidos }), celular: cel.celular, nacimiento: nacimiento || null },
    })
    setGuardando(false)
    setMsg(error ? { tipo: 'error', texto: `No se pudo guardar: ${error.message}` } : { tipo: 'ok', texto: 'Cambios guardados.' })
  }

  async function cambiarFoto(ev) {
    const f = ev.target.files?.[0]
    ev.target.value = ''
    if (!f) return
    setMsg(null); setSubiendo(true)
    try {
      const blob = await reducirFoto(f)
      const ruta = `${user.id}/avatar.jpg`
      const { error: e1 } = await supabase.storage.from('avatares').upload(ruta, blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '3600' })
      if (e1) throw new Error(/bucket/i.test(e1.message) ? 'Las fotos de perfil aún no están habilitadas en este entorno.' : e1.message)
      const { data } = supabase.storage.from('avatares').getPublicUrl(ruta)
      const { error: e2 } = await supabase.auth.updateUser({ data: { avatar_url: `${data.publicUrl}?v=${Date.now()}` } })
      if (e2) throw new Error(e2.message)
      setMsg({ tipo: 'ok', texto: 'Foto actualizada.' })
    } catch (e) { setMsg({ tipo: 'error', texto: e.message }) }
    setSubiendo(false)
  }

  async function quitarFoto() {
    setMsg(null); setSubiendo(true)
    await supabase.storage.from('avatares').remove([`${user.id}/avatar.jpg`])
    const { error } = await supabase.auth.updateUser({ data: { avatar_url: null } })
    setSubiendo(false)
    setMsg(error ? { tipo: 'error', texto: error.message } : { tipo: 'ok', texto: 'Foto eliminada.' })
  }

  async function cambiarContrasena(ev) {
    ev.preventDefault()
    setMsgClave(null)
    const falla = validarContrasenaNueva(claveNueva, claveRepetida, yaTieneClave ? claveActual : '')
    if (falla) return setMsgClave({ tipo: 'error', texto: falla })
    setCambiandoClave(true)
    if (yaTieneClave) {
      // se confirma la contraseña actual antes de cambiarla
      const { error: e0 } = await supabase.auth.signInWithPassword({ email: user.email, password: claveActual })
      if (e0) { setCambiandoClave(false); return setMsgClave({ tipo: 'error', texto: 'La contraseña actual no es correcta.' }) }
    }
    const { error } = await supabase.auth.updateUser({ password: claveNueva })
    setCambiandoClave(false)
    if (error) return setMsgClave({ tipo: 'error', texto: error.message })
    setClaveActual(''); setClaveNueva(''); setClaveRepetida('')
    setMsgClave({ tipo: 'ok', texto: yaTieneClave ? 'Contraseña actualizada.' : 'Contraseña creada. Ya puedes entrar con tu correo y contraseña.' })
  }

  async function pedirCambioCorreo(ev) {
    ev.preventDefault()
    setMsgCorreo(null)
    const nuevo = correoNuevo.trim().toLowerCase()
    if (!validarCorreo(nuevo)) return setMsgCorreo({ tipo: 'error', texto: 'Escribe un correo válido.' })
    if (nuevo === (user.email || '').toLowerCase()) return setMsgCorreo({ tipo: 'error', texto: 'Ese ya es tu correo actual.' })
    const { error } = await supabase.auth.updateUser({ email: nuevo })
    setMsgCorreo(error
      ? { tipo: 'error', texto: error.message }
      : { tipo: 'ok', texto: `Te enviamos un enlace de confirmación a ${nuevo}. Tu correo cambia cuando lo abras.` })
  }

  const avatar = inicial.avatarUrl
  const aviso = (m) => m && <div className={m.tipo === 'ok' ? 'aviso-ok' : 'aviso-error'}>{m.texto}</div>

  return (
    <div style={{ maxWidth: 520 }}>
      <div className="pagina-cabecera"><h2>Mi perfil</h2></div>
      <p className="pagina-sub">Tus datos personales. El celular nos servirá para conectar tu cuenta con Telegram (soporte y avisos).</p>

      <div className="perfil-foto">
        {avatar
          ? <img src={avatar} alt="" className="perfil-avatar" referrerPolicy="no-referrer" />
          : <div className="perfil-avatar perfil-avatar-fallback">{iniciales(nombreMostrado)}</div>}
        <div className="perfil-foto-acciones">
          <button type="button" className="btn secondary" disabled={subiendo} onClick={() => archivo.current?.click()}>
            <Camera size={16} strokeWidth={2.4} /> {subiendo ? 'Subiendo…' : avatar ? 'Cambiar foto' : 'Subir foto'}
          </button>
          {avatar && <button type="button" className="chip" disabled={subiendo} onClick={quitarFoto}><Trash2 size={13} /> Quitar</button>}
          <input ref={archivo} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={cambiarFoto} />
        </div>
      </div>

      <form onSubmit={guardar} className="cuenta-form" style={{ maxWidth: 'none', border: 0, padding: 0 }}>
        <label>Nombres
          <input className="input" required maxLength={60} value={nombres} onChange={(e) => setNombres(e.target.value)} />
        </label>
        <label>Apellidos
          <input className="input" maxLength={60} value={apellidos} onChange={(e) => setApellidos(e.target.value)} />
        </label>

        <div>
          <div style={{ fontSize: 13, marginBottom: 6 }}>Correo</div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ wordBreak: 'break-all' }}>{inicial.correo}</span>
            {puedeCambiarCorreo && (
              <button type="button" className="btn secondary" onClick={() => { setMsgCorreo(null); setCorreoNuevo(''); setCorreoModal(true) }}>
                <Mail size={16} strokeWidth={2.4} /> Cambiar
              </button>
            )}
          </div>
          {!puedeCambiarCorreo && (
            <small style={{ color: 'var(--muted)' }}>
              {usaGoogle(user)
                ? 'Entras con Google: el correo se cambia desde tu cuenta de Google.'
                : 'Cambiar el correo aún no está disponible en este entorno (los permisos todavía dependen de él). Pídeselo al administrador.'}
            </small>
          )}
        </div>

        <div>
          <div style={{ fontSize: 13, marginBottom: 6 }}>Celular</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <select className="input" style={{ width: 110 }} value={codigo} onChange={(e) => setCodigo(e.target.value)} aria-label="Código de país">
              {CODIGOS_PAIS.map((c) => <option key={c.codigo} value={c.codigo}>{c.codigo} {c.pais}</option>)}
            </select>
            <input className="input" inputMode="tel" autoComplete="tel-national" placeholder="987 654 321" value={numero} onChange={(e) => setNumero(e.target.value)} />
          </div>
        </div>

        <label>Fecha de nacimiento (opcional)
          <input className="input" type="date" value={nacimiento} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setNacimiento(e.target.value)} />
        </label>

        {aviso(msg)}
        <button className="btn" type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar cambios'}</button>
      </form>

      <div className="perfil-seccion">
        <div style={{ fontWeight: 600 }}>Apariencia</div>
        <small style={{ color: 'var(--muted)' }}>Elige cómo se ve el sistema en este dispositivo. “Sistema” sigue la configuración de tu celular o computadora.</small>
        <div className="tema-opciones" role="radiogroup" aria-label="Apariencia">
          {OPCIONES_TEMA.map(({ id, nombre, icono: Icono, muestra }) => (
            <button key={id} type="button" role="radio" aria-checked={preferenciaTema === id} className="tema-opcion" onClick={() => setPreferencia(id)}>
              <span className="tema-muestra" aria-hidden="true"><i style={{ background: muestra[0] }} /><i style={{ background: muestra[1] }} /></span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Icono size={15} strokeWidth={2.2} /> {nombre}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="perfil-seccion">
        <div style={{ fontWeight: 600 }}>Contraseña</div>
        <small style={{ color: 'var(--muted)' }}>
          {yaTieneClave ? 'Cámbiala cuando quieras.' : 'Entras con Google. Crea una contraseña para poder entrar también con tu correo.'}
        </small>
        <div><button type="button" className="btn secondary" onClick={() => { setMsgClave(null); setClaveModal(true) }}>
          <KeyRound size={16} strokeWidth={2.4} /> {yaTieneClave ? 'Cambiar contraseña' : 'Crear contraseña'}
        </button></div>
      </div>

      {claveModal && (
        <Modal title={yaTieneClave ? 'Cambiar contraseña' : 'Crear contraseña'} onClose={() => setClaveModal(false)} width={420}>
          <form onSubmit={cambiarContrasena} className="cuenta-form">
            {yaTieneClave && (
              <label>Contraseña actual
                <input className="input" type="password" required autoComplete="current-password" value={claveActual} onChange={(e) => setClaveActual(e.target.value)} />
              </label>
            )}
            <label>Contraseña nueva
              <input className="input" type="password" required minLength={8} autoComplete="new-password" value={claveNueva} onChange={(e) => setClaveNueva(e.target.value)} />
            </label>
            <label>Repite la contraseña nueva
              <input className="input" type="password" required minLength={8} autoComplete="new-password" value={claveRepetida} onChange={(e) => setClaveRepetida(e.target.value)} />
            </label>
            <small style={{ color: 'var(--muted)' }}>Mínimo 8 caracteres, con letras y números.</small>
            {aviso(msgClave)}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="chip" onClick={() => setClaveModal(false)}>Cerrar</button>
              <button className="btn" type="submit" disabled={cambiandoClave}>{cambiandoClave ? 'Guardando…' : 'Guardar'}</button>
            </div>
          </form>
        </Modal>
      )}

      {correoModal && (
        <Modal title="Cambiar correo" onClose={() => setCorreoModal(false)} width={420}>
          <form onSubmit={pedirCambioCorreo} className="cuenta-form">
            <p style={{ margin: 0, color: 'var(--muted)', fontSize: 14 }}>Con este correo iniciarás sesión. Te enviaremos un enlace para confirmarlo.</p>
            <label>Correo nuevo
              <input className="input" type="email" required autoFocus value={correoNuevo} onChange={(e) => setCorreoNuevo(e.target.value)} />
            </label>
            {aviso(msgCorreo)}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="chip" onClick={() => setCorreoModal(false)}>Cerrar</button>
              <button className="btn" type="submit">Enviar enlace</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
