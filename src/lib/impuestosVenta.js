// Impuestos de un producto en la venta (espejo de _impuestos_item y _recalcular_orden, migración 0019).
// El precio incluye IGV e ISC. El recargo al consumo (RC) se calcula sobre el valor de venta y el ICBPER
// (S/ por unidad) se suman aparte.
import { redondear } from './ventas'

/** Tasas que se aplicarán al producto según su configuración y los impuestos de la empresa. */
export function tasasDe(producto, impuestos = []) {
  const activos = impuestos.filter((i) => i.activo)
  let igv = 0
  if (producto.afecto_igv !== false) {
    const propio = activos.find((i) => i.id === producto.igv_id && i.tipo === 'igv')
    const pred = activos.find((i) => i.tipo === 'igv' && i.predeterminado)
    igv = Number((propio || pred)?.porcentaje ?? 18)
  }
  const extra = activos.filter((i) => (producto.impuestos || []).includes(i.id))
  const isc = extra.filter((i) => i.tipo === 'isc').reduce((a, i) => a + Number(i.porcentaje || 0), 0)
  const rc = Math.max(0, ...extra.filter((i) => i.tipo === 'rc').map((i) => Number(i.porcentaje || 0)))
  const icbper = extra.filter((i) => i.tipo === 'icbper').reduce((a, i) => a + Number(i.monto || 0), 0)
  return { igv, isc, rc, icbper }
}

/** Desglose de una línea: total (precio x cantidad) con sus tasas. */
export function desgloseLinea(total, { igv = 18, isc = 0, rc = 0, icbper = 0 } = {}, cantidad = 1) {
  const t = Number(total) || 0
  const base = t / ((1 + isc / 100) * (1 + igv / 100))
  return {
    valor: redondear(base), isc: redondear(base * isc / 100), igv: redondear(t - base - base * isc / 100),
    recargo: redondear(base * rc / 100), icbper: redondear(icbper * cantidad), total: t,
  }
}

/** Impuestos que un producto nuevo trae marcados: los adicionales predeterminados y activos. */
export function impuestosPorDefecto(impuestos = []) {
  return impuestos.filter((i) => i.activo && i.predeterminado && i.tipo !== 'igv').map((i) => i.id)
}

/** Totales de un pedido con impuestos (vista previa en Crear orden; la base de datos manda). */
export function totalesConImpuestos(lineas, { delivery = 0, cortesia = false } = {}) {
  let subtotal = 0; let recargo = 0; let icbper = 0; let unidades = 0
  for (const l of lineas) {
    const t = Number(l.precio) * Number(l.cantidad)
    const tasas = l.tasas || {}
    const base = t / ((1 + (tasas.isc || 0) / 100) * (1 + (tasas.igv ?? 18) / 100))
    subtotal += t
    recargo += base * (tasas.rc || 0) / 100
    icbper += (tasas.icbper || 0) * Number(l.cantidad)
    unidades += Number(l.cantidad)
  }
  const cargo = Math.max(0, Number(delivery) || 0)
  const r = { subtotal: redondear(subtotal), recargo: redondear(recargo), icbper: redondear(icbper), delivery: cargo, unidades }
  return { ...r, total: cortesia ? 0 : redondear(r.subtotal + r.recargo + r.icbper + cargo) }
}
