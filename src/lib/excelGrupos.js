// Carga masiva de grupos de toppings y modificadores por Excel (migración 0023).
// Hojas: Grupos (crear/actualizar), Opciones (toppings o modificadores de cada grupo) y Asociaciones
// (productos o categorías de cada grupo), más hojas de consulta: Toppings, Productos y Categorías.

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().replace(/\s+/g, ' ')

export const HOJAS = {
  grupos: { nombre: 'Grupos', columnas: ['Grupo', 'Tipo', 'Descripción', 'Mínimo', 'Máximo', 'Activo'] },
  opciones: { nombre: 'Opciones', columnas: ['Grupo', 'Tipo', 'SKU topping', 'Modificador', 'Precio', 'Límite máximo', 'Activo'] },
  asociaciones: { nombre: 'Asociaciones', columnas: ['Grupo', 'Tipo', 'SKU producto', 'SKU categoría'] },
}

export const INSTRUCCIONES = [
  'Grupos: una fila por grupo. Tipo = topping o modificador. Mínimo 0 = opcional; 1 o más = obligatorio. Activo = 1 o 0.',
  'Opciones: una fila por topping (columna SKU topping) o por modificador (columna Modificador). Precio vacío en un topping = usa su propio precio. Límite máximo = cuántas veces se puede elegir.',
  'Asociaciones: una fila por producto (SKU producto) o por categoría/subcategoría (SKU categoría, incluye los productos nuevos de esa categoría).',
  'Al subir: los grupos se crean o actualizan por nombre. Si un grupo aparece en Opciones o en Asociaciones, se reemplazan sus opciones o sus asociaciones por las del archivo. Los grupos que no aparecen no se tocan.',
  'Tipo en Opciones y Asociaciones solo es necesario si hay un grupo de toppings y uno de modificadores con el mismo nombre.',
  'Si una fila tiene un error no se guarda nada: corrige y vuelve a subir.',
]

const TIPOS = { topping: 'topping', toppings: 'topping', modificador: 'modificador', modificadores: 'modificador' }
const num = (v) => (v === null || v === undefined || v === '' ? null : Number(String(v).replace(',', '.')))
function bool(v) {
  const s = norm(v)
  if (s === '') return null
  if (['1', 'si', 'true', 'x', 'activo'].includes(s)) return true
  if (['0', 'no', 'false', 'inactivo'].includes(s)) return false
  return undefined
}
const celda = (v) => (v && typeof v === 'object' ? ('result' in v ? v.result : 'text' in v ? v.text : v) : v)

/** Filas de las hojas Grupos, Opciones y Asociaciones con los grupos actuales. */
export function filasActuales({ grupos, opciones, asignaciones, grupoCategorias, productos, categorias }) {
  const prod = Object.fromEntries(productos.map((p) => [p.id, p]))
  const cat = Object.fromEntries(categorias.map((c) => [c.id, c]))
  const g = [...grupos].sort((a, b) => a.tipo.localeCompare(b.tipo) || a.nombre.localeCompare(b.nombre, 'es'))
  return {
    grupos: g.map((x) => [x.nombre, x.tipo, x.descripcion || null, x.minimo, x.maximo, x.activo ? 1 : 0]),
    opciones: g.flatMap((x) => opciones.filter((o) => o.grupo_id === x.id).sort((a, b) => a.orden - b.orden).map((o) => [
      x.nombre, x.tipo, o.producto_id ? prod[o.producto_id]?.sku || null : null, o.producto_id ? null : o.nombre,
      o.precio == null ? null : Number(o.precio), o.maximo || 1, o.activo ? 1 : 0])),
    asociaciones: g.flatMap((x) => [
      ...grupoCategorias.filter((a) => a.grupo_id === x.id).map((a) => [x.nombre, x.tipo, null, cat[a.categoria_id]?.sku || null]),
      ...asignaciones.filter((a) => a.grupo_id === x.id).map((a) => [x.nombre, x.tipo, prod[a.producto_id]?.sku || null, null]),
    ]),
  }
}

/** Ubica la fila de encabezados de una hoja (busca "Grupo"). */
function encabezado(filas) {
  for (let i = 0; i < Math.min(filas.length, 10); i++) if ((filas[i] || []).some((v) => norm(celda(v)) === 'grupo')) return i
  return -1
}

/**
 * Lee las hojas (matrices de celdas) y arma el payload de importar_grupos. ctx (opcional, para avisar antes):
 * { toppings: Set de SKU en mayúsculas, productos: Set, categorias: Set en minúsculas, grupos: [{nombre, tipo}] }.
 */
