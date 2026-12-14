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

/** Valida los datos del grupo (nombre, mínimo y máximo). Devuelve el mensaje de error o null. */
export function validarGrupo(f) {
  if (!f.nombre?.trim()) return 'Escribe el nombre del grupo.'
  if (f.nombre.trim().length > 60) return 'El nombre admite hasta 60 caracteres.'
  const min = Number(f.minimo); const max = Number(f.maximo)
  if (!Number.isInteger(min) || min < 0) return 'El mínimo debe ser 0 o más.'
  if (!Number.isInteger(max) || max < 1 || max > 50) return 'El máximo va de 1 a 50.'
  if (min > max) return 'El mínimo no puede ser mayor que el máximo.'
  return null
}

/** JSON con los datos del grupo para guardar_grupo_opciones (sin tocar sus opciones). */
export function payloadGrupo(f, tipo) {
  return { id: f.id || null, tipo, nombre: f.nombre.trim(), descripcion: f.descripcion?.trim() || null,
    minimo: Number(f.minimo), maximo: Number(f.maximo), activo: f.activo !== false }
}

/** Valida las opciones de un grupo: máximo por opción, nombre y precio. */
export function validarOpciones(opciones, tipo, grupo) {
  for (const o of opciones) {
    const m = Number(o.maximo)
    if (!Number.isInteger(m) || m < 1 || m > 50) return 'El máximo por opción va de 1 a 50.'
    if (tipo === 'modificador') {
      if (!o.nombre?.trim()) return 'Escribe el nombre de cada modificador.'
      if (o.precio === '' || !(Number(o.precio) >= 0)) return `Revisa el precio de ${o.nombre.trim()}.`
    } else if (o.precio !== '' && o.precio != null && !(Number(o.precio) >= 0)) return 'Revisa los precios de los toppings.'
  }
  const claves = opciones.map((o) => (tipo === 'modificador' ? o.nombre.trim().toLowerCase() : o.producto_id))
  if (new Set(claves).size !== claves.length) return `Hay ${tipo === 'modificador' ? 'modificadores' : 'toppings'} repetidos.`
  const activas = opciones.filter((o) => o.activo !== false)
  if (grupo && activas.length && Number(grupo.minimo) > activas.reduce((a, o) => a + Number(o.maximo), 0)) {
    return `Con estas opciones no se llega al mínimo de ${grupo.minimo} del grupo.`
  }
  return null
}

export function payloadOpciones(id, opciones, tipo) {
  return {
    id, opciones: opciones.map((o) => (tipo === 'modificador'
      ? { id: o.id || null, nombre: o.nombre.trim(), precio: Number(o.precio), maximo: Number(o.maximo), activo: o.activo !== false }
      : { id: o.id || null, producto_id: o.producto_id, precio: o.precio === '' || o.precio == null ? null : Number(o.precio), maximo: Number(o.maximo), activo: o.activo !== false })),
  }
}

/** "2 categorías · 1 subcategoría · 3 productos" */
export function textoAsociado({ categorias = 0, subcategorias = 0, productos = 0 }) {
  const p = (n, s, pl) => `${n} ${n === 1 ? s : pl}`
  const partes = []
  if (categorias) partes.push(p(categorias, 'categoría', 'categorías'))
  if (subcategorias) partes.push(p(subcategorias, 'subcategoría', 'subcategorías'))
  if (productos) partes.push(p(productos, 'producto', 'productos'))
  return partes.join(' · ') || 'Sin asociar'
}

/** Precio de una opción: el propio, o el del topping. */
export const precioOpcion = (o, productos = []) => Number(o.precio ?? productos.find((p) => p.id === o.producto_id)?.precio ?? 0)
export const nombreOpcion = (o, productos = []) => o.nombre || productos.find((p) => p.id === o.producto_id)?.nombre || 'Opción'

