// Reglas puras de grupos de toppings y modificadores (migración 0021): configuración y elección al vender.

export const TIPOS_GRUPO = {
  topping: { ruta: 'toppings', titulo: 'Grupos de toppings', singular: 'grupo de toppings', opcion: 'topping',
    ayuda: 'Opciones que se agregan al producto, como ingredientes o adiciones. Cada topping es un producto de tipo Topping.' },
  modificador: { ruta: 'modificadores', titulo: 'Grupos de modificadores', singular: 'grupo de modificadores', opcion: 'modificador',
    ayuda: 'Opciones que cambian la preparación del plato, como el término o el tipo de leche. Cada una con su precio (puede ser 0).' },
}
export const tipoDeRuta = (ruta) => Object.keys(TIPOS_GRUPO).find((k) => TIPOS_GRUPO[k].ruta === ruta) || null

/** "Opcional · hasta 3", "Obligatorio · elige 1", "Obligatorio · de 1 a 3". */
export function textoReglas(g) {
  const min = Number(g.minimo) || 0; const max = Number(g.maximo) || 1
  if (!min) return `Opcional · hasta ${max}`
  return min === max ? `Obligatorio · elige ${min}` : `Obligatorio · de ${min} a ${max}`
}

/** Valida el formulario de un grupo. Devuelve el mensaje de error o null. */
export function validarGrupo(f, tipo) {
  if (!f.nombre?.trim()) return 'Escribe el nombre del grupo.'
  if (f.nombre.trim().length > 60) return 'El nombre admite hasta 60 caracteres.'
  const min = Number(f.minimo); const max = Number(f.maximo); const porOpcion = Number(f.max_por_opcion)
  if (!Number.isInteger(min) || min < 0) return 'El mínimo debe ser 0 o más.'
  if (!Number.isInteger(max) || max < 1 || max > 50) return 'El máximo va de 1 a 50.'
  if (min > max) return 'El mínimo no puede ser mayor que el máximo.'
  if (!Number.isInteger(porOpcion) || porOpcion < 1 || porOpcion > 50) return 'El máximo por opción va de 1 a 50.'
  const ops = f.opciones || []
  if (!ops.length) return `Agrega al menos un ${TIPOS_GRUPO[tipo].opcion}.`
  if (min > ops.length * porOpcion) return `Con ${ops.length} opciones no se puede llegar al mínimo de ${min}.`
  if (tipo === 'modificador') {
    for (const o of ops) {
      if (!o.nombre?.trim()) return 'Escribe el nombre de cada modificador.'
      if (o.precio === '' || !(Number(o.precio) >= 0)) return `Revisa el precio de ${o.nombre.trim()}.`
    }
    const nombres = ops.map((o) => o.nombre.trim().toLowerCase())
    if (new Set(nombres).size !== nombres.length) return 'Hay modificadores repetidos.'
  } else {
    for (const o of ops) if (o.precio !== '' && o.precio != null && !(Number(o.precio) >= 0)) return 'Revisa los precios de los toppings.'
    const ids = ops.map((o) => o.producto_id)
    if (new Set(ids).size !== ids.length) return 'Hay toppings repetidos.'
  }
  return null
}

/** JSON para guardar_grupo_opciones. */
export function payloadGrupo(f, tipo) {
  return {
    id: f.id || null, tipo, nombre: f.nombre.trim(), descripcion: f.descripcion?.trim() || null,
    minimo: Number(f.minimo), maximo: Number(f.maximo), max_por_opcion: Number(f.max_por_opcion), activo: f.activo !== false,
    opciones: f.opciones.map((o) => (tipo === 'modificador'
      ? { id: o.id || null, nombre: o.nombre.trim(), precio: Number(o.precio), activo: o.activo !== false }
      : { id: o.id || null, producto_id: o.producto_id, precio: o.precio === '' || o.precio == null ? null : Number(o.precio), activo: o.activo !== false })),
  }
}

/** Precio de una opción: el propio, o el del topping. */
export const precioOpcion = (o, productos = []) => Number(o.precio ?? productos.find((p) => p.id === o.producto_id)?.precio ?? 0)
export const nombreOpcion = (o, productos = []) => o.nombre || productos.find((p) => p.id === o.producto_id)?.nombre || 'Opción'

/**
 * Elección en Crear orden. grupos: [{id, nombre, minimo, maximo, max_por_opcion, opciones:[{id, nombre, precio}]}];
 * eleccion: { [opcion_id]: cantidad }. Devuelve { errores: {grupo_id: msg}, extra, opciones: [{opcion_id, cantidad, nombre, grupo, precio}] }.
 */
export function evaluarEleccion(grupos, eleccion) {
  const errores = {}; const opciones = []; let extra = 0
  for (const g of grupos) {
    let n = 0
    for (const o of g.opciones) {
      const c = Number(eleccion[o.id]) || 0
      if (!c) continue
      n += c
      opciones.push({ opcion_id: o.id, cantidad: c, nombre: o.nombre, grupo: g.nombre, precio: Number(o.precio) })
      extra += Number(o.precio) * c
    }
    if (n < g.minimo) errores[g.id] = g.minimo === 1 ? 'Elige una opción.' : `Elige al menos ${g.minimo}.`
    else if (n > g.maximo) errores[g.id] = `Máximo ${g.maximo}.`
  }
  return { errores, extra: Math.round(extra * 100) / 100, opciones }
}

/** ¿Se puede sumar uno más de esta opción? */
export function puedeSumar(g, eleccion, opcionId) {
  const total = g.opciones.reduce((a, o) => a + (Number(eleccion[o.id]) || 0), 0)
  const actual = Number(eleccion[opcionId]) || 0
  return actual < g.max_por_opcion && (total < g.maximo || (g.maximo === 1 && g.max_por_opcion === 1))
}

/** Al tocar una opción: en grupos de una sola elección, reemplaza; si no, suma hasta los límites. */
export function alternarOpcion(g, eleccion, opcionId, delta = 1) {
  const e = { ...eleccion }
  const actual = Number(e[opcionId]) || 0
  if (delta < 0) { if (actual <= 1) delete e[opcionId]; else e[opcionId] = actual - 1; return e }
  if (g.maximo === 1 && g.max_por_opcion === 1) {
    for (const o of g.opciones) delete e[o.id]
    if (!actual) e[opcionId] = 1
    return e
  }
  if (g.max_por_opcion === 1 && actual) { delete e[opcionId]; return e }
  if (!puedeSumar(g, e, opcionId)) return e
  e[opcionId] = actual + 1
  return e
}

/** Clave de la línea del carrito: el mismo producto con las mismas opciones y sin comentario se junta. */
export const claveLinea = (productoId, opciones = []) =>
  [productoId, ...opciones.map((o) => `${o.opcion_id}x${o.cantidad}`).sort()].join('|')

/** Texto corto de las opciones de una línea: "3/4 · Huevo frito x2". */
export const textoOpciones = (opciones = []) => opciones.map((o) => (o.cantidad > 1 ? `${o.nombre} x${o.cantidad}` : o.nombre)).join(' · ')
