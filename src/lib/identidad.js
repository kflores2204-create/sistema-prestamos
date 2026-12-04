import { getAccessToken } from './supabase'

// Llama a nuestro backend (que hace de intermediario con Decolecta para no
// exponer el token). Devuelve el JSON, o null si el documento no existe (404).
// Lanza un Error con el mensaje REAL del servidor si algo falla (token vencido,
// sin saldo, proveedor caido, sesion expirada...), para mostrarlo al usuario en
// lugar de confundirlo con "no encontrado".
async function consultar(url, mensajePorDefecto) {
  const token = await getAccessToken()
  let res
  try {
    res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
  } catch {
    throw new Error('Sin conexion con el servidor. Revisa tu internet.')
  }
  let data = null
  try { data = await res.json() } catch { /* respuesta sin JSON */ }

  if (res.status === 404) return null
  if (res.status === 403) throw new Error('Tu sesion expiro. Vuelve a iniciar sesion.')
  if (!res.ok) throw new Error(data?.error || `${mensajePorDefecto} (${res.status})`)
  return data
}

/**
 * Busca el nombre completo asociado a un DNI (via RENIEC/Decolecta).
 * Devuelve el nombre completo (string) o null si no se encontro nada.
 * Lanza un error si la consulta falla.
 */
export async function buscarNombrePorDni(dni) {
  const data = await consultar(`/api/consulta-dni?dni=${encodeURIComponent(dni)}`, 'Error consultando el DNI')
  return data?.nombre_completo || null
}

/** Igual que buscarNombrePorDni, pero para RUC (empresas). Devuelve el objeto o null. */
export async function buscarRazonSocialPorRuc(ruc) {
  return consultar(`/api/consulta-ruc?ruc=${encodeURIComponent(ruc)}`, 'Error consultando el RUC')
}