/**
 * Elección en Crear orden. grupos: [{id, nombre, minimo, maximo, opciones:[{id, nombre, precio, maximo}]}];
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

const maxDe = (g, id) => Number(g.opciones.find((o) => o.id === id)?.maximo) || 1
/** El grupo se elige como radio: máximo 1 y cada opción máximo 1. */
export const esUnica = (g) => g.maximo === 1 && g.opciones.every((o) => (Number(o.maximo) || 1) === 1)

/** ¿Se puede sumar uno más de esta opción? */
export function puedeSumar(g, eleccion, opcionId) {
  const total = g.opciones.reduce((a, o) => a + (Number(eleccion[o.id]) || 0), 0)
  const actual = Number(eleccion[opcionId]) || 0
  return actual < maxDe(g, opcionId) && total < g.maximo
}

/** Al tocar una opción: en grupos de una sola elección, reemplaza; si no, suma hasta los límites. */
export function alternarOpcion(g, eleccion, opcionId, delta = 1) {
  const e = { ...eleccion }
  const actual = Number(e[opcionId]) || 0
  if (delta < 0) { if (actual <= 1) delete e[opcionId]; else e[opcionId] = actual - 1; return e }
  if (esUnica(g)) {
    for (const o of g.opciones) delete e[o.id]
    if (!actual) e[opcionId] = 1
    return e
  }
  if (maxDe(g, opcionId) === 1 && actual) { delete e[opcionId]; return e }
  if (!puedeSumar(g, e, opcionId)) return e
  e[opcionId] = actual + 1
  return e
}

/** Clave de la línea del carrito: el mismo producto con las mismas opciones y sin comentario se junta. */
export const claveLinea = (productoId, opciones = []) =>
  [productoId, ...opciones.map((o) => `${o.opcion_id}x${o.cantidad}`).sort()].join('|')

/** Texto corto de las opciones de una línea: "3/4 · Huevo frito x2". */
export const textoOpciones = (opciones = []) => opciones.map((o) => (o.cantidad > 1 ? `${o.nombre} x${o.cantidad}` : o.nombre)).join(' · ')

/** "Opcional, Mín. 0 Máx. 20" / "Obligatorio, Mín. 1 Máx. 1", como IDPOS. */
export const reglasCortas = (g) => `${Number(g.minimo) > 0 ? 'Obligatorio' : 'Opcional'}, Mín. ${g.minimo} Máx. ${g.maximo}`

/**
 * Ids de productos asociados a un grupo: los elegidos uno a uno y los que están en una categoría
 * o subcategoría asociada (una categoría incluye a sus subcategorías). No cuenta toppings ni combos.
 */
export function productosAsociados(productos, categorias, productoIds = [], categoriaIds = []) {
  const padre = Object.fromEntries(categorias.map((c) => [c.id, c.padre_id]))
  const cats = new Set(categoriaIds)
  const ids = new Set(productoIds)
  for (const p of productos) {
    if (['topping', 'combo'].includes(p.clase)) continue
    if (p.categoria_id && (cats.has(p.categoria_id) || cats.has(padre[p.categoria_id]))) ids.add(p.id)
  }
  return [...ids]
}

/** Por qué está asociado un producto: 'producto' o el nombre de la categoría que lo trae. */
export function origenAsociacion(p, categorias, productoIds = [], categoriaIds = []) {
  if (productoIds.includes(p.id)) return 'producto'
  const c = categorias.find((x) => x.id === p.categoria_id)
  if (!c) return null
  if (categoriaIds.includes(c.id)) return c.nombre
  if (c.padre_id && categoriaIds.includes(c.padre_id)) return categorias.find((x) => x.id === c.padre_id)?.nombre || null
  return null
}

/** Página de una lista. */
export const pagina = (lista, n, porPagina = 16) => lista.slice((n - 1) * porPagina, n * porPagina)
export const totalPaginas = (lista, porPagina = 16) => Math.max(1, Math.ceil(lista.length / porPagina))
