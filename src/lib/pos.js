// Reglas puras de la pantalla "Crear orden" (POS, como IDPOS). Sin React ni Supabase: se prueban con vitest.
import { redondear } from './ventas'

// Métodos frecuentes que se muestran como botones; el resto va en "Más métodos".
// medio = valor que guarda la base (pagos_orden.medio); metodo = detalle (Izipay, BCP...).
export const METODOS_POS = [
  { id: 'efectivo', nombre: 'Efectivo', medio: 'efectivo', frecuente: true },
  { id: 'tarjeta_izipay', nombre: 'Tarjeta (Izipay)', medio: 'tarjeta', metodo: 'izipay', frecuente: true, tarjeta: true },
  { id: 'yape', nombre: 'Yape', medio: 'yape', frecuente: true },
  { id: 'plin', nombre: 'Plin', medio: 'plin', frecuente: true },
  { id: 'tarjeta_niubiz', nombre: 'Tarjeta (Niubiz)', medio: 'tarjeta', metodo: 'niubiz', tarjeta: true },
  { id: 'tarjeta_culqi', nombre: 'Tarjeta (Culqi)', medio: 'tarjeta', metodo: 'culqi', tarjeta: true },
  { id: 'tarjeta_otra', nombre: 'Tarjeta (otro POS)', medio: 'tarjeta', metodo: 'otro_pos', tarjeta: true },
  { id: 'transferencia', nombre: 'Transferencia', medio: 'transferencia' },
  { id: 'otro', nombre: 'Otro', medio: 'otro' },
]
export const metodoPorId = (id) => METODOS_POS.find((m) => m.id === id) || METODOS_POS[0]

// Tipos con mesa (se elige primero la mesa) y tipos con cargo de delivery
export const TIPOS_CON_MESA = ['en_mesa', 'en_habitacion']
export const TIPOS_CON_DELIVERY = ['delivery_express', 'envio']
// En mesa por lo general se cobra al final (al imprimir la OV); en el resto se cobra al crear.
export const pagarPorDefecto = (tipo) => !TIPOS_CON_MESA.includes(tipo)

export function totalesPedido(lineas, { delivery = 0, cortesia = false } = {}) {
  const subtotal = redondear(lineas.reduce((a, l) => a + Number(l.precio) * Number(l.cantidad), 0))
  const cargo = Math.max(0, Number(delivery) || 0)
  const total = cortesia ? 0 : redondear(subtotal + cargo)
  const unidades = lineas.reduce((a, l) => a + Number(l.cantidad), 0)
  return { subtotal, delivery: cargo, total, unidades }
}

export const pagoVacio = (monto = '') => ({ metodo: 'efectivo', monto: String(monto), recibido: '', referencia: '', ultimos4: '', propina: '' })

// Reparte el total entre n pagos (el último se lleva los céntimos)
export function repartir(total, n) {
  if (n <= 1) return [redondear(total)]
  const parte = Math.floor((total / n) * 100) / 100
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? redondear(total - parte * (n - 1)) : parte))
}

export function resumenPagos(pagos, total) {
  const cobrado = redondear(pagos.reduce((a, p) => a + (Number(p.monto) || 0), 0))
  const propinas = redondear(pagos.reduce((a, p) => a + (Number(p.propina) || 0), 0))
  const vuelto = redondear(pagos.reduce((a, p) => {
    if (metodoPorId(p.metodo).medio !== 'efectivo' || p.recibido === '') return a
    return a + Math.max(0, Number(p.recibido) - Number(p.monto || 0))
  }, 0))
  return { cobrado, propinas, vuelto, falta: redondear(Math.max(0, total - cobrado)), excede: cobrado > total + 0.001 }
}

/** Primer error de los pagos, o '' si están bien. */
export function validarPagos(pagos, total) {
  for (const [i, p] of pagos.entries()) {
    const n = pagos.length > 1 ? ` (pago ${i + 1})` : ''
    const m = metodoPorId(p.metodo)
    const monto = Number(p.monto)
    if (!(monto > 0)) return `Escribe el monto a cobrar${n}.`
    if (m.medio === 'efectivo' && p.recibido !== '' && Number(p.recibido) < monto) return `Lo recibido no alcanza para el monto${n}.`
    if (m.tarjeta) {
      if (!String(p.referencia).trim()) return `Escribe el número de referencia del voucher${n}.`
      if (p.ultimos4 && !/^\d{4}$/.test(p.ultimos4)) return `Los últimos 4 dígitos deben ser 4 números${n}.`
    }
    if (p.propina !== '' && !(Number(p.propina) >= 0)) return `La propina no es válida${n}.`
  }
  const r = resumenPagos(pagos, total)
  if (r.excede) return 'Los pagos superan el total de la orden.'
  return ''
}

/** Validación general antes de crear. */
export function validarOrden({ tipo, zona, mesa, lineas, pagar, pagos, total, cortesia }) {
  if (!zona) return 'Elige el spot de la orden.'
  if (TIPOS_CON_MESA.includes(tipo) && !mesa) return 'Elige la mesa.'
  if (!lineas.length) return 'Agrega al menos un producto.'
  if (pagar && !cortesia && total > 0) return validarPagos(pagos, total)
  return ''
}

/** Arma el JSON que recibe crear_orden_pos. */
export function armarPayload(s) {
  const pagar = s.pagar && !s.cortesia && s.total > 0
  return {
    local: s.localId,
    zona: s.zona,
    tipo_orden: s.tipo,
    componente: TIPOS_CON_MESA.includes(s.tipo) ? s.mesa?.id || null : null,
    pax: Number(s.pax) || 1,
    nota: s.nota?.trim() || null,
    cliente_id: s.cliente?.id || null,
    items: s.lineas.map((l) => ({
      producto_id: l.id, cantidad: Number(l.cantidad), comentario: l.comentario?.trim() || null,
      opciones: (l.opciones || []).map((o) => ({ opcion_id: o.opcion_id, cantidad: o.cantidad })),
    })),
    cortesia: !!s.cortesia,
    monto_delivery: TIPOS_CON_DELIVERY.includes(s.tipo) ? Math.max(0, Number(s.delivery) || 0) : 0,
    emitir_comprobante: !!s.comprobante,
    tipo_comprobante: s.comprobante ? s.tipoComprobante : null,
    clave: s.clave,
    finalizar: !!s.finalizar,
    pagos: pagar ? s.pagos.map((p) => {
      const m = metodoPorId(p.metodo)
      return {
        medio: m.medio, metodo: m.metodo || null, monto: Number(p.monto),
        recibido: m.medio === 'efectivo' && p.recibido !== '' ? Number(p.recibido) : null,
        referencia: p.referencia?.trim() || null, ultimos4: m.tarjeta ? p.ultimos4 || null : null, propina: Number(p.propina) || 0,
      }
    }) : [],
  }
}

/** ¿Se puede "Crear y finalizar"? Solo si queda pagada (o es cortesía). */
export function puedeFinalizar({ pagar, pagos, total, cortesia, lineas }) {
  if (!lineas.length) return false
  if (cortesia || total === 0) return true
  return pagar && resumenPagos(pagos, total).falta === 0 && !validarPagos(pagos, total)
}
