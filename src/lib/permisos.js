// Utilidades puras para pantallas de roles y permisos (sin acceso a base de datos: se prueban en vitest).

const ETIQUETA_MODULO = {
  ventas: 'Ventas', catalogo: 'Catálogo', caja: 'Caja', inventario: 'Inventario', compras: 'Compras',
  comprobantes: 'Comprobantes', clientes: 'Clientes', prestamos: 'Préstamos', reportes: 'Reportes',
  impresion: 'Impresión', equipo: 'Equipo', configuracion: 'Configuración',
}

export function etiquetaModulo(modulo) {
  return ETIQUETA_MODULO[modulo] || modulo
}

/** Agrupa [{clave, modulo, descripcion}] por modulo, conservando el orden de aparicion. */
export function agruparPermisos(permisos) {
  const grupos = new Map()
  for (const p of permisos) {
    if (!grupos.has(p.modulo)) grupos.set(p.modulo, [])
    grupos.get(p.modulo).push(p)
  }
  return [...grupos].map(([modulo, items]) => ({ modulo, etiqueta: etiquetaModulo(modulo), items }))
}

/** Alterna una clave en un Set sin mutarlo. */
export function alternarPermiso(seleccion, clave) {
  const nuevo = new Set(seleccion)
  if (nuevo.has(clave)) nuevo.delete(clave)
  else nuevo.add(clave)
  return nuevo
}

/** Marca o desmarca todo un grupo. */
export function alternarGrupo(seleccion, grupo) {
  const claves = grupo.items.map((i) => i.clave)
  const todos = claves.every((c) => seleccion.has(c))
  const nuevo = new Set(seleccion)
  for (const c of claves) (todos ? nuevo.delete(c) : nuevo.add(c))
  return nuevo
}

/** Valida el formulario de un rol propio. Devuelve un mensaje de error o ''. */
export function validarRol(nombre, seleccion, existentes = [], idActual = null) {
  const limpio = (nombre || '').trim()
  if (!limpio) return 'Escribe el nombre del rol.'
  if (limpio.length > 40) return 'El nombre es demasiado largo (máximo 40 caracteres).'
  if (existentes.some((r) => r.id !== idActual && r.nombre.trim().toLowerCase() === limpio.toLowerCase())) {
    return 'Ya existe un rol con ese nombre.'
  }
  if (seleccion.size === 0) return 'Elige al menos un permiso.'
  return ''
}

/** Normaliza el codigo de un local: mayusculas, sin espacios ni simbolos. */
export function normalizarCodigo(texto) {
  return (texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20)
}

/** Texto del alcance de una membresia: 'Toda la empresa' o el nombre del local. */
export function textoAlcance(miembro, locales) {
  if (!miembro.local_id) return 'Toda la empresa'
  return locales.find((l) => l.id === miembro.local_id)?.nombre || 'Local'
}
