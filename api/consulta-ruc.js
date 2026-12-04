import { verificarUsuario } from './_lib.js'
import { consultarDecolecta } from './_decolecta.js'

// Consulta de RUC (dato publico de registro comercial, sin restricciones de
// proteccion de datos personales, a diferencia del DNI). Usa Decolecta como
// proveedor: https://decolecta.com/services/2-api-sunat-consulta-ruc.html
//
// Requiere la variable de entorno DECOLECTA_TOKEN en Vercel (Project Settings
// -> Environment Variables). El token NUNCA se expone al navegador: esta
// funcion corre en el servidor y actua de intermediario.
// Cada fallo queda en Vercel -> Logs con el prefijo [consulta-ruc].
export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Metodo no permitido' })

  let usuario
  try {
    usuario = await verificarUsuario(req)
  } catch (err) {
    console.error('[consulta-ruc] Fallo verificando al usuario:', err.message)
    return res.status(500).json({ error: 'Error de configuracion del servidor: ' + err.message, codigo: 'config' })
  }
  if (!usuario) return res.status(403).json({ error: 'No autorizado' })

  const ruc = String(req.query.ruc || '').trim()
  if (!/^\d{11}$/.test(ruc)) {
    return res.status(400).json({ error: 'El RUC debe tener 11 digitos' })
  }

  const r = await consultarDecolecta('sunat/ruc', ruc, 'consulta-ruc')
  if (!r.ok) return res.status(r.status).json({ error: r.error, codigo: r.codigo })

  const data = r.data
  res.status(200).json({
    ruc,
    razon_social: data.razon_social || data.nombre_o_razon_social || data.nombre || null,
    direccion: data.direccion || null,
    estado: data.estado || null,
    condicion: data.condicion || null,
  })
}