export function leerGrupos(hojas, ctx = {}) {
  const errores = []; const salida = { grupos: [], opciones: [], asociaciones: [] }
  const vistos = new Set()
  const nombresArchivo = new Map()
  for (const clave of ['grupos', 'opciones', 'asociaciones']) {
    const filas = hojas[clave]
    if (!filas) continue
    const h = encabezado(filas)
    if (h < 0) { errores.push(`Hoja ${HOJAS[clave].nombre}: no encontramos la columna «Grupo».`); continue }
    vistos.add(clave)
    const enc = filas[h].map((v) => norm(celda(v)))
    const col = (t) => enc.indexOf(norm(t))
    for (let r = h + 1; r < filas.length; r++) {
      const f = (filas[r] || []).map(celda)
      const v = (t) => { const i = col(t); return i < 0 ? null : f[i] }
      const grupo = String(v('Grupo') ?? '').trim()
      const resto = f.some((x, i) => i !== col('Grupo') && x !== null && x !== undefined && String(x).trim() !== '')
      if (!grupo && !resto) continue
      const fila = r + 1
      const err = (m) => errores.push(`${HOJAS[clave].nombre}, fila ${fila}: ${m}`)
      if (!grupo) { err('falta el nombre del grupo.'); continue }
      const tipoTxt = norm(v('Tipo'))
      const tipo = tipoTxt ? TIPOS[tipoTxt] : null
      if (tipoTxt && !tipo) { err(`tipo «${v('Tipo')}» no válido (topping o modificador).`); continue }
      if (clave === 'grupos') {
        if (!tipo) { err('indica el tipo (topping o modificador).'); continue }
        const min = num(v('Mínimo')) ?? 0; const max = num(v('Máximo')) ?? 1; const act = bool(v('Activo'))
        if (!Number.isInteger(min) || min < 0) { err('mínimo inválido.'); continue }
        if (!Number.isInteger(max) || max < 1 || max > 50) { err('máximo de 1 a 50.'); continue }
        if (min > max) { err('el mínimo es mayor que el máximo.'); continue }
        if (act === undefined) { err('Activo debe ser 1 o 0.'); continue }
        const k = `${tipo}|${norm(grupo)}`
        if (nombresArchivo.has(k)) { err(`el grupo «${grupo}» está repetido (fila ${nombresArchivo.get(k)}).`); continue }
        nombresArchivo.set(k, fila)
        salida.grupos.push({ fila, nombre: grupo, tipo, descripcion: String(v('Descripción') ?? '').trim() || null, minimo: min, maximo: max, activo: act ?? true })
      } else if (clave === 'opciones') {
        const sku = String(v('SKU topping') ?? '').trim(); const mod = String(v('Modificador') ?? '').trim()
        const precio = num(v('Precio')); const max = num(v('Límite máximo')) ?? 1; const act = bool(v('Activo'))
        if (!sku && !mod) { err('indica el SKU del topping o el nombre del modificador.'); continue }
        if (sku && mod) { err('llena solo SKU topping o Modificador, no ambos.'); continue }
        if (precio !== null && !(precio >= 0)) { err('precio inválido.'); continue }
        if (!Number.isInteger(max) || max < 1 || max > 50) { err('límite máximo de 1 a 50.'); continue }
        if (act === undefined) { err('Activo debe ser 1 o 0.'); continue }
        if (sku && ctx.toppings && !ctx.toppings.has(sku.toUpperCase())) { err(`no existe un topping con SKU ${sku}.`); continue }
        salida.opciones.push({ fila, grupo, tipo: tipo || (sku ? 'topping' : 'modificador'), ...(sku ? { sku } : { nombre: mod }), precio, maximo: max, activo: act ?? true })
      } else {
        const ps = String(v('SKU producto') ?? '').trim(); const cs = String(v('SKU categoría') ?? '').trim()
        if (!ps && !cs) { err('indica el SKU del producto o de la categoría.'); continue }
        if (ps && cs) { err('llena solo SKU producto o SKU categoría, no ambos.'); continue }
        if (ps && ctx.productos && !ctx.productos.has(ps.toUpperCase())) { err(`no existe el producto ${ps} (o es un topping o combo).`); continue }
        if (cs && ctx.categorias && !ctx.categorias.has(cs.toLowerCase())) { err(`no existe la categoría ${cs}.`); continue }
        salida.asociaciones.push({ fila, grupo, tipo, ...(ps ? { producto_sku: ps } : { categoria_sku: cs }) })
      }
    }
  }
  // Los grupos de Opciones y Asociaciones deben estar en la hoja Grupos o existir ya
  if (ctx.grupos) {
    const existe = (g, tipo) => salida.grupos.some((x) => norm(x.nombre) === norm(g) && (!tipo || x.tipo === tipo))
      || ctx.grupos.some((x) => norm(x.nombre) === norm(g) && (!tipo || x.tipo === tipo))
    for (const k of ['opciones', 'asociaciones']) for (const x of salida[k]) {
      if (!existe(x.grupo, k === 'opciones' ? x.tipo : x.tipo || null)) errores.push(`${HOJAS[k].nombre}, fila ${x.fila}: el grupo «${x.grupo}» no existe ni está en la hoja Grupos.`)
    }
  }
  if (!vistos.size && !errores.length) errores.push('El archivo no tiene las hojas Grupos, Opciones ni Asociaciones.')
  return { ...salida, errores }
}

/** Resumen para mostrar antes de importar. */
export function resumenCarga(p) {
  const grupos = new Set([...p.opciones, ...p.asociaciones].map((x) => norm(x.grupo)))
  return { grupos: p.grupos.length, opciones: p.opciones.length, asociaciones: p.asociaciones.length, gruposTocados: grupos.size }
}
