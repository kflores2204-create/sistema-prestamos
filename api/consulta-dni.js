import { verificarUsuario } from './_lib.js'
import { consultarDecolecta } from './_decolecta.js'

// Consulta de DNI via Decolecta (RENIEC): https://api.decolecta.com/v1/reniec/dni
//
// OJO: Decolecta marca en su pagina de marketing que este servicio "ya no se
// ofrece de forma publica" por la normativa de proteccion de datos, pero su
// documentacion tecnica sigue publicando el endpoint completo. Si el codigo de
// error es 'proveedor_rechazo' de forma consistente, es senal de que el acceso
// se cerro de verdad y hay que migrar a otro proveedor (apiperu.dev, Factiliza).
//
// Requiere la misma variable de entorno DECOLECTA_TOKEN que consulta-ruc.js.
// Cada fallo queda en Vercel -> Logs con el prefijo [consulta-dni].
export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Metodo no permitido' })

  let usuario
  try {
    usuario = await verificarUsuario(req)
  } catch (err) {
    console.error('[consulta-dni] Fallo verificando al usuario:', err.message)
    return res.status(500).json({ error: 'Error de configuracion del servidor: ' + err.message, codigo: 'config' })
  }
  if (!usuario) return res.status(403).json({ error: 'No autorizado' })

  const dni = String(req.query.dni || '').trim()
  if (!/^\d{8}$/.test(dni)) {
    return res.status(400).json({ error: 'El DNI debe tener 8 digitos' })
  }

  const r = await consultarDecolecta('reniec/dni', dni, 'consulta-dni')
  if (!r.ok) return res.status(r.status).json({ error: r.error, codigo: r.codigo })

  const data = r.data
  res.status(200).json({
    dni,
    nombre_completo: data.full_name || null,
    nombres: data.first_name || null,
    apellido_paterno: data.first_last_name || null,
    apellido_materno: data.second_last_name || null,
  })
}
