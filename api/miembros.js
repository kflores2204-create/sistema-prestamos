// Miembros de una empresa (membresias con alcance). La base de datos decide quien puede:
// el permiso 'equipo.gestionar' se consulta con tiene_permiso() usando el token del usuario,
// y las escrituras pasan por RLS con ese mismo token. El servicio de administrador (service role)
// se usa SOLO para traducir correos <-> ids de usuario, que el navegador no puede leer.
import { adminClient, clienteDeUsuario, verificarUsuario } from './_lib.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function puedeGestionar(db, empresaId) {
  const { data, error } = await db.rpc('tiene_permiso', { p_empresa: empresaId, p_permiso: 'equipo.gestionar' })
  return !error && data === true
}

async function datosDeUsuarios(ids) {
  const admin = adminClient()
  const out = {}
  await Promise.all([...new Set(ids)].map(async (id) => {
    const { data } = await admin.auth.admin.getUserById(id)
    const u = data?.user
    out[id] = u
      ? { email: u.email, nombre: u.user_metadata?.full_name || u.user_metadata?.name || null }
      : { email: null, nombre: null }
  }))
  return out
}

export default async function handler(req, res) {
  try {
    const usuario = await verificarUsuario(req)
    if (!usuario) return res.status(401).json({ error: 'Tu sesión expiró. Vuelve a ingresar.' })

    const db = clienteDeUsuario(req)
    const empresaId = req.method === 'GET' ? req.query.empresa_id : req.body?.empresa_id
    if (!UUID.test(empresaId || '')) return res.status(400).json({ error: 'Falta la empresa.' })
    if (!(await puedeGestionar(db, empresaId))) return res.status(403).json({ error: 'No tienes permiso para gestionar el equipo de esta empresa.' })

    if (req.method === 'GET') {
      const { data: locales } = await db.from('locales').select('id').eq('empresa_id', empresaId)
      const idsLocales = (locales || []).map((l) => l.id)
      let q = db.from('membresias').select('id, usuario_id, rol_id, empresa_id, local_id, roles(nombre)')
      q = idsLocales.length
        ? q.or(`empresa_id.eq.${empresaId},local_id.in.(${idsLocales.join(',')})`)
        : q.eq('empresa_id', empresaId)
      const { data: membresias, error } = await q
      if (error) return res.status(400).json({ error: error.message })

      // accesos anteriores (usuarios_empresas): equivalen a Administrador de toda la empresa
      const { data: legados } = await adminClient().from('usuarios_empresas').select('usuario_id, rol').eq('empresa_id', empresaId)

      const ids = [...(membresias || []).map((m) => m.usuario_id), ...(legados || []).map((l) => l.usuario_id)]
      const personas = await datosDeUsuarios(ids)

      const miembros = [
        ...(legados || []).map((l) => ({
          id: `legado:${l.usuario_id}`, legado: true, usuario_id: l.usuario_id, ...personas[l.usuario_id],
          rol: l.rol === 'admin' ? 'Administrador (acceso anterior)' : 'Miembro (acceso anterior)', local_id: null,
        })),
        ...(membresias || []).map((m) => ({
          id: m.id, legado: false, usuario_id: m.usuario_id, ...personas[m.usuario_id],
          rol_id: m.rol_id, rol: m.roles?.nombre || '—', local_id: m.local_id,
        })),
      ]
      return res.status(200).json({ miembros })
    }

    if (req.method === 'POST') {
      const { email, rol_id, local_id, nuevo } = req.body || {}
      if (!email || !UUID.test(rol_id || '')) return res.status(400).json({ error: 'Faltan el correo y el rol.' })
      if (local_id && !UUID.test(local_id)) return res.status(400).json({ error: 'Local inválido.' })

      // el rol debe ser de esta empresa (se valida antes de crear cualquier cuenta)
      const { data: rolOk } = await db.from('roles').select('id').eq('id', rol_id).eq('empresa_id', empresaId).maybeSingle()
      if (!rolOk) return res.status(400).json({ error: 'Ese rol no pertenece a esta empresa.' })

      const buscado = String(email).trim().toLowerCase()
      const { data: lista, error: errLista } = await adminClient().auth.admin.listUsers({ perPage: 1000 })
      if (errLista) return res.status(400).json({ error: errLista.message })
      let encontrado = lista.users.find((u) => (u.email || '').toLowerCase() === buscado)
      const yaExistia = Boolean(encontrado)

      if (!encontrado) {
        // sin cuenta: solo se crea si el formulario mando los datos de la persona nueva
        if (!nuevo) return res.status(404).json({ codigo: 'SIN_CUENTA', error: 'Esa persona aún no tiene cuenta. Completa sus datos para crearla.' })
        const nombre = String(nuevo.nombre || '').trim()
        const clave = String(nuevo.password || '')
        if (!nombre || nombre.length > 80) return res.status(400).json({ error: 'Escribe el nombre de la persona.' })
        if (clave.length < 8) return res.status(400).json({ error: 'La contraseña temporal debe tener al menos 8 caracteres.' })
        const { data: creado, error: errCrear } = await adminClient().auth.admin.createUser({
          email: buscado, password: clave, email_confirm: true,
          user_metadata: { full_name: nombre, creado_por: usuario.email },
        })
        if (errCrear) return res.status(400).json({ error: errCrear.message })
        encontrado = creado.user
      }

      const fila = { usuario_id: encontrado.id, rol_id, ...(local_id ? { local_id } : { empresa_id: empresaId }) }
      const { data, error } = await db.from('membresias').insert(fila).select('id').single()
      if (error) {
        // si la cuenta se acaba de crear en este pedido, no se deja huerfana
        if (!yaExistia) await adminClient().auth.admin.deleteUser(encontrado.id)
        const msg = error.code === '23505' ? 'Esa persona ya tiene acceso en ese alcance.' : error.message
        return res.status(400).json({ error: msg })
      }
      return res.status(200).json({ id: data.id, asociado: yaExistia })
    }

    if (req.method === 'DELETE') {
      const { id } = req.body || {}
      if (!UUID.test(id || '')) return res.status(400).json({ error: 'Falta el acceso a quitar.' })
      const { data, error } = await db.from('membresias').delete().eq('id', id).select('id')
      if (error) return res.status(400).json({ error: error.message })
      if (!data?.length) return res.status(404).json({ error: 'No se encontró ese acceso.' })
      return res.status(200).json({ ok: true })
    }

    return res.status(405).json({ error: 'Metodo no permitido' })
  } catch (err) {
    console.error('[miembros]', err?.message)
    return res.status(500).json({ error: 'Error inesperado al gestionar el equipo.' })
  }
}
