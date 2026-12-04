// Datos de perfil del usuario. Viven en user_metadata de Supabase Auth (funciona igual en demo y
// produccion, sin tablas nuevas). El celular se guarda normalizado (+51987654321) porque sera la
// llave para vincular la cuenta con Telegram.

export const CODIGOS_PAIS = [
  { codigo: '+51', pais: 'Perú' }, { codigo: '+57', pais: 'Colombia' }, { codigo: '+593', pais: 'Ecuador' },
  { codigo: '+56', pais: 'Chile' }, { codigo: '+54', pais: 'Argentina' }, { codigo: '+52', pais: 'México' },
  { codigo: '+591', pais: 'Bolivia' }, { codigo: '+1', pais: 'EE. UU.' }, { codigo: '+34', pais: 'España' },
]

export function validarCorreo(correo) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(correo || '').trim())
}

/** Devuelve { ok, celular, error }. Vacio es valido (el celular es opcional). Peru: 9 digitos que empiezan con 9. */
export function validarCelular(codigo, numero) {
  const digitos = String(numero || '').replace(/[\s\-().]/g, '')
  if (!digitos) return { ok: true, celular: '' }
  if (!/^\d+$/.test(digitos)) return { ok: false, error: 'El celular solo debe tener números.' }
  if (!CODIGOS_PAIS.some((c) => c.codigo === codigo)) return { ok: false, error: 'Elige un código de país válido.' }
  if (codigo === '+51' && !/^9\d{8}$/.test(digitos)) return { ok: false, error: 'En Perú el celular tiene 9 dígitos y empieza con 9.' }
  if (codigo !== '+51' && (digitos.length < 6 || digitos.length > 12)) return { ok: false, error: 'El celular debe tener entre 6 y 12 dígitos.' }
  return { ok: true, celular: `${codigo}${digitos}` }
}

/** Separa "+51987654321" en { codigo: '+51', numero: '987654321' } usando el codigo mas largo que coincida. */
export function separarCelular(celular) {
  const c = String(celular || '')
  const coincide = [...CODIGOS_PAIS].sort((a, b) => b.codigo.length - a.codigo.length).find((x) => c.startsWith(x.codigo))
  return coincide ? { codigo: coincide.codigo, numero: c.slice(coincide.codigo.length) } : { codigo: '+51', numero: '' }
}

/** Lee del usuario de Supabase los campos de perfil ya ordenados. */
export function datosDePerfil(user) {
  const m = user?.user_metadata || {}
  const completo = (m.full_name || m.name || '').trim()
  const [primero = '', ...resto] = completo.split(/\s+/).filter(Boolean)
  return {
    nombres: m.nombres ?? primero,
    apellidos: m.apellidos ?? resto.join(' '),
    celular: m.celular || '',
    nacimiento: m.nacimiento || '',
    avatarUrl: m.avatar_url || '',
    correo: user?.email || '',
  }
}

export function nombreCompleto({ nombres, apellidos }) {
  return [nombres, apellidos].map((x) => String(x || '').trim()).filter(Boolean).join(' ')
}

export function iniciales(nombre) {
  return String(nombre || 'U').split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase() || 'U'
}

/** ¿La cuenta entra con Google? (entonces el correo lo maneja Google, no la app). */
export function usaGoogle(user) {
  return (user?.app_metadata?.providers || [user?.app_metadata?.provider]).includes('google')
}

/** ¿La cuenta ya tiene contraseña (proveedor email)? Si solo entra con Google, "cambiar" es "crear". */
export function tieneContrasena(user) {
  return (user?.app_metadata?.providers || [user?.app_metadata?.provider]).includes('email')
}

/** Devuelve un texto de error o null si la contraseña nueva es aceptable. */
export function validarContrasenaNueva(nueva, repetida, actual = '') {
  if (String(nueva || '').length < 8) return 'La contraseña nueva debe tener al menos 8 caracteres.'
  if (!/[A-Za-z]/.test(nueva) || !/\d/.test(nueva)) return 'Usa letras y números en la contraseña.'
  if (nueva !== repetida) return 'Las contraseñas no coinciden.'
  if (actual && nueva === actual) return 'La contraseña nueva debe ser distinta de la actual.'
  return null
}
