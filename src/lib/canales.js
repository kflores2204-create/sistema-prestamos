// Canales (nivel 1) y subcanales (nivel 2) para segmentar clientes. Funciones puras.

/** [{id, padre_id, nombre, orden, activo}] -> [{...canal, hijos: [subcanales]}] ordenado por orden y nombre. */
export function armarArbol(canales) {
  const porOrden = (a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, 'es')
  const raices = canales.filter((c) => !c.padre_id).sort(porOrden)
  return raices.map((r) => ({ ...r, hijos: canales.filter((c) => c.padre_id === r.id).sort(porOrden) }))
}

/** Opciones para elegir el canal de un cliente: cada canal activo y sus subcanales activos. */
export function opcionesParaCliente(canales) {
  return armarArbol(canales.filter((c) => c.activo)).map((r) => ({ canal: r, subcanales: r.hijos }))
}

/** 'Canal' o 'Canal › Subcanal' para mostrar. */
export function nombreCompleto(canalId, canales) {
  const c = canales.find((x) => x.id === canalId)
  if (!c) return ''
  const padre = c.padre_id ? canales.find((x) => x.id === c.padre_id) : null
  return padre ? `${padre.nombre} › ${c.nombre}` : c.nombre
}

/** Mensaje de error o ''. nivel: 'canal' | 'subcanal'. */
export function validarCanal({ nivel, nombre, padreId, orden }, canales, idActual = null) {
  const limpio = (nombre || '').trim()
  if (!limpio) return 'Escribe el nombre.'
  if (limpio.length > 60) return 'El nombre es demasiado largo (máximo 60 caracteres).'
  if (nivel === 'subcanal' && !padreId) return 'Elige el canal al que pertenece el subcanal.'
  if (!Number.isInteger(Number(orden)) || Number(orden) < 0) return 'El orden debe ser un número entero.'
  const padre = nivel === 'subcanal' ? padreId : null
  const repetido = canales.some((c) => c.id !== idActual && (c.padre_id || null) === (padre || null) && c.nombre.trim().toLowerCase() === limpio.toLowerCase())
  if (repetido) return nivel === 'subcanal' ? 'Ya existe un subcanal con ese nombre en este canal.' : 'Ya existe un canal con ese nombre.'
  return ''
}
