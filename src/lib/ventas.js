// Logica pura de ventas y cajas (sin React ni Supabase). Totales e IGV reales los calcula la base.

export const MEDIOS_PAGO = [
  ['efectivo', 'Efectivo'], ['yape', 'Yape'], ['plin', 'Plin'],
  ['tarjeta', 'Tarjeta'], ['transferencia', 'Transferencia'], ['otro', 'Otro'],
]
export const nombreMedio = (m) => (MEDIOS_PAGO.find(([v]) => v === m) || [m, m])[1]

export const ESTADOS_ORDEN = {
  abierta: { nombre: 'Por cobrar', clase: 'en-proceso' },
  pagada: { nombre: 'Pagada', clase: 'pagado' },
  anulada: { nombre: 'Anulada', clase: 'pendiente' },
}

export const TIPOS_PRODUCTO = [['simple', 'Simple'], ['variantes', 'Con variantes'], ['receta', 'Con receta'], ['combo', 'Combo']]

export const CONCEPTOS_CAJA = {
  venta: 'Cobro de venta', vuelto: 'Vuelto', manual: 'Manual',
  ajuste_apertura: 'Ajuste de apertura', ajuste_cierre: 'Ajuste de cierre',
}

/** OV-000012 */
export function numeroOV(n) {
  return `OV-${String(n ?? '').padStart(6, '0')}`
}

export function redondear(n) {
  return Math.round((Number(n) || 0) * 100) / 100
}

export function totalPagado(pagos) {
  return redondear((pagos || []).reduce((a, p) => a + Number(p.monto), 0))
}

export function saldoOrden(orden, pagos) {
  return redondear(Number(orden?.total || 0) - totalPagado(pagos))
}

/** Vuelto a entregar; null si lo recibido no alcanza. */
export function calcularVuelto(monto, recibido) {
  const m = redondear(monto)
  const r = redondear(recibido)
  if (!(r > 0) || r < m) return null
  return redondear(r - m)
}

/** Total estimado de un carrito (el definitivo lo calcula la base con el precio del catalogo). */
export function totalCarrito(lineas) {
  return redondear((lineas || []).reduce((a, l) => a + Number(l.precio) * Number(l.cantidad), 0))
}

/** Desglose de IGV incluido (18%) para mostrar, igual al de la base. */
export function desgloseIgv(total, afecto = true) {
  const t = redondear(total)
  if (!afecto) return { gravada: 0, igv: 0, exonerada: t }
  const gravada = redondear(t / 1.18)
  return { gravada, igv: redondear(t - gravada), exonerada: 0 }
}

/** Lista plana de categorias con su ruta "Padre › Hija", ordenada. */
export function categoriasConRuta(categorias) {
  const porId = new Map((categorias || []).map((c) => [c.id, c]))
  const ruta = (c, guard = 0) => {
    const padre = c.padre_id && porId.get(c.padre_id)
    return padre && guard < 5 ? `${ruta(padre, guard + 1)} › ${c.nombre}` : c.nombre
  }
  return (categorias || []).map((c) => ({ ...c, ruta: ruta(c) })).sort((a, b) => a.ruta.localeCompare(b.ruta, 'es'))
}

/** SKU sugerido a partir del nombre: "Café Americano" -> "CAFE-AMERICANO". */
export function skuSugerido(nombre) {
  return String(nombre || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30)
}

/** CSV con BOM para que Excel respete tildes; usa ; como separador (configuracion regional de Peru). */
export function aCsv(filas, columnas) {
  const esc = (v) => {
    const s = v === null || v === undefined ? '' : String(v)
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const cab = columnas.map((c) => esc(c.titulo)).join(';')
  const cuerpo = (filas || []).map((f) => columnas.map((c) => esc(typeof c.valor === 'function' ? c.valor(f) : f[c.valor])).join(';'))
  return '﻿' + [cab, ...cuerpo].join('\n')
}

export function descargarArchivo(nombre, contenido, tipo = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }))
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Clave de idempotencia para crear una orden una sola vez aunque se toque dos veces el boton. */
export function nuevaClave() {
  return (globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`)
}

/** "hace 5 minutos", "hace 2 horas", "hace 3 días" (para las tarjetas de órdenes). */
export function haceTiempo(iso, ahora = new Date()) {
  const s = Math.max(0, Math.round((ahora - new Date(iso)) / 1000))
  if (s < 60) return 'hace unos segundos'
  const m = Math.round(s / 60)
  if (m < 60) return `hace ${m} ${m === 1 ? 'minuto' : 'minutos'}`
  const h = Math.round(m / 60)
  if (h < 24) return `hace ${h} ${h === 1 ? 'hora' : 'horas'}`
  const d = Math.round(h / 24)
  if (d < 31) return `hace ${d} ${d === 1 ? 'día' : 'días'}`
  const me = Math.round(d / 30)
  return `hace ${me} ${me === 1 ? 'mes' : 'meses'}`
}

/** Minutos que lleva abierta una orden (para resaltar las que demoran). */
export function minutosAbierta(iso, ahora = new Date()) {
  return Math.max(0, Math.floor((ahora - new Date(iso)) / 60000))
}

/** Titulo de la tarjeta: "SP 03 - Humberto", "Lucía Ramos" u "OV-000005". */
export function tituloOrden(o) {
  const partes = [o.mesa, o.cliente_nombre].filter(Boolean)
  return partes.length ? partes.join(' - ') : numeroOV(o.numero)
}

/** Filtra órdenes por texto (cliente, mesa, instrucción o número) y vendedor. */
export function filtrarOrdenes(ordenes, { texto = '', vendedor = '', zona = '', tipo = '' } = {}) {
  const q = texto.trim().toLowerCase()
  return (ordenes || []).filter((o) =>
    (!zona || o.zona_id === zona)
    && (!tipo || o.tipo_orden === tipo)
    && (!vendedor || o.vendedor_nombre === vendedor)
    && (!q || [o.cliente_nombre, o.mesa, o.nota, numeroOV(o.numero), String(o.numero)].some((v) => v && String(v).toLowerCase().includes(q))))
}
