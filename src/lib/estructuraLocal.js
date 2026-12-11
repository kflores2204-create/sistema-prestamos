// Utilidades puras de la estructura de un local (pisos, zonas, cajas, series) y del modo demo/produccion.
// Sin acceso a base de datos: se prueban en vitest. Las reglas de aqui espejan las de la migracion 0007/0008;
// la seguridad real la imponen la base de datos (RLS, checks y triggers), esto solo avisa antes.

export const CANALES_VENTA = [
  { id: 'punto_venta', nombre: 'Punto de ventas' },
  { id: 'ecommerce', nombre: 'E-Commerce' },
  { id: 'agregadores', nombre: 'Agregadores' },
  { id: 'auto_atendido', nombre: 'Auto-atendido' },
]

export const TIPOS_ORDEN = [
  { id: 'en_mesa', nombre: 'En mesa' },
  { id: 'recojo', nombre: 'Recojo' },
  { id: 'envio', nombre: 'Envío' },
  { id: 'delivery_express', nombre: 'Delivery Express' },
  { id: 'en_habitacion', nombre: 'En habitación' },
  { id: 'backoffice', nombre: 'Backoffice' },
]

export const TIPOS_SERIE = [
  { id: 'boleta', nombre: 'Boleta', prefijos: ['B'] },
  { id: 'factura', nombre: 'Factura', prefijos: ['F'] },
  { id: 'nota_credito', nombre: 'Nota de crédito', prefijos: ['B', 'F'] },
  { id: 'nota_debito', nombre: 'Nota de débito', prefijos: ['B', 'F'] },
  { id: 'guia_remision', nombre: 'Guía de remisión', prefijos: ['T', 'V'] },
]

export const ETIQUETA_MODO = { demo: 'Demo', produccion: 'Producción' }

const buscar = (lista, id) => lista.find((x) => x.id === id)
export const nombreTipoSerie = (id) => buscar(TIPOS_SERIE, id)?.nombre || id
export const nombreCanal = (id) => buscar(CANALES_VENTA, id)?.nombre || id
export const nombreTipoOrden = (id) => buscar(TIPOS_ORDEN, id)?.nombre || id

/** Mayusculas, solo letras y numeros, maximo 4 caracteres (formato SUNAT: F011, B012, T001). */
export function normalizarSerie(texto) {
  return String(texto || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4)
}

/** Devuelve un mensaje de error o '' si la serie es valida para ese tipo. */
export function validarSerie(tipo, serie) {
  const t = buscar(TIPOS_SERIE, tipo)
  if (!t) return 'Elige el tipo de comprobante.'
  if (!/^[A-Z][A-Z0-9]{3}$/.test(serie || '')) return 'La serie lleva 4 caracteres, por ejemplo F011.'
  if (!t.prefijos.includes(serie[0])) return `La serie de ${t.nombre.toLowerCase()} debe empezar con ${t.prefijos.join(' o ')}.`
  return ''
}

/** Numero de comprobante tal como se imprime: F011-00000001. */
export function formatearComprobante(serie, correlativo) {
  return `${serie}-${String(correlativo).padStart(8, '0')}`
}

/** Alterna un id en una lista sin mutarla. */
export function alternarEnLista(lista, id) {
  return lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id]
}

/** Valida el formulario de una zona de trabajo. '' si esta bien. */
export function validarZona({ nombre, orden, capacidad }) {
  if (!String(nombre || '').trim()) return 'Escribe el nombre de la zona.'
  if (!Number.isInteger(Number(orden)) || Number(orden) < 0) return 'El orden debe ser un número entero, 0 o mayor.'
  if (!Number.isInteger(Number(capacidad)) || Number(capacidad) < 0) return 'La capacidad debe ser un número entero, 0 o mayor.'
  return ''
}

/**
 * Lo que falta para pasar un local a produccion (igual que pasar_a_produccion() en la base).
 * `local` = { direccion_fiscal, ubigeo }, `conteo` = { cajasActivas, seriesActivas }.
 */
export function requisitosProduccion(local, conteo) {
  const lista = [
    { id: 'direccion', texto: 'Dirección fiscal', ok: !!String(local?.direccion_fiscal || '').trim() },
    { id: 'ubigeo', texto: 'Ubigeo (6 dígitos)', ok: /^[0-9]{6}$/.test(local?.ubigeo || '') },
    { id: 'caja', texto: 'Al menos una caja activa', ok: (conteo?.cajasActivas || 0) > 0 },
    { id: 'serie', texto: 'Al menos una serie de comprobantes activa', ok: (conteo?.seriesActivas || 0) > 0 },
  ]
  return { lista, listo: lista.every((r) => r.ok) }
}

/** Traduce un error de Supabase a un mensaje claro para quien opera. */
export function mensajeError(e, accion = 'hacer este cambio') {
  if (!e) return ''
  if (e.code === '42501') return `No tienes permiso para ${accion}.`
  if (e.code === '23505') return 'Ya existe un registro con ese nombre o serie.'
  if (e.code === '23514') return 'Hay un dato que no cumple las reglas. Revisa los campos.'
  return e.message || 'Ocurrió un error inesperado.'
}
