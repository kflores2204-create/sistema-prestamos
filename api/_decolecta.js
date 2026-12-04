// Cliente compartido para consultar Decolecta (RENIEC / SUNAT).
// El archivo empieza con "_" para que Vercel NO lo trate como una funcion /api.
//
// Devuelve siempre { ok, status, codigo, error, data } y deja en los logs de
// Vercel (Runtime Logs) la causa REAL cuando algo falla, sin imprimir el token.
//
// Codigos:
//   sin_token          -> falta DECOLECTA_TOKEN en Vercel
//   proveedor_rechazo  -> Decolecta rechazo el token (vencido, sin saldo, servicio cerrado)
//   no_encontrado      -> el documento no existe en el padron
//   limite             -> se agoto la cuota / demasiadas consultas
//   timeout            -> Decolecta no respondio a tiempo
//   proveedor_caido    -> Decolecta devolvio error 5xx o respuesta invalida
//   red                -> no se pudo conectar con Decolecta
export async function consultarDecolecta(ruta, numero, etiqueta) {
  const token = process.env.DECOLECTA_TOKEN
  if (!token) {
    console.error(`[${etiqueta}] DECOLECTA_TOKEN no esta configurado en este entorno`)
    return {
      ok: false, status: 500, codigo: 'sin_token',
      error: 'Falta configurar DECOLECTA_TOKEN en las variables de entorno del servidor',
    }
  }

  const control = new AbortController()
  const reloj = setTimeout(() => control.abort(), 8000)
  try {
    const r = await fetch(`https://api.decolecta.com/v1/${ruta}?numero=${encodeURIComponent(numero)}`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      signal: control.signal,
    })
    const texto = await r.text()

    if (!r.ok) {
      console.error(`[${etiqueta}] Decolecta respondio ${r.status}: ${texto.slice(0, 300)}`)
      if (r.status === 401 || r.status === 403) {
        return {
          ok: false, status: 502, codigo: 'proveedor_rechazo',
          error: 'El proveedor (Decolecta) rechazo la consulta: el token puede estar vencido, sin saldo, o el servicio fue cerrado.',
        }
      }
      if (r.status === 404 || r.status === 422) {
        return { ok: false, status: 404, codigo: 'no_encontrado', error: 'No se encontraron datos para ese numero.' }
      }
      if (r.status === 429) {
        return {
          ok: false, status: 429, codigo: 'limite',
          error: 'Se alcanzo el limite de consultas del proveedor. Intenta mas tarde o revisa tu plan en Decolecta.',
        }
      }
      return {
        ok: false, status: 502, codigo: 'proveedor_caido',
        error: `El proveedor de datos respondio con un error (${r.status}).`,
      }
    }

    try {
      return { ok: true, data: JSON.parse(texto) }
    } catch {
      console.error(`[${etiqueta}] Decolecta devolvio algo que no es JSON: ${texto.slice(0, 200)}`)
      return {
        ok: false, status: 502, codigo: 'proveedor_caido',
        error: 'El proveedor de datos devolvio una respuesta invalida.',
      }
    }
  } catch (err) {
    if (err.name === 'AbortError') {
      console.error(`[${etiqueta}] Decolecta no respondio en 8 segundos`)
      return { ok: false, status: 504, codigo: 'timeout', error: 'El proveedor de datos tardo demasiado en responder.' }
    }
    console.error(`[${etiqueta}] No se pudo conectar con Decolecta: ${err.message}`)
    return { ok: false, status: 502, codigo: 'red', error: 'No se pudo conectar con el proveedor de datos.' }
  } finally {
    clearTimeout(reloj)
  }
}
