export const FRECUENCIAS = [
  { value: 'semanal', label: 'Semanal (cada 7 dias)' },
  { value: 'quincenal', label: 'Quincenal (cada 15 dias)' },
  { value: 'mensual', label: 'Mensual (cada mes)' },
  { value: 'dias_semana', label: 'Dias fijos de la semana (ej. miercoles y domingo)' },
]

/** Dias de la semana tal como los devuelve Date.getDay() (0 = domingo). */
export const DIAS_SEMANA = [
  { value: 1, label: 'Lunes' },
  { value: 2, label: 'Martes' },
  { value: 3, label: 'Miercoles' },
  { value: 4, label: 'Jueves' },
  { value: 5, label: 'Viernes' },
  { value: 6, label: 'Sabado' },
  { value: 0, label: 'Domingo' },
]

/**
 * ============================================================
 * Utilidades de fecha SEGURAS respecto a zona horaria.
 * ============================================================
 * Nunca usar .toISOString() ni new Date("YYYY-MM-DD") directamente para
 * fechas de negocio: JS interpreta los strings "YYYY-MM-DD" como UTC, pero
 * las fechas con hora (o Date.now()) usan la zona horaria local. Mezclar
 * ambas formas es lo que causaba que a veces se "perdiera" un dia (Peru
 * esta UTC-5). Estas funciones siempre trabajan en fecha LOCAL, sin pasar
 * nunca por una conversion UTC.
 */

/** Fecha de hoy en formato YYYY-MM-DD, usando la fecha LOCAL del dispositivo. */
export function hoyISO() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Convierte un objeto Date a texto YYYY-MM-DD usando sus componentes LOCALES (sin pasar por UTC). */
export function toDateOnly(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

/** Parsea un string YYYY-MM-DD como fecha LOCAL (no UTC), para poder hacer operaciones como setDate/setMonth. */
export function parseFechaLocal(fechaStr) {
  const [y, m, d] = String(fechaStr).slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Formatea un string YYYY-MM-DD (tal como viene de la base de datos) a DD/MM/YYYY, sin usar objetos Date. */
export function formatFecha(fechaStr) {
  if (!fechaStr) return ''
  const [y, m, d] = String(fechaStr).slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

/** Calcula la fecha de la cuota N a partir de la fecha de prestamo (string YYYY-MM-DD) y la frecuencia elegida. */
export function fechaCuota(fechaBaseStr, n, frecuencia) {
  if (frecuencia === 'dias_semana') {
    throw new Error('Para dias fijos de la semana usar fechasDiasSemana()')
  }
  const f = parseFechaLocal(fechaBaseStr)
  if (frecuencia === 'quincenal') {
    f.setDate(f.getDate() + 15 * n)
  } else if (frecuencia === 'mensual') {
    // Se conserva el dia del mes; si el mes destino es mas corto, se usa su ultimo dia
    // (31 de enero + 1 mes = 28/29 de febrero, no 3 de marzo).
    const dia = f.getDate()
    f.setDate(1)
    f.setMonth(f.getMonth() + n)
    const ultimoDiaDelMes = new Date(f.getFullYear(), f.getMonth() + 1, 0).getDate()
    f.setDate(Math.min(dia, ultimoDiaDelMes))
  } else {
    f.setDate(f.getDate() + 7 * n) // semanal (default)
  }
  return toDateOnly(f)
}

/**
 * Fechas de cuota para la modalidad "dias fijos de la semana".
 * Ejemplo: diasSemana = [3, 0] (miercoles y domingo), semanas = 4 -> 8 cuotas.
 * Recorre los dias desde la fecha del prestamo (inclusive) y toma solo los dias
 * elegidos, hasta completar diasSemana.length * semanas cuotas.
 */
export function fechasDiasSemana(fechaBaseStr, diasSemana, semanas) {
  const dias = [...new Set(diasSemana)].map(Number)
  if (dias.length === 0 || dias.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) {
    throw new Error('Los dias de la semana deben ser enteros entre 0 (domingo) y 6 (sabado)')
  }
  const total = dias.length * Number(semanas)
  if (!Number.isInteger(total) || total < 1) {
    throw new Error('Las semanas deben ser un entero mayor a 0')
  }
  const fechas = []
  const f = parseFechaLocal(fechaBaseStr)
  while (fechas.length < total) {
    if (dias.includes(f.getDay())) fechas.push(toDateOnly(f))
    f.setDate(f.getDate() + 1)
  }
  return fechas
}

/** Una cuota esta atrasada si sigue Pendiente y ya paso su fecha de vencimiento (comparacion por texto, sin Date). */
export function estaAtrasada(cuota) {
  return cuota.estado === 'Pendiente' && String(cuota.fecha_vencimiento).slice(0, 10) < hoyISO()
}

/** Una cuota tiene recargo aplicado si esta atrasada Y el prestamo tiene recargo configurado. */
export function tieneRecargoAplicado(cuota, recargoPct) {
  if (!recargoPct) return false
  return estaAtrasada(cuota)
}

/** Monto a cobrar hoy por esa cuota, incluyendo el recargo si corresponde. */
export function montoConRecargo(cuota, recargoPct) {
  const base = Number(cuota.monto)
  if (tieneRecargoAplicado(cuota, recargoPct)) {
    return base * (1 + Number(recargoPct))
  }
  return base
}

/**
 * ============================================================
 * Recargo segun la FECHA REAL DE PAGO (no segun "hoy").
 * ============================================================
 * Caso real: el cliente paga el dia que le toca (a tiempo), pero el pago se
 * registra en el sistema uno o dos dias despues. Si el recargo se calculara
 * con la fecha de HOY, ese cliente puntual quedaria marcado como atrasado y
 * se le cobraria un recargo que no le corresponde.
 *
 * Por eso el recargo se decide comparando el VENCIMIENTO contra la FECHA EN
 * QUE EL CLIENTE REALMENTE PAGO, no contra la fecha en que se registra.
 */

/** True si el pago llego DESPUES del vencimiento (comparacion por texto YYYY-MM-DD, sin Date). */
export function atrasadaAlPagar(cuota, fechaPago) {
  const venc = String(cuota.fecha_vencimiento).slice(0, 10)
  const pago = String(fechaPago || hoyISO()).slice(0, 10)
  return venc < pago
}

/** Dias de atraso entre el vencimiento y la fecha real de pago (0 si llego a tiempo). */
export function diasAtraso(cuota, fechaPago) {
  const venc = parseFechaLocal(cuota.fecha_vencimiento)
  const pago = parseFechaLocal(fechaPago || hoyISO())
  const dias = Math.round((pago - venc) / 86400000)
  return dias > 0 ? dias : 0
}

/**
 * Recargo que le corresponde a la cuota si se paga en `fechaPago`.
 * Devuelve 0 si el cliente pago a tiempo o si el prestamo no tiene recargo.
 */
export function recargoPorPago(cuota, recargoPct, fechaPago) {
  if (!recargoPct) return 0
  if (!atrasadaAlPagar(cuota, fechaPago)) return 0
  return Number((Number(cuota.monto) * Number(recargoPct)).toFixed(2))
}

/** Formatea un timestamp ISO completo (con hora, ej. columna pagado_en) a "DD/MM/YYYY HH:mm". */
export function formatFechaHora(isoTimestamp) {
  if (!isoTimestamp) return ''
  const d = new Date(isoTimestamp)
  const fecha = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
  const hora = d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })
  return `${fecha} ${hora}`
}
