// Alta y configuracion de negocios (empresas) y de sus paquetes de modulos.
// Solo el dueno de la plataforma (correos en ADMIN_EMAILS) puede usarlo: los modulos son parte
// del producto, no algo que cada empresa se active sola. Usa service role porque crea
// organizacion, empresa, roles base y primer administrador en una sola operacion (crear_empresa).
import { adminClient, verificarAdmin } from './_lib.js'
import { normalizarPaquetes, PLANTILLAS, slugDeNombre } from '../src/lib/paquetes.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function handler(req, res) {
  try {
    const dueno = await verificarAdmin(req)
    if (!dueno) return res.status(403).json({ error: 'Solo el administrador de la plataforma puede gestionar negocios.' })
    const admin = adminClient()

    if (req.method === 'GET') {
      const { data, error } = await admin.from('empresas').select('id, nombre, slug, paquetes, creado_en').order('creado_en')
      if (error) return res.status(400).json({ error: error.message })
      return res.status(200).json({ negocios: data })
    }

    if (req.method === 'POST') {
      const nombre = String(req.body?.nombre || '').trim()
      if (!nombre || nombre.length > 80) return res.status(400).json({ error: 'Escribe el nombre del negocio (máx. 80 caracteres).' })
      const slug = slugDeNombre(req.body?.slug || nombre)
      if (!slug) return res.status(400).json({ error: 'El código del negocio no es válido.' })
      let lista = req.body?.paquetes
      if (!lista && req.body?.plantilla) lista = PLANTILLAS.find((p) => p.id === req.body.plantilla)?.paquetes
      const paquetes = normalizarPaquetes(lista)
      if (!paquetes) return res.status(400).json({ error: 'Los módulos elegidos no son válidos.' })

      const { data, error } = await admin.rpc('crear_empresa', { p_nombre: nombre, p_slug: slug, p_paquetes: paquetes, p_admin: dueno.id })
      if (error) {
        const dup = error.code === '23505'
        return res.status(dup ? 409 : 400).json({ error: dup ? 'Ya existe un negocio con ese código.' : error.message })
      }
      return res.status(201).json({ id: data, slug, paquetes })
    }

    if (req.method === 'PATCH') {
      const id = req.body?.empresa_id
      if (!UUID.test(id || '')) return res.status(400).json({ error: 'Falta el negocio.' })
      const paquetes = normalizarPaquetes(req.body?.paquetes)
      if (!paquetes) return res.status(400).json({ error: 'Los módulos elegidos no son válidos.' })
      const { error } = await admin.from('empresas').update({ paquetes }).eq('id', id)
      if (error) return res.status(400).json({ error: error.message })
      return res.status(200).json({ ok: true, paquetes })
    }

    return res.status(405).json({ error: 'Método no permitido.' })
  } catch (e) {
    console.error('negocios:', e)
    return res.status(500).json({ error: 'Error interno.' })
  }
}
