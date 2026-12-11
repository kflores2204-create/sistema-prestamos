// Catalogo de paquetes (modulos que una empresa puede tener) y plantillas por tipo de negocio.
// Fuente unica: la usan la pantalla de Negocios y el servidor (api/negocios.js) para validar.
// Para sumar un paquete: agregarlo aqui, a su modulo en registro.js (campo `paquete`) y al check
// `empresas_paquetes_validos` de la base (migracion nueva).

export const PAQUETES = [
  { id: 'nucleo', nombre: 'Base', obligatorio: true, detalle: 'Dashboard, Clientes y Configuración' },
  { id: 'prestamos', nombre: 'Préstamos y cobranza', detalle: 'Cuentas, cronograma, cobros del día y cuadre de caja' },
  { id: 'tenencia', nombre: 'Organización y equipo', detalle: 'Locales, roles y permisos, miembros' },
  { id: 'segmentacion', nombre: 'Segmentación de clientes', detalle: 'Canales y subcanales (base de promociones y cupones)' },
  { id: 'pos', nombre: 'Punto de venta', detalle: 'Órdenes de venta, catálogo de productos y cajas (apertura, cierre y movimientos)' },
  { id: 'reservas', nombre: 'Reservas y agenda', detalle: 'Citas por servicio y profesional, agenda del día y página pública para reservar' },
]

// Se mostraran, deshabilitados, hasta que existan sus pantallas.
export const PAQUETES_PROXIMOS = [
  'Inventario', 'Compras', 'Recetas', 'Comprobantes electrónicos', 'Impresión', 'Reportes',
]

export const PLANTILLAS = [
  { id: 'prestamos', nombre: 'Financiera / Préstamos', paquetes: ['nucleo', 'prestamos', 'tenencia', 'segmentacion'] },
  { id: 'restaurante', nombre: 'Restaurante', paquetes: ['nucleo', 'tenencia', 'segmentacion', 'pos'] },
  { id: 'restobar', nombre: 'Restobar', paquetes: ['nucleo', 'tenencia', 'segmentacion', 'pos'] },
  { id: 'discoteca', nombre: 'Discoteca', paquetes: ['nucleo', 'tenencia', 'segmentacion', 'pos'] },
  { id: 'estetica', nombre: 'Estética / Spa / Barbería', paquetes: ['nucleo', 'tenencia', 'segmentacion', 'pos', 'reservas'] },
  { id: 'hotel', nombre: 'Hotel', paquetes: ['nucleo', 'tenencia', 'segmentacion', 'pos'] },
  { id: 'personalizado', nombre: 'Personalizado', paquetes: ['nucleo'] },
]

export const IDS_PAQUETES = PAQUETES.map((p) => p.id)

/** Devuelve la lista limpia (sin repetidos, siempre con 'nucleo') o null si hay un paquete desconocido. */
export function normalizarPaquetes(lista) {
  if (!Array.isArray(lista)) return null
  if (lista.some((p) => !IDS_PAQUETES.includes(p))) return null
  return [...new Set(['nucleo', ...lista])]
}

/** Codigo corto de empresa a partir del nombre ("Rutina Café" -> "rutina-cafe"). */
export function slugDeNombre(nombre) {
  return String(nombre || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
}
